"""PPM-13-002: Inference history, ground-truth feedback, and model drift metrics."""

from importlib import import_module
from uuid import uuid4

import pytest
import sqlalchemy as sa
from alembic.migration import MigrationContext
from alembic.operations import Operations
from ppm_api.modules.identity.service import context
from ppm_api.modules.ml.schemas import (
    GroundTruthFeedbackRequest,
    GroundTruthFeedbackResponse,
    InferenceLogRequest,
    InferenceLogResponse,
    ModelDriftMetrics,
)
from ppm_api.modules.ml.tables import ground_truth, inferences
from test_delivery import setup
from test_identity import identity as identity
from test_identity import login, send
from test_model_registry import create_registry


def test_inference_and_feedback_schema_validation():
    # Valid inference log
    req = InferenceLogRequest(
        project_id=uuid4(),
        registry_id=uuid4(),
        input_features={"velocity": 30.5, "bugs": 2},
        predicted_value=15.0,
        prediction_interval_lower=12.0,
        prediction_interval_upper=18.0,
        confidence_score=0.92,
    )
    assert req.predicted_value == 15.0
    assert req.confidence_score == 0.92

    # Invalid confidence score > 1.0
    with pytest.raises(ValueError):
        InferenceLogRequest(
            project_id=uuid4(),
            registry_id=uuid4(),
            input_features={},
            predicted_value=1.0,
            confidence_score=1.5,
        )

    # Numeric(12,4) overflow rejected by request validation
    with pytest.raises(ValueError):
        GroundTruthFeedbackRequest(
            project_id=uuid4(),
            metric_name="actual_cost",
            actual_value=100_000_000.0,
        )
    with pytest.raises(ValueError):
        InferenceLogRequest(
            project_id=uuid4(),
            registry_id=uuid4(),
            input_features={},
            predicted_value=100_000_000.0,
        )

    # Valid feedback
    fb = GroundTruthFeedbackRequest(
        project_id=uuid4(),
        inference_id=uuid4(),
        metric_name="actual_duration",
        actual_value=16.5,
    )
    assert fb.metric_name == "actual_duration"
    assert fb.actual_value == 16.5

    # Test response models
    from datetime import UTC, datetime

    resp = InferenceLogResponse(
        id=uuid4(),
        project_id=req.project_id,
        registry_id=req.registry_id,
        predicted_value=15.0,
        confidence_score=0.92,
        created_at=datetime.now(UTC),
    )
    assert resp.predicted_value == 15.0

    fb_resp = GroundTruthFeedbackResponse(
        id=uuid4(),
        project_id=fb.project_id,
        inference_id=fb.inference_id,
        metric_name="actual_duration",
        actual_value=16.5,
        recorded_at=datetime.now(UTC),
    )
    assert fb_resp.actual_value == 16.5


def test_model_drift_metrics_schema():
    m = ModelDriftMetrics(
        registry_id=uuid4(),
        sample_count=10,
        mean_absolute_error=1.75,
        mean_error=-0.25,
    )
    assert m.sample_count == 10
    assert m.mean_absolute_error == 1.75
    assert m.mean_error == -0.25


@pytest.mark.integration
async def test_log_inference_and_feedback_roundtrip(identity):
    c, app, owner, ids, emails, portfolio, project = await setup(identity)
    row, _, _ = await create_registry(c, app, owner, ids, project)
    reg_id = row["id"]
    proj_id = project["id"]

    # 1. Log an inference (and confirm idempotent replay returns same ID)
    inf_key = str(uuid4())
    inf_payload = {
        "project_id": proj_id,
        "registry_id": reg_id,
        "input_features": {"velocity": 25, "bugs": 4, "spend_ratio": 0.85},
        "predicted_value": 12.5,
        "prediction_interval_lower": 10.0,
        "prediction_interval_upper": 15.0,
        "confidence_score": 0.85,
    }
    inf_res = await send(
        c,
        "POST",
        "/ml/inferences",
        headers={"idempotency-key": inf_key},
        json=inf_payload,
    )
    assert inf_res.status_code == 201, inf_res.text
    inf_data = inf_res.json()
    assert inf_data["project_id"] == proj_id
    assert inf_data["registry_id"] == reg_id
    assert inf_data["predicted_value"] == 12.5
    inf_id = inf_data["id"]

    inf_replay = await send(
        c,
        "POST",
        "/ml/inferences",
        headers={"idempotency-key": inf_key},
        json=inf_payload,
    )
    assert inf_replay.status_code == 201, inf_replay.text
    assert inf_replay.json()["id"] == inf_id

    inf_conflict = await send(
        c,
        "POST",
        "/ml/inferences",
        headers={"idempotency-key": inf_key},
        json=inf_payload | {"predicted_value": 99.0},
    )
    assert inf_conflict.status_code == 409

    # 2. Record ground-truth feedback (and confirm idempotent replay + conflict)
    fb_key = str(uuid4())
    fb_payload = {
        "project_id": proj_id,
        "inference_id": inf_id,
        "metric_name": "delay_days",
        "actual_value": 14.0,
    }
    fb_res = await send(
        c,
        "POST",
        "/ml/feedback",
        headers={"idempotency-key": fb_key},
        json=fb_payload,
    )
    assert fb_res.status_code == 201, fb_res.text
    fb_data = fb_res.json()
    assert fb_data["project_id"] == proj_id
    assert fb_data["inference_id"] == inf_id
    assert fb_data["actual_value"] == 14.0

    fb_replay = await send(
        c,
        "POST",
        "/ml/feedback",
        headers={"idempotency-key": fb_key},
        json=fb_payload,
    )
    assert fb_replay.status_code == 201, fb_replay.text
    assert fb_replay.json()["id"] == fb_data["id"]

    fb_conflict = await send(
        c,
        "POST",
        "/ml/feedback",
        headers={"idempotency-key": fb_key},
        json=fb_payload | {"actual_value": 20.0},
    )
    assert fb_conflict.status_code == 409

    # Unrelated metric attached to the same inference must not pollute delay drift
    unrelated = await send(
        c,
        "POST",
        "/ml/feedback",
        headers={"idempotency-key": str(uuid4())},
        json={
            "project_id": proj_id,
            "inference_id": inf_id,
            "metric_name": "actual_cost",
            "actual_value": 500.0,
        },
    )
    assert unrelated.status_code == 201, unrelated.text

    # 3. Check model drift endpoint
    drift_res = await c.get(f"/api/v1/ml/registry/{reg_id}/drift")
    assert drift_res.status_code == 200, drift_res.text
    drift_data = drift_res.json()
    assert drift_data["registry_id"] == reg_id
    assert drift_data["sample_count"] == 1
    # predicted 12.5, actual 14.0 -> error = 12.5 - 14.0 = -1.5, abs = 1.5
    assert drift_data["mean_absolute_error"] == 1.5
    assert drift_data["mean_error"] == -1.5


@pytest.mark.integration
async def test_drift_calculation_multi_sample(identity):
    c, app, owner, ids, emails, portfolio, project = await setup(identity)
    row, _, _ = await create_registry(c, app, owner, ids, project)
    reg_id = row["id"]
    proj_id = project["id"]

    samples = [
        (10.0, 12.0),  # error -2.0, abs 2.0
        (20.0, 18.0),  # error +2.0, abs 2.0
        (15.0, 15.0),  # error 0.0, abs 0.0
        (30.0, 26.0),  # error +4.0, abs 4.0
    ]
    # sum errors = 4.0 -> mean_error = 1.0
    # sum abs = 8.0 -> MAE = 2.0

    for pred, actual in samples:
        inf_res = await send(
            c,
            "POST",
            "/ml/inferences",
            headers={"idempotency-key": str(uuid4())},
            json={
                "project_id": proj_id,
                "registry_id": reg_id,
                "input_features": {"x": 1},
                "predicted_value": pred,
            },
        )
        assert inf_res.status_code == 201
        inf_id = inf_res.json()["id"]

        fb_res = await send(
            c,
            "POST",
            "/ml/feedback",
            headers={"idempotency-key": str(uuid4())},
            json={
                "project_id": proj_id,
                "inference_id": inf_id,
                "metric_name": "delay_days",
                "actual_value": actual,
            },
        )
        assert fb_res.status_code == 201

    drift_res = await c.get(f"/api/v1/ml/registry/{reg_id}/drift")
    assert drift_res.status_code == 200
    drift_data = drift_res.json()
    assert drift_data["sample_count"] == 4
    assert drift_data["mean_absolute_error"] == 2.0
    assert drift_data["mean_error"] == 1.0


@pytest.mark.integration
async def test_cross_tenant_inference_isolation(identity):
    c, app, owner, ids, emails, portfolio, project = await setup(identity)
    row, _, _ = await create_registry(c, app, owner, ids, project)
    reg_id = row["id"]
    proj_id = project["id"]

    # Log an inference in Tenant A
    inf_res = await send(
        c,
        "POST",
        "/ml/inferences",
        headers={"idempotency-key": str(uuid4())},
        json={
            "project_id": proj_id,
            "registry_id": reg_id,
            "input_features": {"metric": "test"},
            "predicted_value": 42.0,
        },
    )
    assert inf_res.status_code == 201
    inf_id = inf_res.json()["id"]

    # Switch to Tenant B (user "other")
    await login(c, emails, "other", org=ids["b"])

    # Attempt to post feedback referencing Tenant A's inference and project
    cross_fb = await send(
        c,
        "POST",
        "/ml/feedback",
        headers={"idempotency-key": str(uuid4())},
        json={
            "project_id": proj_id,
            "inference_id": inf_id,
            "metric_name": "tamper",
            "actual_value": 0.0,
        },
    )
    assert cross_fb.status_code in {403, 404}

    # Verify directly via DB that Tenant B sees 0 inferences and 0 feedback rows
    async with app.state.engine.begin() as conn:
        await context(conn, ids["other"], ids["b"], "Admin")
        count_inf = await conn.scalar(sa.select(sa.func.count()).select_from(inferences))
        count_fb = await conn.scalar(sa.select(sa.func.count()).select_from(ground_truth))
        assert count_inf == 0
        assert count_fb == 0


@pytest.mark.integration
async def test_invalid_foreign_keys_rejected(identity):
    c, app, owner, ids, emails, portfolio, project = await setup(identity)
    proj_id = project["id"]

    # Post inference with non-existent registry_id -> 404
    bad_inf = await send(
        c,
        "POST",
        "/ml/inferences",
        headers={"idempotency-key": str(uuid4())},
        json={
            "project_id": proj_id,
            "registry_id": str(uuid4()),
            "input_features": {},
            "predicted_value": 1.0,
        },
    )
    assert bad_inf.status_code == 404

    # Post feedback with non-existent inference_id -> 404
    bad_fb = await send(
        c,
        "POST",
        "/ml/feedback",
        headers={"idempotency-key": str(uuid4())},
        json={
            "project_id": proj_id,
            "inference_id": str(uuid4()),
            "metric_name": "variance",
            "actual_value": 5.0,
        },
    )
    assert bad_fb.status_code == 404


@pytest.mark.integration
async def test_migration_0022_upgrade_downgrade_lifecycle(identity, monkeypatch):
    c, app, owner, ids, emails, portfolio, project = await setup(identity)
    migration_21 = import_module("services.api.migrations.versions.0021_model_registry")
    migration_22 = import_module("services.api.migrations.versions.0022_inference_feedback")

    async with owner.begin() as conn:
        assert await conn.scalar(sa.text("SELECT current_database()")) == "ppm_test"

        def cycle(sync):
            op_ctx = Operations(MigrationContext.configure(sync))
            monkeypatch.setattr(migration_22, "op", op_ctx)
            monkeypatch.setattr(migration_21, "op", op_ctx)
            # Downgrade 0022
            migration_22.downgrade()
            # Upgrade 0022
            migration_22.upgrade()

        await conn.run_sync(cycle)

        # Confirm tables exist
        names = (
            (
                await conn.execute(
                    sa.text(
                        "SELECT tablename FROM pg_tables WHERE schemaname='public' "
                        "AND tablename IN ('ml_inferences', 'ml_ground_truth') "
                        "ORDER BY tablename"
                    )
                )
            )
            .scalars()
            .all()
        )
        assert set(names) == {"ml_inferences", "ml_ground_truth"}
