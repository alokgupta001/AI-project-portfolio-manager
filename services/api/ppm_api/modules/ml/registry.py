"""Immutable evidence snapshots and atomic audited registry controls. Models stay disabled."""

import hashlib
from importlib.metadata import version
from pathlib import Path
from uuid import UUID, uuid5

import sqlalchemy as sa
from fastapi import Request

from ppm_api.modules.delivery import service as delivery
from ppm_api.modules.identity.service import Principal, now
from ppm_api.modules.integrations.ingestion import fingerprint
from ppm_api.modules.integrations.jobs import admin_write
from ppm_api.modules.ml import pipeline, service
from ppm_api.modules.ml.eligibility import (
    Eligibility,
    EvidenceBinding,
    RegistryView,
    TransitionResult,
    assess,
    digest,
    transition,
)
from ppm_api.modules.ml.pipeline import PIPELINE_VERSION, build_dataset
from ppm_api.modules.ml.schemas import (
    FEATURES,
    DatasetInput,
    HistoryInput,
    RegistryAction,
    RegistryInput,
)
from ppm_api.modules.ml.tables import (
    datasets,
    histories,
    registry,
    registry_events,
    registry_heads,
    runs,
)
from ppm_api.schemas import FEEDBACK_SCHEMA_REVISION, REGISTRY_SCHEMA_REVISION


async def registry_access(p: Principal, request: Request) -> None:
    await admin_write(p, request)
    revision = await p.conn.scalar(sa.text("SELECT version_num FROM alembic_version"))
    if revision not in (REGISTRY_SCHEMA_REVISION, FEEDBACK_SCHEMA_REVISION):
        delivery.fail(503, "registry_schema_unavailable: optional 0021 migration is not applied")


def _control_blockers() -> list[str]:
    # Deliberately not a setting, request parameter, fixture flag or environment variable.
    # Only disposable tests replace this function to exercise transaction mechanics.
    return ["models_disabled"]


def binding(run: dict, dataset: dict, history: dict, entity: str) -> EvidenceBinding:
    m, card = dataset["manifest"], run["card"]
    schema = fingerprint(
        {
            "pipeline": PIPELINE_VERSION,
            "features": list(FEATURES),
            "units": m.get("feature_units"),
            "preprocessing": "training-median-v1",
        }
    )
    return EvidenceBinding.model_validate(
        dict(
            run_id=run["id"],
            dataset_id=dataset["id"],
            history_id=history["id"],
            target=m["target"],
            entity=entity,
            horizon_days=m["horizon_days"],
            units={"delay": "calendar_days", "overrun": "percentage_points"}.get(
                m["target"], "binary_outcome"
            ),
            lineage=m["lineage"],
            source_hash=history["digest"],
            dataset_hash=dataset["digest"],
            card_hash=fingerprint(card),
            artifact_hash=fingerprint(run["artifacts"]),
            code_hash=card.get("code_hash", ""),
            library_versions=card.get("library_versions", {}),
            train_schema_hash=schema,
            serve_schema_hash=schema,
            source_provenance=history["manifest"],
            split_policy={
                k: m.get(k)
                for k in (
                    "train_end",
                    "validation_end",
                    "cutoff",
                    "temporal_policy",
                    "entity_overlap",
                )
            },
            baseline=card.get("baseline_comparison", {}),
            metrics=card.get("metrics", {}),
            calibration=card.get("uncertainty", {}),
            # No trusted qualification evidence adapter or approved policy exists in this slice.
            # Importer attestations, descriptive bootstraps and pilot audits cannot supply these.
            qualification_policy=None,
            approval_policy=None,
            qualification=None,
        )
    )


def integrity(run: dict, dataset: dict, history: dict, evidence: EvidenceBinding) -> bool:
    try:
        source = HistoryInput.model_validate(
            {k: v for k, v in history["manifest"].items() if k in HistoryInput.model_fields}
            | {"records": history["records"]}
        )
        if fingerprint(source.model_dump(mode="json")) != history["digest"]:
            return False
        spec = DatasetInput.model_validate(dataset["manifest"]["spec"])
        rebuilt, rows = build_dataset(source, spec)
        # Verify split membership and labels from immutable source facts, not summary claims.
        if rows != dataset["records"] or any(
            dataset["manifest"].get(k) != v for k, v in rebuilt.items()
        ):
            return False
        card = run["card"]
        return bool(
            spec.history_id == history["id"]
            and dataset["manifest"].get("history_hash") == history["digest"]
            and dataset["manifest"].get("history_version") == history["version"]
            and fingerprint([dataset["manifest"], rows]) == dataset["digest"]
            and evidence.source_hash == history["digest"]
            and evidence.dataset_hash == dataset["digest"] == card.get("dataset_hash")
            and evidence.card_hash == fingerprint(card)
            and evidence.artifact_hash == fingerprint(run["artifacts"]) == card.get("artifact_hash")
            and evidence.code_hash == card.get("code_hash")
            and evidence.library_versions == card.get("library_versions")
        )
    except (KeyError, ValueError, TypeError):
        return False


async def head(p: Principal, row: dict) -> dict:
    return dict(
        (
            await p.conn.execute(
                sa.select(registry_heads).where(
                    registry_heads.c.project_id == row["project_id"],
                    registry_heads.c.slot == row["slot"],
                )
            )
        )
        .mappings()
        .one()
    )


async def revalidate(p: Principal, row: dict) -> Eligibility:
    """Always consult current lineage and authority; callers must never reuse cached eligibility."""
    run = await service.get(p, runs, row["run_id"])
    dataset = await service.get(p, datasets, run["dataset_id"])
    history = await service.get(p, histories, dataset["history_id"])
    evidence = EvidenceBinding.model_validate(row["evidence"])
    expected = binding(run, dataset, history, evidence.entity)
    decision = assess(
        evidence,
        bound_digest=row["evidence_digest"],
        requester=run["actor_id"],
        source_available=not history["withdrawn"],
        integrity_current=integrity(run, dataset, history, evidence),
        compatible=evidence.train_schema_hash == expected.train_schema_hash
        and run["card"].get("pipeline_version") == PIPELINE_VERSION
        and evidence.code_hash
        == hashlib.sha256(Path(pipeline.__file__).read_bytes().replace(b"\r\n", b"\n")).hexdigest()
        and evidence.library_versions
        == {name: version(name) for name in ("pandas", "scikit-learn", "numpy")},
        insufficient=run["status"] == "insufficient_data",
    )
    legacy_reason = run["card"].get("eligibility")
    if legacy_reason in {"authority_revoked", "source_unavailable", "evaluation_failed"}:
        if legacy_reason not in decision.reasons:
            decision.reasons.append(legacy_reason)
        decision.status = "BLOCKED"
    if run["status"] != "succeeded":
        decision.reasons.append(
            "evaluation_failed" if run["status"] == "failed" else "evaluation_unavailable"
        )
        decision.status = "BLOCKED"
    return decision


async def view(p: Principal, row: dict) -> RegistryView:
    current = await head(p, row)
    return RegistryView(
        id=row["id"],
        project_id=row["project_id"],
        run_id=row["run_id"],
        state=row["state"],
        revision=row["revision"],
        head_revision=current["revision"],
        current_id=current["current_id"],
        evidence=EvidenceBinding.model_validate(row["evidence"]),
        eligibility=await revalidate(p, row),
        created_at=row["created_at"],
    )


async def register(body: RegistryInput, request: Request, p: Principal) -> RegistryView:
    await registry_access(p, request)
    run = await service.get(p, runs, body.run_id)
    dataset = await service.get(p, datasets, run["dataset_id"])
    history = await service.get(p, histories, dataset["history_id"])
    if run["status"] not in {"succeeded", "insufficient_data", "failed", "blocked", "cancelled"}:
        delivery.fail(409, "Evaluation must finish before registering immutable evidence")
    entities = {r["entity_kind"] for r in history["records"]}
    if entities and entities != {body.entity}:
        delivery.fail(422, "Entity contract must match source history")
    id_ = service.request_id(p, request, "ml-registry")
    request_hash = fingerprint(body.model_dump(mode="json"))
    old = (await p.conn.execute(sa.select(registry).where(registry.c.id == id_))).mappings().first()
    if old:
        if old["request_hash"] != request_hash:
            delivery.fail(409, "Idempotency key has different input")
        return await view(p, dict(old))
    evidence = binding(run, dataset, history, body.entity)
    slot = fingerprint([evidence.target, evidence.entity, evidence.horizon_days, evidence.units])
    row = dict(
        id=id_,
        organization_id=p.session["organization_id"],
        project_id=run["project_id"],
        run_id=run["id"],
        request_hash=request_hash,
        slot=slot,
        evidence=evidence.model_dump(mode="json"),
        evidence_digest=digest(evidence),
        state="candidate",
        revision=1,
        created_at=now(),
    )
    await p.conn.execute(registry.insert().values(**row))
    current = await p.conn.scalar(
        sa.select(registry_heads.c.id).where(
            registry_heads.c.project_id == row["project_id"], registry_heads.c.slot == slot
        )
    )
    if current is None:
        await p.conn.execute(
            registry_heads.insert().values(
                id=uuid5(row["project_id"], slot),
                organization_id=row["organization_id"],
                project_id=row["project_id"],
                slot=slot,
                current_id=None,
                revision=0,
                created_at=now(),
            )
        )
    await delivery.audit_change(
        p, request, "ml_registry", {k: v for k, v in row.items() if k != "evidence"}, None
    )
    return await view(p, row)


async def list_registered(request: Request, p: Principal) -> list[RegistryView]:
    await registry_access(p, request)
    rows = (
        (
            await p.conn.execute(
                sa.select(registry).order_by(registry.c.created_at.desc(), registry.c.id).limit(100)
            )
        )
        .mappings()
        .all()
    )
    return [await view(p, dict(row)) for row in rows]


async def detail(id_: UUID, request: Request, p: Principal) -> RegistryView:
    await registry_access(p, request)
    return await view(p, await service.get(p, registry, id_))


async def control(
    id_: UUID, body: RegistryAction, request: Request, p: Principal
) -> TransitionResult:
    await registry_access(p, request)  # Same tenant lock as membership edits and withdrawal.
    row = await service.get(p, registry, id_)
    current = await head(p, row)
    event_id = service.request_id(p, request, "ml-registry-control")
    request_hash = fingerprint(
        [str(id_), body.model_dump(mode="json"), request.headers.get("if-match")]
    )
    old = (
        (await p.conn.execute(sa.select(registry_events).where(registry_events.c.id == event_id)))
        .mappings()
        .first()
    )
    if old:
        if old["request_hash"] != request_hash:
            delivery.fail(409, "Idempotency key has different input")
        # Replays return the original audit receipt, never a new authorization to serve.
        return TransitionResult.model_validate(old["result"])
    if request.headers.get("if-match") != str(row["revision"]):
        delivery.fail(428 if "if-match" not in request.headers else 412, "Reload registry revision")
    if body.head_revision != current["revision"]:
        delivery.fail(412, "Reload current promotion head")
    if body.evidence_digest != row["evidence_digest"]:
        delivery.fail(412, "Reload exact evidence version")
    decision = await revalidate(p, row)
    reasons: list[str] = []
    if body.action in {"promote", "rollback"}:
        reasons = decision.reasons + _control_blockers()
        if body.action == "rollback":
            policy = EvidenceBinding.model_validate(row["evidence"]).approval_policy
            if policy is None or p.user["id"] not in policy.rollback_actor_ids:
                reasons.append("rollback_authority_missing")
    next_state = row["state"]
    if not reasons:
        try:
            next_state = transition(row["state"], body.action, decision)
        except ValueError as exc:
            reasons = [str(exc)]
    prior = current["current_id"]
    revision = row["revision"]
    head_revision = current["revision"]
    if not reasons:
        if next_state == "promoted":
            if prior and prior != id_:
                await p.conn.execute(
                    registry.update()
                    .where(registry.c.id == prior)
                    .values(state="retired", revision=registry.c.revision + 1)
                )
            current["current_id"] = id_
            head_revision += 1
        elif prior == id_ and next_state == "retired":
            current["current_id"] = None
            head_revision += 1
        revision += 1
        await p.conn.execute(
            registry.update()
            .where(registry.c.id == id_)
            .values(state=next_state, revision=revision)
        )
        await p.conn.execute(
            registry_heads.update()
            .where(registry_heads.c.id == current["id"])
            .values(current_id=current["current_id"], revision=head_revision)
        )
    result = TransitionResult(
        event_id=event_id,
        registry_id=id_,
        status="BLOCKED" if reasons else "APPLIED",
        action=body.action,
        state=next_state,
        revision=revision,
        head_revision=head_revision,
        prior_id=prior,
        current_id=current["current_id"],
        evidence_digest=row["evidence_digest"],
        reasons=list(
            dict.fromkeys(reasons or (decision.reasons if body.action == "evaluate" else []))
        ),
        actor_id=p.user["id"],
        occurred_at=now(),
        reason=body.reason,
    )
    await p.conn.execute(
        registry_events.insert().values(
            id=event_id,
            organization_id=row["organization_id"],
            project_id=row["project_id"],
            registry_id=id_,
            actor_id=p.user["id"],
            request_hash=request_hash,
            action=body.action,
            reason=body.reason,
            result=result.model_dump(mode="json"),
            created_at=result.occurred_at,
        )
    )
    await delivery.audit_change(
        p,
        request,
        "ml_registry_control",
        {"id": id_, **result.model_dump(mode="json")},
        {"state": row["state"], "current_id": prior},
    )
    return result


async def events(id_: UUID, request: Request, p: Principal) -> list[TransitionResult]:
    await registry_access(p, request)
    await service.get(p, registry, id_)
    return [
        TransitionResult.model_validate(r)
        for r in (
            await p.conn.execute(
                sa.select(registry_events.c.result)
                .where(registry_events.c.registry_id == id_)
                .order_by(registry_events.c.created_at.desc(), registry_events.c.id)
                .limit(100)
            )
        ).scalars()
    ]


async def guard_use(
    p: Principal, request: Request, id_: UUID, evidence_digest: str, head_revision: int
) -> Eligibility:
    """Fence future queued/cached consumers; no inference or cache is implemented here."""
    await registry_access(p, request)
    row = await service.get(p, registry, id_)
    decision = await revalidate(p, row)
    current = await head(p, row)
    reasons = decision.reasons + ["models_disabled"]
    if evidence_digest != row["evidence_digest"] or head_revision != current["revision"]:
        reasons.append("stale_execution_binding")
    if current["current_id"] != id_ or row["state"] != "promoted":
        reasons.append("model_not_promoted")
    return decision.model_copy(
        update={"status": "BLOCKED", "reasons": list(dict.fromkeys(reasons))}
    )
