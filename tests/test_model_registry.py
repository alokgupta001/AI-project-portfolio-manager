"""PPM-13-001: synthetic fixtures only; never evidence of actual model qualification."""

import asyncio
from copy import deepcopy
from datetime import UTC, datetime
from importlib import import_module
from uuid import UUID, uuid4

import pytest
import sqlalchemy as sa
from alembic.migration import MigrationContext
from alembic.operations import Operations
from ppm_api.modules.identity.service import context
from ppm_api.modules.identity.tables import memberships
from ppm_api.modules.integrations.ingestion import fingerprint
from ppm_api.modules.integrations.jobs import run_job
from ppm_api.modules.integrations.tables import jobs
from ppm_api.modules.ml import registry as operations
from ppm_api.modules.ml.eligibility import (
    Approval,
    Eligibility,
    EvidenceBinding,
    assess,
    digest,
    transition,
)
from ppm_api.modules.ml.schemas import RegistryInput
from ppm_api.modules.ml.service import fixture
from ppm_api.modules.ml.tables import (
    datasets,
    histories,
    registry,
    registry_events,
    registry_heads,
    runs,
)
from sqlalchemy.exc import DBAPIError
from test_delivery import setup
from test_identity import identity as identity
from test_identity import login, send


def simulated_evidence():
    """Invented qualification facts and reviewers, exclusively for deterministic tests."""
    requester, reviewer = uuid4(), uuid4()
    evidence = EvidenceBinding.model_validate(
        dict(
            run_id=uuid4(),
            dataset_id=uuid4(),
            history_id=uuid4(),
            target="delay",
            entity="project",
            horizon_days=30,
            units="calendar_days",
            lineage="real",
            source_hash="a" * 64,
            dataset_hash="b" * 64,
            card_hash="c" * 64,
            artifact_hash="d" * 64,
            code_hash="e" * 64,
            library_versions={"synthetic-test-library": "0"},
            train_schema_hash="f" * 64,
            serve_schema_hash="f" * 64,
            source_provenance={"synthetic_disposable_test": True},
            split_policy={},
            baseline={},
            metrics={},
            calibration={},
            qualification_policy=dict(
                version="SYNTHETIC-TEST-ONLY",
                declared_at="2024-01-01T00:00:00Z",
                target="delay",
                entity="project",
                horizon_days=30,
                minimum_train=100,
                minimum_validation=50,
                minimum_test=50,
                thresholds=[dict(metric="mae", direction="at_most", value=2)],
                baseline_improvement=0.1,
                uncertainty_method="synthetic-test-interval",
                minimum_coverage=0.9,
                subgroup_policy="synthetic-test-cohorts",
                minimum_cohort=5,
            ),
            approval_policy=dict(
                version="SYNTHETIC-TEST-ONLY",
                reviewer_ids=[reviewer],
                rollback_actor_ids=[requester],
            ),
            qualification=dict(
                evaluated_at="2024-02-01T00:00:00Z",
                observed_outcomes_verified=True,
                lawful_use_verified=True,
                split_verified=True,
                counts={"train": 100, "validation": 50, "test": 50},
                metrics={"mae": 1},
                baseline_improvement=0.2,
                uncertainty_method="synthetic-test-interval",
                coverage=0.95,
                subgroup_policy="synthetic-test-cohorts",
                subgroup_passed=True,
                minimum_cohort=5,
                evidence_hash="0" * 64,
            ),
        )
    )
    approval = Approval(
        evidence_digest=digest(evidence),
        policy_version="SYNTHETIC-TEST-ONLY",
        reviewer_id=reviewer,
        approved_at=datetime(2024, 3, 1, tzinfo=UTC),
        reason="SYNTHETIC disposable test approval; not a human review",
    )
    return evidence, requester, reviewer, approval


def check(evidence, requester, reviewer, approval, **kwargs):
    return assess(
        evidence,
        bound_digest=digest(evidence),
        requester=requester,
        approval=approval,
        active_reviewers=frozenset([reviewer]),
        **kwargs,
    )


def test_synthetic_state_machine_and_production_controls_stay_disabled():
    evidence, requester, reviewer, approval = simulated_evidence()
    decision = check(evidence, requester, reviewer, approval)
    assert decision.status == "ELIGIBLE"
    assert not decision.serving_enabled and not decision.promotion_enabled
    assert operations._control_blockers() == ["models_disabled"]
    assert transition("candidate", "evaluate", decision) == "eligible"
    assert transition("eligible", "promote", decision) == "promoted"
    assert transition("promoted", "retire", decision) == "retired"
    assert transition("retired", "rollback", decision) == "promoted"
    for state, action in [
        ("candidate", "promote"),
        ("rejected", "promote"),
        ("eligible", "rollback"),
        ("retired", "evaluate"),
        ("promoted", "evaluate"),
    ]:
        with pytest.raises(ValueError):
            transition(state, action, decision)
    blocked = decision.model_copy(update={"status": "BLOCKED", "reasons": ["demo_only"]})
    assert transition("candidate", "evaluate", blocked) == "rejected"
    with pytest.raises(ValueError):
        transition("retired", "rollback", blocked)


@pytest.mark.parametrize(
    "path,value,reason",
    [
        ("lineage", "synthetic", "demo_only"),
        ("qualification_policy", None, "qualification_thresholds_missing"),
        ("approval_policy", None, "approval_policy_missing"),
        ("qualification", None, "genuine_outcome_evidence_missing"),
        ("qualification.observed_outcomes_verified", False, "genuine_outcome_evidence_missing"),
        ("qualification.lawful_use_verified", False, "lawful_use_unverified"),
        ("qualification.split_verified", False, "leakage_or_split_failure"),
        (
            "qualification.counts",
            {"train": 12, "validation": 4, "test": 4},
            "sample_adequacy_failed",
        ),
        ("qualification.metrics", {}, "metric_evidence_missing"),
        ("qualification.metrics", {"mae": 3}, "qualification_threshold_failed"),
        ("qualification.baseline_improvement", 0, "baseline_comparison_failed"),
        ("qualification.coverage", 0.5, "uncertainty_evidence_failed"),
        ("qualification.minimum_cohort", 4, "subgroup_privacy_failed"),
        ("qualification.subgroup_passed", False, "subgroup_privacy_failed"),
        (
            "qualification_policy.declared_at",
            "2025-01-01T00:00:00Z",
            "thresholds_not_preregistered",
        ),
        ("qualification_policy.horizon_days", 60, "target_policy_mismatch"),
        ("serve_schema_hash", "changed", "incompatible_schema_or_artifact"),
    ],
)
def test_eligibility_failure_matrix(path, value, reason):
    evidence, requester, reviewer, approval = simulated_evidence()
    payload = evidence.model_dump(mode="json")
    bits = path.split(".")
    target = payload if len(bits) == 1 else payload[bits[0]]
    target[bits[-1]] = value
    evidence = EvidenceBinding.model_validate(payload)
    approval.evidence_digest = digest(evidence)
    result = check(evidence, requester, reviewer, approval)
    assert result.status == "BLOCKED" and reason in result.reasons


@pytest.mark.parametrize(
    "field",
    ["source_hash", "dataset_hash", "artifact_hash", "code_hash", "card_hash", "train_schema_hash"],
)
def test_version_change_invalidates_approval(field):
    evidence, requester, reviewer, approval = simulated_evidence()
    setattr(evidence, field, "9" * 64)
    assert "stale_approval" in check(evidence, requester, reviewer, approval).reasons


def test_absent_self_revoked_and_stale_approval_and_integrity():
    evidence, requester, reviewer, approval = simulated_evidence()
    assert "human_approval_missing" in check(evidence, requester, reviewer, None).reasons
    assert "reviewer_authority_invalid" in check(evidence, reviewer, reviewer, approval).reasons
    result = assess(
        evidence,
        bound_digest="wrong",
        requester=requester,
        approval=approval,
        source_available=False,
        authority_current=False,
    )
    assert set(result.reasons) >= {
        "evidence_version_mismatch",
        "source_unavailable",
        "authority_revoked",
        "reviewer_authority_invalid",
    }
    approval.approved_at = datetime(2023, 1, 1, tzinfo=UTC)
    assert "approval_time_invalid" in check(evidence, requester, reviewer, approval).reasons
    with pytest.raises(ValueError):
        RegistryInput(run_id=uuid4(), entity="project", fixture_enabled=True)


async def create_registry(c, app, owner, ids, project, *, empty=False):
    example = fixture(UUID(project["id"]))
    if empty:
        example["history"]["records"] = []
    result = await send(
        c,
        "POST",
        "/ml/histories",
        headers={"idempotency-key": str(uuid4())},
        json=example["history"],
    )
    assert result.status_code == 201, result.text
    history_id = result.json()["id"]
    result = await send(
        c,
        "POST",
        "/ml/datasets",
        headers={"idempotency-key": str(uuid4())},
        json=example["dataset"] | {"history_id": history_id},
    )
    assert result.status_code == 201, result.text
    dataset_id = result.json()["id"]
    result = await send(
        c,
        "POST",
        "/ml/runs",
        headers={"idempotency-key": str(uuid4())},
        json={"dataset_id": dataset_id},
    )
    assert result.status_code == 202, result.text
    run_id = result.json()["id"]
    async with owner.connect() as conn:
        job_id = await conn.scalar(sa.select(jobs.c.id).where(jobs.c.ml_run_id == UUID(run_id)))
    await run_job(app.state.engine, job_id, ids["a"], ids["admin"])
    result = await send(
        c,
        "POST",
        "/ml/registry",
        headers={"idempotency-key": str(uuid4())},
        json={"run_id": run_id, "entity": "project"},
    )
    assert result.status_code == 201, result.text
    return result.json(), history_id, dataset_id


async def act(c, row, action, key=None, **extra):
    return await send(
        c,
        "POST",
        f"/ml/registry/{row['id']}/transitions",
        headers={"idempotency-key": key or str(uuid4()), "if-match": str(row["revision"])},
        json={
            "action": action,
            "reason": "SYNTHETIC disposable test transition",
            "evidence_digest": row["eligibility"]["evidence_digest"],
            "head_revision": row["head_revision"],
            **extra,
        },
    )


async def test_registry_access_accepts_0021_and_0022_and_blocks_0020(monkeypatch):
    from types import SimpleNamespace
    from unittest.mock import AsyncMock

    from fastapi import Request
    from ppm_api.errors import DomainError
    from ppm_api.schemas import (
        FEEDBACK_SCHEMA_REVISION,
        REGISTRY_SCHEMA_REVISION,
        SCHEMA_REVISION,
        SUPPORTED_SCHEMA_REVISIONS,
    )

    assert SUPPORTED_SCHEMA_REVISIONS == (
        SCHEMA_REVISION,
        REGISTRY_SCHEMA_REVISION,
        FEEDBACK_SCHEMA_REVISION,
    )
    monkeypatch.setattr(operations, "admin_write", AsyncMock())
    request = Request({"type": "http", "headers": []})
    for allowed in (REGISTRY_SCHEMA_REVISION, FEEDBACK_SCHEMA_REVISION):
        principal = SimpleNamespace(conn=SimpleNamespace(scalar=AsyncMock(return_value=allowed)))
        await operations.registry_access(principal, request)
    blocked = SimpleNamespace(conn=SimpleNamespace(scalar=AsyncMock(return_value=SCHEMA_REVISION)))
    with pytest.raises(DomainError) as exc:
        await operations.registry_access(blocked, request)
    assert exc.value.status_code == 503


@pytest.mark.integration
async def test_registry_disabled_audit_replay_authorization_and_rls(identity):
    c, app, owner, ids, emails, portfolio, project = await setup(identity)
    row, history_id, dataset_id = await create_registry(c, app, owner, ids, project)
    assert set(row["eligibility"]["reasons"]) == {
        "demo_only",
        "qualification_thresholds_missing",
        "genuine_outcome_evidence_missing",
        "research_only",
        "approval_policy_missing",
        "human_approval_missing",
    }
    key = str(uuid4())
    response = await act(c, row, "promote", key)
    assert response.status_code == 200, response.text
    assert (
        response.json()["status"] == "BLOCKED" and "models_disabled" in response.json()["reasons"]
    )
    assert (await act(c, row, "promote", key)).json() == response.json()
    assert (await act(c, row, "retire", key)).status_code == 409
    assert (await act(c, row, "promote", evidence_digest="0" * 64)).status_code == 412
    assert (await act(c, row, "promote", head_revision=1)).status_code == 412
    assert (
        await c.post(f"/api/v1/ml/registry/{row['id']}/transitions", json={})
    ).status_code == 403
    evaluated = await act(c, row, "evaluate")
    assert evaluated.json()["state"] == "rejected"
    assert (await act(c, row, "evaluate")).status_code == 412
    path = f"/api/v1/ml/registry/{row['id']}"
    listed = await c.get("/api/v1/ml/registry")
    assert listed.status_code == 200 and [item["id"] for item in listed.json()] == [row["id"]]
    events = (await c.get(path + "/events")).json()
    assert len(events) == 2 and events[0]["actor_id"] == str(ids["admin"])
    for who, org, status in [("viewer", "a", 403), ("pm", "a", 403), ("other", "b", 404)]:
        await login(c, emails, who, org=ids[org])
        assert (await c.get("/api/v1/ml/registry")).status_code == (200 if who == "other" else 403)
        if who == "other":
            assert (await c.get("/api/v1/ml/registry")).json() == []
        assert (await c.get(path)).status_code == status
        assert (await act(c, row, "rollback")).status_code == status
        async with app.state.engine.begin() as conn:
            await context(
                conn,
                ids[who],
                ids[org],
                "Admin" if who == "other" else "Project Manager" if who == "pm" else "Viewer",
            )
            for table in (registry, registry_events, registry_heads):
                assert await conn.scalar(sa.select(sa.func.count()).select_from(table)) == 0
    # Even the real app Admin cannot rewrite evidence or audit receipts directly.
    for statement in [
        registry.update().values(evidence={}),
        registry_events.update().values(reason="tamper"),
        registry_events.delete(),
    ]:
        async with app.state.engine.begin() as conn:
            await context(conn, ids["admin"], ids["a"], "Admin")
            with pytest.raises(DBAPIError):
                async with conn.begin_nested():
                    await conn.execute(statement)
    await login(c, emails, org=ids["a"])
    assert (
        await send(c, "POST", f"/ml/histories/{history_id}/withdraw", json={})
    ).status_code == 200
    assert "source_unavailable" in (await c.get(path)).json()["eligibility"]["reasons"]
    # Withdrawal does not erase prior immutable audit history.
    assert len((await c.get(path + "/events")).json()) == 2
    async with owner.begin() as conn:
        await conn.execute(
            memberships.update()
            .where(memberships.c.organization_id == ids["a"], memberships.c.user_id == ids["admin"])
            .values(active=False)
        )
    assert (await c.get(path)).status_code in {401, 403}


@pytest.mark.integration
async def test_insufficient_history_and_tampered_lineage(identity):
    c, app, owner, ids, emails, portfolio, project = await setup(identity)
    empty, _, _ = await create_registry(c, app, owner, ids, project, empty=True)
    assert "insufficient_data" in empty["eligibility"]["reasons"]
    row, history_id, dataset_id = await create_registry(c, app, owner, ids, project)
    path = f"/api/v1/ml/registry/{row['id']}"
    async with owner.begin() as conn:
        original = dict(
            (await conn.execute(sa.select(datasets).where(datasets.c.id == UUID(dataset_id))))
            .mappings()
            .one()
        )
        altered = deepcopy(original["records"])
        altered[0]["split"] = "test"
        await conn.execute(
            datasets.update()
            .where(datasets.c.id == UUID(dataset_id))
            .values(records=altered, digest=fingerprint([original["manifest"], altered]))
        )
    assert "evidence_version_mismatch" in (await c.get(path)).json()["eligibility"]["reasons"]
    async with owner.begin() as conn:
        await conn.execute(
            datasets.update()
            .where(datasets.c.id == UUID(dataset_id))
            .values(records=original["records"], digest=original["digest"])
        )
        original_history = dict(
            (await conn.execute(sa.select(histories).where(histories.c.id == UUID(history_id))))
            .mappings()
            .one()
        )
        mixed = deepcopy(original_history["records"])
        mixed[0]["outcome"]["kind"] = "observed"
        with pytest.raises(DBAPIError):
            async with conn.begin_nested():
                await conn.execute(
                    histories.update()
                    .where(histories.c.id == UUID(history_id))
                    .values(records=mixed)
                )
        run = dict(
            (await conn.execute(sa.select(runs).where(runs.c.id == UUID(row["run_id"]))))
            .mappings()
            .one()
        )
        assert not operations.integrity(
            run,
            original,
            original_history | {"records": mixed},
            EvidenceBinding.model_validate(row["evidence"]),
        )
        for field in ("card", "artifacts"):
            corrupted = deepcopy(run)
            corrupted[field]["tampered"] = True
            assert not operations.integrity(
                corrupted,
                original,
                original_history,
                EvidenceBinding.model_validate(row["evidence"]),
            )
    assert "evidence_version_mismatch" not in (await c.get(path)).json()["eligibility"]["reasons"]
    # A historical worker cancellation keeps its explicit authority reason in the new contract.
    async with owner.begin() as conn:
        await conn.execute(
            runs.update()
            .where(runs.c.id == UUID(row["run_id"]))
            .values(
                status="blocked", card={"eligibility": "authority_revoked", "promotion": "BLOCKED"}
            )
        )
    assert "authority_revoked" in (await c.get(path)).json()["eligibility"]["reasons"]


@pytest.mark.integration
async def test_synthetic_disposable_atomic_promotion_rollback_and_concurrency(
    identity, monkeypatch
):
    c, app, owner, ids, emails, portfolio, project = await setup(identity)
    first, _, _ = await create_registry(c, app, owner, ids, project)
    second, _, _ = await create_registry(c, app, owner, ids, project)
    # Only this test's disposable DB and monkeypatch can simulate a passed decision.
    async with owner.begin() as conn:
        assert await conn.scalar(sa.text("SELECT current_database()")) == "ppm_test"
        for row in (first, second):
            payload = deepcopy(row["evidence"])
            payload["approval_policy"] = dict(
                version="SYNTHETIC-TEST-ONLY",
                reviewer_ids=[str(ids["pm"])],
                rollback_actor_ids=[str(ids["admin"])],
            )
            evidence = EvidenceBinding.model_validate(payload)
            await conn.execute(
                registry.update()
                .where(registry.c.id == UUID(row["id"]))
                .values(evidence=evidence.model_dump(mode="json"), evidence_digest=digest(evidence))
            )
            row["eligibility"]["evidence_digest"] = digest(evidence)

    async def simulated_decision(p, row):
        assert row["evidence"]["lineage"] == "synthetic"
        return Eligibility(status="ELIGIBLE", reasons=[], evidence_digest=row["evidence_digest"])

    monkeypatch.setattr(operations, "revalidate", simulated_decision)
    # A passing simulated evaluator alone still cannot bypass the normal disabled control.
    assert "models_disabled" in (await act(c, first, "promote")).json()["reasons"]
    monkeypatch.setattr(operations, "_control_blockers", lambda: [])
    for row in (first, second):
        assert (await act(c, row, "evaluate")).json()["state"] == "eligible"
        row["revision"] = 2
    results = await asyncio.gather(act(c, first, "promote"), act(c, second, "promote"))
    assert sorted(r.status_code for r in results) == [200, 412]
    winner = first if results[0].status_code == 200 else second
    other = second if winner is first else first
    other["head_revision"] = 1
    result = await act(c, other, "promote")
    assert result.json()["prior_id"] == winner["id"] and result.json()["current_id"] == other["id"]
    winner = (await c.get(f"/api/v1/ml/registry/{winner['id']}")).json()
    assert winner["state"] == "retired"
    rollback = await act(c, winner, "rollback")
    assert rollback.json()["status"] == "APPLIED", rollback.text
    assert (
        rollback.json()["prior_id"] == other["id"] and rollback.json()["current_id"] == winner["id"]
    )

    # Destination must be revalidated, even after a previous successful promotion.
    async def revoked(p, row):
        return Eligibility(
            status="BLOCKED", reasons=["source_unavailable"], evidence_digest=row["evidence_digest"]
        )

    monkeypatch.setattr(operations, "revalidate", revoked)
    other = (await c.get(f"/api/v1/ml/registry/{other['id']}")).json()
    assert (await act(c, other, "rollback")).json()["status"] == "BLOCKED"
    async with owner.connect() as conn:
        assert (
            await conn.scalar(
                sa.select(sa.func.count())
                .select_from(registry)
                .where(registry.c.project_id == UUID(project["id"]), registry.c.state == "promoted")
            )
            == 1
        )
    monkeypatch.setattr(operations, "revalidate", simulated_decision)
    winner = (await c.get(f"/api/v1/ml/registry/{winner['id']}")).json()
    other = (await c.get(f"/api/v1/ml/registry/{other['id']}")).json()
    competing = await asyncio.gather(act(c, winner, "retire"), act(c, other, "rollback"))
    assert sorted(r.status_code for r in competing) == [200, 412]
    async with owner.connect() as conn:
        promoted = (
            (
                await conn.execute(
                    sa.select(registry.c.id).where(
                        registry.c.project_id == UUID(project["id"]), registry.c.state == "promoted"
                    )
                )
            )
            .scalars()
            .all()
        )
        head_id = await conn.scalar(
            sa.select(registry_heads.c.current_id).where(
                registry_heads.c.project_id == UUID(project["id"])
            )
        )
        assert promoted == ([] if head_id is None else [head_id])


@pytest.mark.integration
async def test_registry_forward_migration_preserves_all_prior_tables(identity, monkeypatch):
    c, app, owner, ids, emails, portfolio, project = await setup(identity)
    migration = import_module("services.api.migrations.versions.0021_model_registry")
    migration_22 = import_module("services.api.migrations.versions.0022_inference_feedback")
    async with owner.begin() as conn:
        assert await conn.scalar(sa.text("SELECT current_database()")) == "ppm_test"
        revision = await conn.scalar(sa.text("SELECT version_num FROM alembic_version"))
        names = (
            (
                await conn.execute(
                    sa.text(
                        "SELECT tablename FROM pg_tables WHERE schemaname='public' "
                        "AND tablename NOT LIKE 'ml_registry%' "
                        "AND tablename NOT IN "
                        "('alembic_version', 'ml_inferences', 'ml_ground_truth') "
                        "ORDER BY tablename"
                    )
                )
            )
            .scalars()
            .all()
        )

        async def hashes():
            result = {}
            for name in names:
                query = (
                    "SELECT md5(COALESCE(string_agg(row_to_json(t)::text, chr(10) "
                    "ORDER BY row_to_json(t)::text), '')) "
                    f'FROM "{name}" t'
                )
                result[name] = await conn.scalar(sa.text(query))
            return result

        before = await hashes()

        def cycle(sync):
            op_ctx = Operations(MigrationContext.configure(sync))
            monkeypatch.setattr(migration, "op", op_ctx)
            monkeypatch.setattr(migration_22, "op", op_ctx)
            if revision == "0022_inference_feedback":
                migration_22.downgrade()
            migration.downgrade()
            migration.upgrade()
            if revision == "0022_inference_feedback":
                migration_22.upgrade()

        await conn.run_sync(cycle)
        assert await hashes() == before


@pytest.mark.integration
async def test_queued_cached_binding_rechecks_withdrawal_session_and_revision(identity):
    from fastapi import Request
    from ppm_api.errors import DomainError
    from ppm_api.modules.identity.tables import sessions
    from ppm_api.modules.integrations.jobs import worker_principal

    c, app, owner, ids, emails, portfolio, project = await setup(identity)
    row, history_id, _ = await create_registry(c, app, owner, ids, project)
    async with owner.connect() as conn:
        sid = await conn.scalar(
            sa.select(jobs.c.session_id).where(jobs.c.ml_run_id == UUID(row["run_id"]))
        )
    request = Request({"type": "http", "headers": [(b"x-organization-id", str(ids["a"]).encode())]})

    async def guard(*, stale=False):
        async with app.state.engine.begin() as conn:
            p = await worker_principal(conn, ids["a"], ids["admin"], sid)
            assert p is not None
            return await operations.guard_use(
                p,
                request,
                UUID(row["id"]),
                row["eligibility"]["evidence_digest"],
                99 if stale else row["head_revision"],
            )

    initial = await guard()
    assert initial.status == "BLOCKED" and "models_disabled" in initial.reasons
    assert "stale_execution_binding" in (await guard(stale=True)).reasons
    assert (
        await send(c, "POST", f"/ml/histories/{history_id}/withdraw", json={})
    ).status_code == 200
    assert "source_unavailable" in (await guard()).reasons
    # Model a queued principal captured before revocation; lock rechecks current session.
    async with app.state.engine.begin() as conn:
        p = await worker_principal(conn, ids["a"], ids["admin"], sid)
        assert p is not None
        async with owner.begin() as owner_conn:
            await owner_conn.execute(
                sessions.update().where(sessions.c.id == sid).values(revoked=True)
            )
        with pytest.raises(DomainError) as denied:
            await operations.guard_use(
                p, request, UUID(row["id"]), row["eligibility"]["evidence_digest"], 0
            )
        assert denied.value.status_code == 401


@pytest.mark.integration
async def test_registry_audit_failure_rolls_back_state_and_event(identity, monkeypatch):
    c, app, owner, ids, emails, portfolio, project = await setup(identity)
    row, _, _ = await create_registry(c, app, owner, ids, project)

    async def fail_audit(*args, **kwargs):
        raise RuntimeError("Synthetic audit failure")

    monkeypatch.setattr(operations.delivery, "audit_change", fail_audit)
    response = await act(c, row, "evaluate")
    assert response.status_code == 500
    assert "Synthetic audit failure" not in response.text
    async with owner.connect() as conn:
        current = (
            (await conn.execute(sa.select(registry).where(registry.c.id == UUID(row["id"]))))
            .mappings()
            .one()
        )
        assert current["state"] == "candidate" and current["revision"] == 1
        assert (
            await conn.scalar(
                sa.select(sa.func.count())
                .select_from(registry_events)
                .where(registry_events.c.registry_id == UUID(row["id"]))
            )
            == 0
        )


@pytest.mark.integration
async def test_optional_registry_migration_keeps_0020_ready(identity, monkeypatch):
    c, app, owner, ids, emails, portfolio, project = await setup(identity)
    migration = import_module("services.api.migrations.versions.0021_model_registry")
    migration_22 = import_module("services.api.migrations.versions.0022_inference_feedback")
    async with owner.connect() as conn:
        initial_revision = await conn.scalar(sa.text("SELECT version_num FROM alembic_version"))

    async def migrate(up):
        async with owner.begin() as conn:
            assert await conn.scalar(sa.text("SELECT current_database()")) == "ppm_test"

            def apply(sync):
                op_ctx = Operations(MigrationContext.configure(sync))
                monkeypatch.setattr(migration, "op", op_ctx)
                monkeypatch.setattr(migration_22, "op", op_ctx)
                if up:
                    migration.upgrade()
                else:
                    if initial_revision == "0022_inference_feedback":
                        migration_22.downgrade()
                    migration.downgrade()

            await conn.run_sync(apply)
            await conn.execute(
                sa.text("UPDATE alembic_version SET version_num=:version"),
                {"version": "0021_model_registry" if up else "0020_guided_cloud_timeout"},
            )

    await migrate(False)
    try:
        assert (await c.get("/api/v1/health/ready")).status_code == 200
        assert (await c.get("/api/v1/foundation")).json()[
            "schema_revision"
        ] == "0020_guided_cloud_timeout"
        unavailable = await c.get(f"/api/v1/ml/registry/{uuid4()}")
        assert unavailable.status_code == 503 and "registry_schema_unavailable" in unavailable.text
    finally:
        await migrate(True)
    assert (await c.get("/api/v1/health/ready")).status_code == 200
    assert (await c.get("/api/v1/foundation")).json()["schema_revision"] == "0021_model_registry"
    assert (await c.get(f"/api/v1/ml/registry/{uuid4()}")).status_code == 404
    if initial_revision == "0022_inference_feedback":
        async with owner.begin() as conn:

            def restore_22(sync):
                monkeypatch.setattr(
                    migration_22, "op", Operations(MigrationContext.configure(sync))
                )
                migration_22.upgrade()

            await conn.run_sync(restore_22)
            await conn.execute(
                sa.text("UPDATE alembic_version SET version_num=:version"),
                {"version": initial_revision},
            )
