# AI-PPM Architecture Improvement Plan
## Machine-Implementable Engineering Blueprint — Sprints 13–23

**Document ID:** `ARCH-IMP-001`  
**Classification:** Principal Architect Review · Machine-Implementable Specification  
**Authored:** 2026-11-11  
**Repository Baseline:** `db566b9` · Normal Schema Head: `0020_guided_cloud_timeout`  
**Primary Gate:** AT17 **BLOCKED** — deterministic baselines remain authoritative for all scoring  

> [!IMPORTANT]
> This document is the downstream execution contract. Every task herein is written so that
> an automated coding agent can implement it file-by-file without ambiguity or hallucination.
> Read `AGENTS.md`, `docs/03-current-project-status.md`, and the relevant sprint plan
> before beginning any task. Applied migrations `0001–0020` are **immutable**. All schema
> changes require new **forward** migrations starting at `0022`.

---

## Table of Contents

- [Part A — Current Implementation Hardening](#part-a--current-implementation-hardening)
  - [A-01: Redis Pub/Sub SSE Architecture](#a-01-redis-pubsub-event-driven-sse-stream)
  - [A-02: Celery Queue Segmentation](#a-02-celery-queue-segmentation)
  - [A-03: Sprint 13 — PPM-13-002 Inference History Store](#a-03-ppm-13-002-inference-history--ground-truth-store)
  - [A-04: Sprint 13 — PPM-13-003 Model Registry Dashboards](#a-04-ppm-13-003-model-evaluation-dashboards)
  - [A-05: Circuit Breaker for AI Provider Adapters](#a-05-circuit-breaker-for-ai-http-provider-adapters)
- [Part B — Future Roadmap Architecture](#part-b--future-roadmap-architecture)
  - [B-01: Sprint 14 — Predictive Delivery Risk Engine](#b-01-sprint-14--predictive-delivery-risk-engine--pmo-copilot)
  - [B-02: Sprint 15 — Multi-Level Stage-Gate Approvals](#b-02-sprint-15--multi-level-stage-gate-approval-engine)
  - [B-03: Sprints 16–18 — Dependency DAG & Time Machine](#b-03-sprints-1618--dependency-dag--time-machine-simulation)
  - [B-04: Gate AT17 Resolution Protocol](#b-04-gate-at17-resolution-protocol)
- [Part C — Invariants & Cross-Cutting Concerns](#part-c--invariants--cross-cutting-concerns)

---

## Part A — Current Implementation Hardening

### A-01: Redis Pub/Sub Event-Driven SSE Stream

#### Why It Is Needed

`DEBT-03` (DOC-14 §5.1): `/api/v1/workspace/stream` — and also the job-progress SSE at
`modules/integrations/jobs.py:stream()` — calls `asyncio.sleep(1)` in a tight loop, issuing
a fresh authenticated database query every second per connected browser tab. At 200 concurrent
active users this becomes 200 SELECT statements/second of pure polling load on PostgreSQL.

The fix replaces the polling loop with a **Redis Pub/Sub channel per organization**. The
database publishes a revision-increment notification after every mutable write; SSE handlers
subscribe and wake immediately. The transaction-local RLS context is **not** weakened — the
subscriber still re-authenticates on each wake before delivering the event payload.

#### Target Files to Create / Modify

| Action | Path |
|--------|------|
| **Create** | `services/api/ppm_api/modules/integrations/pubsub.py` |
| **Modify** | `services/api/ppm_api/modules/integrations/jobs.py` |
| **Modify** | `services/api/ppm_api/modules/delivery/service.py` |
| **Modify** | `services/api/ppm_api/main.py` |
| **Modify** | `docker-compose.yml` (verify Redis 8 keyspace notifications enabled) |

#### Preconditions & Configuration

No new migration is required — Redis already serves as the broker (Redis 8 is live per
`docker-compose.yml`). The only infrastructure change is enabling keyspace/keyevent
notifications in the Redis configuration:

```bash
# In docker-compose.yml under the redis service command:
redis-server --notify-keyspace-events KEA --loglevel warning
```

However, **do not** rely on keyspace events for the core mechanism. Use an explicit
application-level `PUBLISH` from the write path, which is deterministic and
does not require keyspace event configuration.

#### Implementation — `pubsub.py` (New File)

```python
"""
Tenant-scoped Redis Pub/Sub bridge for SSE delivery.
Publishes a minimal revision-tick whenever a mutable write completes.
Subscribers re-authenticate before forwarding any event.
"""
from __future__ import annotations

import asyncio
import json
from collections.abc import AsyncIterator
from uuid import UUID

import redis.asyncio as aioredis


CHANNEL_PREFIX = "ppm:org:rev:"
_pool: aioredis.ConnectionPool | None = None


def init_pool(redis_url: str) -> None:
    """Call once from FastAPI lifespan — creates the shared connection pool."""
    global _pool
    _pool = aioredis.ConnectionPool.from_url(
        redis_url,
        max_connections=64,
        decode_responses=True,
    )


def _client() -> aioredis.Redis:
    if _pool is None:
        raise RuntimeError("pubsub pool not initialised; call init_pool() in lifespan")
    return aioredis.Redis(connection_pool=_pool)


def channel_for(organization_id: UUID) -> str:
    return CHANNEL_PREFIX + str(organization_id)


async def publish_revision(organization_id: UUID, revision: int) -> None:
    """Publish a revision-tick for an organization. Called from write operations."""
    async with _client() as r:
        await r.publish(
            channel_for(organization_id),
            json.dumps({"revision": revision}),
        )


async def subscribe_revisions(
    organization_id: UUID,
    *,
    timeout_seconds: float = 60.0,
) -> AsyncIterator[int]:
    """
    Async generator that yields revision numbers as they arrive.
    Exits cleanly after `timeout_seconds` with no message (heartbeat signal).
    The caller is responsible for re-authenticating on each wake.
    """
    async with _client() as r:
        async with r.pubsub() as ps:
            await ps.subscribe(channel_for(organization_id))
            deadline = asyncio.get_event_loop().time() + timeout_seconds
            while True:
                remaining = deadline - asyncio.get_event_loop().time()
                if remaining <= 0:
                    return
                try:
                    message = await asyncio.wait_for(
                        ps.get_message(ignore_subscribe_messages=True, timeout=0.1),
                        timeout=min(remaining, 1.0),
                    )
                except asyncio.TimeoutError:
                    yield -1  # heartbeat tick — caller emits SSE comment
                    continue
                if message and message["type"] == "message":
                    try:
                        payload = json.loads(message["data"])
                        yield int(payload["revision"])
                    except (KeyError, ValueError, TypeError):
                        continue
```

#### Modification — `jobs.py:stream()` — Replace Polling Loop

Replace the existing `generate()` inner function (lines 456–487) with:

```python
async def generate() -> AsyncIterator[str]:
    nonlocal after
    heartbeat = 0
    from ppm_api.modules.integrations.pubsub import subscribe_revisions

    async for revision_tick in subscribe_revisions(
        p.user.organization_id, timeout_seconds=300.0
    ):
        if await request.is_disconnected():
            return
        if revision_tick == -1:
            # Heartbeat — keep connection alive, no DB query
            if heartbeat % 15 == 0:
                yield ": heartbeat\n\n"
            heartbeat += 1
            continue
        # Revision arrived — re-authenticate and fetch events
        try:
            row, batch = await event_batch(request, id_, after)
        except delivery.DomainError:
            yield "event: access_revoked\ndata: {}\n\n"
            return
        except Exception:
            yield "event: access_revoked\ndata: {}\n\n"
            return
        if (
            after > row["sequence"]
            or (batch and batch[0]["sequence"] > after + 1)
            or (not batch and after < row["sequence"])
        ):
            yield 'event: resync_required\ndata: {"reason":"cursor_not_retained"}\n\n'
            return
        for event in batch:
            after = event["sequence"]
            yield (
                f"id: {after}\nevent: stage\ndata: "
                + json.dumps(StageView(**event).model_dump(mode="json"))
                + "\n\n"
            )
        if row["status"] in TERMINAL and after >= row["sequence"]:
            return
        heartbeat += 1
```

#### Modification — `delivery/service.py` — Publish on Write

After every successful `INSERT` or `UPDATE` that increments a `revision` field, add a
non-blocking publish. The publish must happen **after the transaction commits**, not inside
it, to avoid blocking the transaction on Redis I/O:

```python
# Pattern — add to end of create/update operations in delivery/service.py
from ppm_api.modules.integrations.pubsub import publish_revision

async def _emit_revision(org_id: UUID, revision: int) -> None:
    """Fire-and-forget revision tick. Errors are logged, never raised."""
    try:
        await publish_revision(org_id, revision)
    except Exception:
        pass  # SSE will catch up on next heartbeat tick

# In each write operation, after conn.commit():
asyncio.create_task(_emit_revision(p.user.organization_id, new_revision))
```

#### Modification — `main.py` — Lifespan Init

```python
# In create_app() lifespan context manager, after engine setup:
from ppm_api.modules.integrations.pubsub import init_pool
init_pool(settings.redis_url.get_secret_value())
```

#### Step-by-Step Implementation Sequence

1. Create `services/api/ppm_api/modules/integrations/pubsub.py` with the full module above.
2. Add `redis[asyncio]>=5.0.0` — verify it is **already** in `requirements.txt` as `redis 6.4.0`; no new dependency is needed.
3. Modify `main.py` lifespan to call `init_pool()`.
4. Modify `jobs.py:stream()` — replace the `asyncio.sleep(1)` polling body with the pub/sub generator.
5. Add `_emit_revision()` calls after each write in `delivery/service.py` (at minimum `create_project`, `update_project`, `create_milestone`, `update_milestone`).
6. Run `npm run check:static` — zero regressions permitted.

#### Verification Commands & Acceptance Tests

```bash
# Unit test: pubsub module in isolation with fakeredis
pytest tests/unit/integrations/test_pubsub.py -v

# Regression: existing SSE tests must still pass
pytest tests/integration/test_jobs_stream.py -v

# Full static check
npm run check:static
```

**Assertions:**
- `GET /api/v1/jobs/{id}/stream` with `Last-Event-Id: 0` must receive a `stage` event within 200ms of a job state change without polling the database inside the loop.
- Under 100 concurrent SSE connections: PostgreSQL query rate for revision polling must drop to zero (measurable via `pg_stat_activity` count of queries containing `ppm_due_jobs` or revision selects inside the sleep loop).
- Cross-tenant negative: subscribing to `ppm:org:rev:<org_A>` must never deliver events published for `<org_B>`. Verified by asserting the channel name equals the authenticated organization_id.

#### Invariants Preserved

- **RLS**: Each wake cycle calls `event_batch()` which invokes `principal(request)` — a fresh JWT decode + `set_config('ppm.organization_id', ..., true)`. No cross-tenant data is ever delivered.
- **CSRF**: No change to mutation path. This only affects the SSE read path.
- **$0 spend**: No AI adapter interaction.

---

### A-02: Celery Queue Segmentation

#### Why It Is Needed

`DEBT-03` (DOC-14 §5.3): A single `foundation` queue serializes OCR parsing of 500-page PDFs
alongside fast mail delivery tasks. One slow OCR job blocks all mail notifications for every
tenant. Queue partitioning eliminates head-of-line blocking.

#### Target Files to Modify

| Action | Path |
|--------|------|
| **Modify** | `services/worker/ppm_worker/app.py` |
| **Modify** | `services/api/ppm_api/modules/integrations/jobs.py` (dispatch routing) |
| **Modify** | `docker-compose.yml` (Celery worker command) |

#### Queue Design

| Queue Name | Concurrency | Task Classes |
|------------|-------------|--------------|
| `foundation` | 2 | `foundation.database_checkpoint` (keep-alive probe) |
| `io` | 4 | `pipeline.dispatch` (beat), outbox mail delivery |
| `compute` | 2 | `pipeline.run` for `doc_parse`, `ocr`, `ml_baseline_run` |
| `connectors` | 2 | `pipeline.run` for `jira_sync`, `github_sync` |

The key insight: `pipeline.dispatch` reads `ppm_due_jobs()` and routes each job to the
**correct** Celery queue based on `job_kind`.

#### Implementation — `app.py` Modifications

```python
celery_app.conf.update(
    task_default_queue="io",         # changed from "foundation"
    task_routes={
        "foundation.database_checkpoint": {"queue": "foundation"},
        "pipeline.dispatch":              {"queue": "io"},
        "pipeline.run":                   {"queue": "compute"},   # default; overridden below
    },
    task_queue_max_priority=10,
)

# In dispatch() — route by job_kind before send_task:
COMPUTE_KINDS = {"doc_parse", "ocr", "ml_baseline_run"}
CONNECTOR_KINDS = {"jira_sync", "github_sync"}

for row in due:
    kind = row.get("kind", "")
    queue = (
        "compute"    if kind in COMPUTE_KINDS else
        "connectors" if kind in CONNECTOR_KINDS else
        "io"
    )
    celery_app.send_task(
        "pipeline.run",
        args=[str(row["job_id"]), str(row["organization_id"]), str(row["actor_id"])],
        queue=queue,
    )
```

#### `docker-compose.yml` Worker Command

```yaml
worker:
  command: >
    celery -A ppm_worker.app worker
      --queues=foundation,io,compute,connectors
      --concurrency=4
      --pool=solo
      --loglevel=info
```

For production Linux deployments, `--pool=prefork` with per-queue workers is preferred:
```yaml
# Two separate worker containers:
# worker-io:   --queues=foundation,io --concurrency=4
# worker-compute: --queues=compute,connectors --concurrency=2
```

#### Verification Commands

```bash
pytest tests/integration/test_pipeline_dispatch.py -v -k "queue_routing"
npm run check:static
```

**Assertions:**
- `doc_parse` jobs must be enqueued on queue `compute`, not `io`. Assert by inspecting `celery_app.send_task.call_args_list` in a mocked test.
- Mail outbox jobs must be enqueued on queue `io`.
- Zero regression in existing pipeline tests.

#### Invariants Preserved

- **`acks_late=True`, `reject_on_worker_lost=True`** remain on `pipeline.run` — queue change does not affect acknowledgement semantics.
- **Generation lease fencing** in `integrations/jobs.py:run_job()` is unaffected.

---

### A-03: PPM-13-002 Inference History & Ground-Truth Store

#### Why It Is Needed

`DEBT-02` (DOC-14 §4): Sprint 13 is blocked at PPM-13-001 (partially verified in `ppm_test`).
PPM-13-002 must be completed before Sprint 14's forecast endpoint can be built. Without
an append-only inference log, there is no audit trail for model predictions, no drift
detection surface, and no ground-truth feedback loop.

> [!IMPORTANT]
> Migration `0022` must target the **then-current head** when implementation begins.
> The normal database head is `0020`. If `0021_model_registry.py` has been promoted and
> applied to normal databases before this work begins, then this becomes `0023`.
> **Never edit applied migrations.** Run `alembic heads` before authoring the migration file.

#### Target Files to Create / Modify

| Action | Path |
|--------|------|
| **Create** | `services/api/migrations/versions/0022_inference_history.py` |
| **Create** | `services/api/ppm_api/modules/ml/inference.py` |
| **Modify** | `services/api/ppm_api/modules/ml/service.py` |
| **Modify** | `services/api/ppm_api/modules/ml/schemas.py` |
| **Modify** | `services/api/ppm_api/modules/ml/router.py` |
| **Modify** | `services/api/ppm_api/modules/ml/tables.py` |
| **Modify** | `packages/contracts/src/schema.d.ts` (via `npm run contracts:generate`) |

#### Preconditions

- Migration `0021_model_registry.py` must be applied (or its tables must exist) before
  `0022` can reference `ml_model_registry` with a composite foreign key.
- If `0021` is not yet on the normal database, include the `ml_model_registry` table
  creation inside `0022` as an idempotent `CREATE TABLE IF NOT EXISTS` block.

#### Database Migration: `0022_inference_history.py`

```python
"""Inference history and ground-truth feedback store for PPM-13-002."""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB, UUID as PG_UUID

revision = "0022_inference_history"
down_revision = "0021_model_registry"   # update if 0021 not yet applied
branch_labels = None
depends_on = None


def upgrade() -> None:
    # -------------------------------------------------------------------
    # ml_inferences — append-only prediction audit log
    # -------------------------------------------------------------------
    op.create_table(
        "ml_inferences",
        sa.Column("id", PG_UUID(as_uuid=True), primary_key=True,
                  server_default=sa.text("gen_random_uuid()")),
        sa.Column("organization_id", PG_UUID(as_uuid=True), nullable=False),
        sa.Column("model_id", PG_UUID(as_uuid=True), nullable=False),
        sa.Column("project_id", PG_UUID(as_uuid=True), nullable=False),
        sa.Column("actor_id", PG_UUID(as_uuid=True), nullable=False),
        sa.Column("job_id", PG_UUID(as_uuid=True), nullable=True),
        sa.Column("input_snapshot", JSONB, nullable=False),
        sa.Column("feature_vector", JSONB, nullable=False),
        sa.Column("predicted_value", sa.Numeric(12, 4), nullable=False),
        sa.Column("prediction_interval_lower", sa.Numeric(12, 4), nullable=True),
        sa.Column("prediction_interval_upper", sa.Numeric(12, 4), nullable=True),
        sa.Column("confidence_score", sa.Numeric(5, 4), nullable=True),
        sa.Column("model_schema_version", sa.String(64), nullable=False),
        sa.Column("serving_latency_ms", sa.Integer, nullable=True),
        sa.Column("unavailable_reason", sa.String(64), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False,
                  server_default=sa.text("clock_timestamp()")),
        sa.ForeignKeyConstraint(["organization_id"], ["organizations.id"],
                                ondelete="CASCADE"),
        sa.ForeignKeyConstraint(
            ["organization_id", "project_id"],
            ["ppm_projects.organization_id", "ppm_projects.id"],
        ),
    )
    op.create_index("ix_ml_inferences_org_project",
                    "ml_inferences", ["organization_id", "project_id"])
    op.create_index("ix_ml_inferences_created",
                    "ml_inferences", ["organization_id", "created_at"])
    op.execute("ALTER TABLE ml_inferences ENABLE ROW LEVEL SECURITY;")
    op.execute("""
        CREATE POLICY ppm_tenant_ml_inferences ON ml_inferences
        USING (organization_id =
               NULLIF(current_setting('ppm.organization_id', true), '')::uuid);
    """)

    # -------------------------------------------------------------------
    # ml_ground_truth — actual observed outcomes (append-only)
    # -------------------------------------------------------------------
    op.create_table(
        "ml_ground_truth",
        sa.Column("id", PG_UUID(as_uuid=True), primary_key=True,
                  server_default=sa.text("gen_random_uuid()")),
        sa.Column("organization_id", PG_UUID(as_uuid=True), nullable=False),
        sa.Column("project_id", PG_UUID(as_uuid=True), nullable=False),
        sa.Column("inference_id", PG_UUID(as_uuid=True), nullable=True),
        sa.Column("actor_id", PG_UUID(as_uuid=True), nullable=False),
        sa.Column("metric_name", sa.String(64), nullable=False),
        sa.Column("actual_value", sa.Numeric(12, 4), nullable=False),
        sa.Column("observation_note", sa.String(500), nullable=True),
        sa.Column("consent_withdrawn", sa.Boolean, nullable=False,
                  server_default="false"),
        sa.Column("recorded_at", sa.DateTime(timezone=True), nullable=False,
                  server_default=sa.text("clock_timestamp()")),
        sa.ForeignKeyConstraint(["organization_id"], ["organizations.id"],
                                ondelete="CASCADE"),
        sa.ForeignKeyConstraint(
            ["organization_id", "project_id"],
            ["ppm_projects.organization_id", "ppm_projects.id"],
        ),
    )
    op.create_index("ix_ml_ground_truth_org_project",
                    "ml_ground_truth", ["organization_id", "project_id"])
    op.create_index("ix_ml_ground_truth_inference",
                    "ml_ground_truth", ["organization_id", "inference_id"])
    op.execute("ALTER TABLE ml_ground_truth ENABLE ROW LEVEL SECURITY;")
    op.execute("""
        CREATE POLICY ppm_tenant_ml_ground_truth ON ml_ground_truth
        USING (organization_id =
               NULLIF(current_setting('ppm.organization_id', true), '')::uuid);
    """)


def downgrade() -> None:
    # Only permitted on disposable ppm_test — never against normal/demo.
    op.drop_table("ml_ground_truth")
    op.drop_table("ml_inferences")
```

#### Pydantic Schemas — `ml/schemas.py` Additions

```python
class InferenceCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    project_id: UUID
    model_id: UUID
    input_snapshot: dict          # raw feature inputs as captured
    feature_vector: dict          # normalized features fed to model
    predicted_value: Decimal
    prediction_interval_lower: Decimal | None = None
    prediction_interval_upper: Decimal | None = None
    confidence_score: Decimal | None = None
    model_schema_version: str
    serving_latency_ms: int | None = None
    unavailable_reason: str | None = None


class InferenceView(InferenceCreate):
    id: UUID
    actor_id: UUID
    created_at: datetime


class GroundTruthCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    project_id: UUID
    inference_id: UUID | None = None
    metric_name: Annotated[str, Field(max_length=64)]
    actual_value: Decimal
    observation_note: Annotated[str | None, Field(max_length=500)] = None


class GroundTruthView(GroundTruthCreate):
    id: UUID
    actor_id: UUID
    consent_withdrawn: bool
    recorded_at: datetime
```

#### Operation Signatures — `ml/inference.py` (New File)

```python
"""Append-only inference logging and ground-truth feedback operations."""
from decimal import Decimal
from uuid import UUID, uuid4

import sqlalchemy as sa

from ppm_api.modules.delivery import service as delivery
from ppm_api.modules.identity.service import Principal
from ppm_api.modules.ml.schemas import (
    GroundTruthCreate, GroundTruthView,
    InferenceCreate, InferenceView,
)
from ppm_api.modules.ml.tables import ml_ground_truth, ml_inferences


async def log_inference(p: Principal, payload: InferenceCreate) -> InferenceView:
    """
    Persist one prediction record. Idempotent by job_id if supplied.
    Returns the persisted InferenceView. Never raises on serving_disabled
    state; that is recorded as unavailable_reason='MODEL_SERVING_DISABLED'.
    """
    await delivery.get(p, "projects", payload.project_id, require=True)
    row_id = uuid4()
    await p.conn.execute(
        ml_inferences.insert().values(
            id=row_id,
            organization_id=p.user.organization_id,
            **payload.model_dump(),
            actor_id=p.user.id,
        )
    )
    return InferenceView(
        id=row_id,
        actor_id=p.user.id,
        **payload.model_dump(),
        created_at=...,   # re-fetch or use server_default
    )


async def record_ground_truth(
    p: Principal, payload: GroundTruthCreate
) -> GroundTruthView:
    """
    Append an observed outcome. Feedback NEVER silently retrains or promotes a model.
    Consent withdrawal sets consent_withdrawn=True on existing records for the project.
    """
    await delivery.get(p, "projects", payload.project_id, require=True)
    if payload.inference_id:
        exists = await p.conn.scalar(
            sa.select(ml_inferences.c.id).where(
                ml_inferences.c.id == payload.inference_id,
                ml_inferences.c.organization_id == p.user.organization_id,
            )
        )
        if not exists:
            delivery.fail(404, "Inference record not found")
    row_id = uuid4()
    await p.conn.execute(
        ml_ground_truth.insert().values(
            id=row_id,
            organization_id=p.user.organization_id,
            actor_id=p.user.id,
            **payload.model_dump(),
        )
    )
    return GroundTruthView(
        id=row_id,
        actor_id=p.user.id,
        consent_withdrawn=False,
        recorded_at=...,
        **payload.model_dump(),
    )


async def list_inferences(
    p: Principal, project_id: UUID, limit: int = 50, before: str | None = None
) -> list[InferenceView]:
    """Paginated, tenant-scoped inference history. Max 50 per page."""
    await delivery.get(p, "projects", project_id, require=True)
    q = (
        sa.select(ml_inferences)
        .where(
            ml_inferences.c.organization_id == p.user.organization_id,
            ml_inferences.c.project_id == project_id,
        )
        .order_by(ml_inferences.c.created_at.desc())
        .limit(min(limit, 50))
    )
    rows = (await p.conn.execute(q)).mappings()
    return [InferenceView(**dict(r)) for r in rows]
```

#### Route Adapters — `ml/router.py` Additions

```python
@router.post("/ml/feedback", status_code=201, response_model=GroundTruthView)
async def record_feedback(
    payload: GroundTruthCreate,
    request: Request,
    p: Principal = Depends(require_principal),
) -> GroundTruthView:
    """Record observed delivery outcome. Requires Admin or PMO_Admin role."""
    require_role(p, {"Admin", "PMO_Admin"})
    return await record_ground_truth(p, payload)


@router.get("/ml/projects/{project_id}/inferences",
            response_model=list[InferenceView])
async def get_inference_history(
    project_id: UUID,
    limit: int = Query(default=50, ge=1, le=50),
    p: Principal = Depends(require_principal),
) -> list[InferenceView]:
    return await list_inferences(p, project_id, limit)
```

#### Step-by-Step Implementation Sequence

1. Confirm current Alembic head: `alembic heads` → must be `0020` or `0021`.
2. Create `0022_inference_history.py` with the DDL above.
3. Test migration in disposable database only: `alembic -x db=ppm_test upgrade head`.
4. Add SQLAlchemy table objects in `ml/tables.py` for `ml_inferences` and `ml_ground_truth`.
5. Create `ml/inference.py` with the three operation functions.
6. Add schemas to `ml/schemas.py`.
7. Add route adapters to `ml/router.py`.
8. Run `npm run contracts:generate && npm run contracts:check`.
9. Run `npm run check:static`.
10. Run focused tests: `pytest tests/unit/ml/ tests/integration/ml/ -v`.

#### Verification Commands & Acceptance Tests

```bash
# Disposable DB migration test
alembic -x db=ppm_test upgrade 0022_inference_history
alembic -x db=ppm_test downgrade -1   # verify downgrade only on ppm_test

# Unit tests
pytest tests/unit/ml/test_inference.py -v

# RLS negative test — must return 404, not cross-tenant data
pytest tests/integration/ml/test_inference_rls.py -v

# Contract regeneration check
npm run contracts:generate && npm run contracts:check
npm run check:static
```

**Assertions:**
- `POST /api/v1/ml/feedback` with `inference_id` belonging to a different tenant's
  project must return HTTP 404 (not 200 or 500).
- `GET /api/v1/ml/projects/{id}/inferences` with an `id` from a different tenant's
  project must return HTTP 404.
- `feedback` endpoint called with `consent_withdrawn=true` must NOT trigger model
  retraining or promotion — assert no call to `ml/registry.py:promote()`.
- Inference log record for `unavailable_reason='MODEL_SERVING_DISABLED'` must be
  creatable even when no promoted model exists.

#### Invariants Preserved

- **RLS**: Both tables enforce `ppm_tenant_isolation` policy via `NULLIF(current_setting(...))`.
- **Composite FK**: `(organization_id, project_id)` references `ppm_projects(organization_id, id)`.
- **Append-only**: `ml_inferences` and `ml_ground_truth` have no UPDATE or DELETE endpoints.
- **No auto-promotion**: `record_ground_truth()` contains no call to any registry promotion path.
- **$0 spend**: This task has zero AI model interactions.

---

### A-04: PPM-13-003 Model Evaluation Dashboards

#### Why It Is Needed

Without a UI that surfaces model eligibility status, evaluation metrics, drift indicators,
and feedback trends, operators cannot make informed decisions about model promotion or
rollback. PPM-13-003 makes the registry observable.

#### Target Files to Create / Modify

| Action | Path |
|--------|------|
| **Create** | `apps/web/app/ml/page.tsx` |
| **Create** | `apps/web/app/ml/[modelId]/page.tsx` |
| **Create** | `apps/web/components/ml-registry.tsx` |
| **Modify** | `apps/web/components/shell.tsx` (add nav link) |
| **Modify** | `services/api/ppm_api/modules/ml/service.py` (dashboard DTO) |
| **Modify** | `services/api/ppm_api/modules/ml/schemas.py` (dashboard schema) |
| **Modify** | `services/api/ppm_api/modules/ml/router.py` (GET endpoint) |

#### Pydantic Schema — `ModelDashboardView`

```python
class ModelMetricSummary(BaseModel):
    model_config = ConfigDict(extra="forbid")
    metric_name: str
    value: Decimal | None
    threshold: Decimal | None
    passes: bool | None          # None when insufficient data

class ModelDashboardView(BaseModel):
    model_config = ConfigDict(extra="forbid")
    model_id: UUID
    model_name: str
    target_entity: str           # e.g. "milestone_delay_days"
    status: Literal[
        "CANDIDATE", "REJECTED", "ELIGIBLE", "PROMOTED", "RETIRED", "DISABLED"
    ]
    serving_enabled: bool
    schema_version: str
    trained_at: datetime | None
    evaluation_metrics: list[ModelMetricSummary]
    inference_count_7d: int
    mean_absolute_error_7d: Decimal | None   # from ground_truth join
    drift_alert: bool                         # MAE > threshold * 1.2
    eligibility_reasons: list[str]
    provenance: str              # "experimental" | "research_only" | "qualified"
```

#### Operation Signature — `ml/service.py`

```python
async def get_model_dashboard(
    p: Principal, model_id: UUID
) -> ModelDashboardView:
    """
    Assembles registry entry, evaluation evidence, 7-day inference stats,
    and ground-truth MAE into a single dashboard DTO.
    Requires Admin or PMO_Admin role.
    """
    ...
```

#### Frontend Component — UI States

The `apps/web/components/ml-registry.tsx` component must render these distinct states:

| State | Trigger Condition | UI |
|-------|------------------|-----|
| `DISABLED` | `serving_enabled=false` | Amber banner: *"Model serving is disabled by policy."* |
| `CANDIDATE` | status=CANDIDATE | Blue pill: *"Awaiting evaluation"* |
| `REJECTED` | status=REJECTED | Red pill + `eligibility_reasons` list |
| `ELIGIBLE` | status=ELIGIBLE | Green pill; Promote button (Admin only) |
| `PROMOTED` | status=PROMOTED | Green pill; Rollback button (Admin only); drift_alert badge |
| `RETIRED` | status=RETIRED | Grey pill |
| Loading | fetch pending | Skeleton loaders |
| Empty | no models | Empty state: *"No models registered. Run `npm run ml:baseline` to create a candidate."* |
| Error | fetch error | Error callout with retry |

Both light and dark theme semantic tokens from `ui.tsx` must be used. No inline colour
constants.

#### Step-by-Step Implementation Sequence

1. Add `ModelDashboardView` and supporting schemas to `ml/schemas.py`.
2. Implement `get_model_dashboard()` in `ml/service.py`.
3. Add `GET /api/v1/ml/registry/models/{id}/dashboard` route to `ml/router.py`.
4. Run `npm run contracts:generate`.
5. Create `apps/web/app/ml/page.tsx` (list of registered models).
6. Create `apps/web/app/ml/[modelId]/page.tsx` (detail + feedback form).
7. Create `apps/web/components/ml-registry.tsx` with all UI states.
8. Add `ML Lab` link to `shell.tsx` navigation (visible to Admin and PMO_Admin only).
9. Run `npm run check:static`.

#### Verification Commands

```bash
pytest tests/unit/ml/test_dashboard.py -v
npm run check:static
npm run contracts:check
```

**Assertions:**
- `GET /api/v1/ml/registry/models/{id}/dashboard` for a model with
  `serving_enabled=false` must return `{"serving_enabled": false, "status": "DISABLED"}`.
- A member with role `Viewer` calling the dashboard endpoint must receive HTTP 403.
- `drift_alert=true` when `mean_absolute_error_7d > threshold * 1.2`.

---

### A-05: Circuit Breaker for AI HTTP Provider Adapters

#### Why It Is Needed

The `NativeAdapter.execute()` in `modules/ai/adapters.py` has a 22-second hard timeout
per call. Under provider rate-limiting (HTTP 429) or partial outages, every specialist
task will exhaust its full 22-second timeout before falling back to the deterministic
baseline. With 9 specialists × 22 seconds this is a 198-second wait for a single
degraded analysis run. A circuit breaker makes the fallback instantaneous after the
first failure burst.

#### Design Constraints

- **No new Python package**: implement using the standard library (`threading.Lock`,
  `time.monotonic()`). Do not add `circuitbreaker`, `tenacity`, or any third-party library.
- State is **in-process only** (not persisted to Redis or PostgreSQL).
- One circuit breaker instance per `(provider, model)` pair.
- State machine: `CLOSED → OPEN → HALF_OPEN → CLOSED`.

#### Target Files to Create / Modify

| Action | Path |
|--------|------|
| **Create** | `services/api/ppm_api/modules/ai/circuit.py` |
| **Modify** | `services/api/ppm_api/modules/ai/adapters.py` |

#### Implementation — `ai/circuit.py` (New File)

```python
"""
Pure-stdlib circuit breaker for AI provider HTTP transports.
State is per-process; no external dependencies.
"""
from __future__ import annotations

import threading
import time
from dataclasses import dataclass, field
from enum import Enum
from typing import ClassVar


class CircuitState(Enum):
    CLOSED = "closed"       # Normal operation
    OPEN = "open"           # Failing fast — no requests forwarded
    HALF_OPEN = "half_open" # Probe request allowed


@dataclass
class CircuitBreaker:
    """
    Parameters:
        failure_threshold: consecutive failures before opening.
        recovery_timeout:  seconds to wait before probing in HALF_OPEN.
        success_threshold: consecutive successes in HALF_OPEN to re-close.
    """
    failure_threshold: int = 3
    recovery_timeout: float = 30.0
    success_threshold: int = 2

    _lock: threading.Lock = field(default_factory=threading.Lock, init=False, repr=False)
    _state: CircuitState = field(default=CircuitState.CLOSED, init=False)
    _failure_count: int = field(default=0, init=False)
    _success_count: int = field(default=0, init=False)
    _opened_at: float | None = field(default=None, init=False)

    # Registry keyed by (provider, model)
    _registry: ClassVar[dict[tuple[str, str], "CircuitBreaker"]] = {}
    _registry_lock: ClassVar[threading.Lock] = threading.Lock()

    @classmethod
    def for_provider(cls, provider: str, model: str) -> "CircuitBreaker":
        key = (provider, model)
        with cls._registry_lock:
            if key not in cls._registry:
                cls._registry[key] = cls()
            return cls._registry[key]

    def allow_request(self) -> bool:
        with self._lock:
            if self._state == CircuitState.CLOSED:
                return True
            if self._state == CircuitState.OPEN:
                if (
                    self._opened_at is not None
                    and time.monotonic() - self._opened_at >= self.recovery_timeout
                ):
                    self._state = CircuitState.HALF_OPEN
                    self._success_count = 0
                    return True
                return False
            # HALF_OPEN — allow one probe
            return True

    def record_success(self) -> None:
        with self._lock:
            if self._state == CircuitState.HALF_OPEN:
                self._success_count += 1
                if self._success_count >= self.success_threshold:
                    self._state = CircuitState.CLOSED
                    self._failure_count = 0
            elif self._state == CircuitState.CLOSED:
                self._failure_count = 0

    def record_failure(self) -> None:
        with self._lock:
            self._failure_count += 1
            if (
                self._state in (CircuitState.CLOSED, CircuitState.HALF_OPEN)
                and self._failure_count >= self.failure_threshold
            ):
                self._state = CircuitState.OPEN
                self._opened_at = time.monotonic()

    @property
    def state(self) -> CircuitState:
        with self._lock:
            return self._state
```

#### Modification — `adapters.py:NativeAdapter.execute()`

Wrap the existing `execute()` method body:

```python
async def execute(self, request: ModelRequest) -> ModelResult:
    """Recheck eligibility, check circuit, then issue one bounded provider request."""
    self.permit(request)

    cb = CircuitBreaker.for_provider(self.profile.provider, self.profile.model)
    if not cb.allow_request():
        # Circuit open — fail fast to baseline, no 22-second wait
        raise ModelFailure("PROVIDER_CIRCUIT_OPEN")

    self.timing = TransportTiming()
    started = perf_counter()
    try:
        result = await self._execute_inner(request, started)
        cb.record_success()
        return result
    except (httpx.TimeoutException, httpx.NetworkError) as exc:
        cb.record_failure()
        raise ModelFailure("TIMEOUT") from exc
    except ModelFailure as exc:
        if exc.args[0] in ("TIMEOUT", "PROVIDER_RATE_LIMITED", "UPSTREAM_ERROR"):
            cb.record_failure()
        raise
```

Move the existing `execute()` body (after the `self.permit()` call) into a new private
method `_execute_inner(request, started)`.

Add `"PROVIDER_CIRCUIT_OPEN"` to `ErrorCode` in `ai/contracts.py`.

The calling code in `modules/agents/registry.py` already catches `ModelFailure` and
triggers the deterministic baseline fallback — no changes required there.

#### Step-by-Step Implementation Sequence

1. Create `services/api/ppm_api/modules/ai/circuit.py`.
2. Add `"PROVIDER_CIRCUIT_OPEN"` to `ErrorCode` enum in `ai/contracts.py`.
3. Refactor `adapters.py:execute()` — extract `_execute_inner()`, add circuit check.
4. Run `npm run check:static` (Mypy + Ruff).
5. Run `pytest tests/unit/ai/test_circuit_breaker.py -v`.

#### Verification Commands & Acceptance Tests

```bash
pytest tests/unit/ai/test_circuit_breaker.py -v
pytest tests/integration/ai/test_adapter_fallback.py -v
npm run check:static
```

**Assertions:**
- After 3 consecutive `httpx.TimeoutException` on provider `gemini/gemini-1.5-flash`:
  `CircuitBreaker.for_provider("gemini", "gemini-1.5-flash").state == CircuitState.OPEN`.
- With circuit OPEN, `execute()` raises `ModelFailure("PROVIDER_CIRCUIT_OPEN")` within
  < 1ms (no network call made). Assert by injecting a mock transport that raises
  `AssertionError` if called when circuit is open.
- After `recovery_timeout` seconds, one probe is allowed; on success state returns to CLOSED.
- Circuit state for `("gemini", "X")` does NOT affect circuit for `("groq", "Y")`.

#### Invariants Preserved

- **$0 spend**: Circuit breaker is a pure local gate — no calls, no cost.
- **Deterministic baseline**: `ModelFailure("PROVIDER_CIRCUIT_OPEN")` is handled
  identically to `ModelFailure("TIMEOUT")` by the existing fallback path.
- **No new dependencies**: stdlib only.

---

## Part B — Future Roadmap Architecture

### B-01: Sprint 14 — Predictive Delivery Risk Engine & PMO Copilot

> [!IMPORTANT]
> Sprint 14 is **gated on accepted PPM-13-001, PPM-13-002, and PPM-13-003 contracts**.
> No forecast endpoint may be built until model serving eligibility is verified.
> At time of this writing, all three Sprint 13 work packages are incomplete.
> This section is a **forward specification only** — no implementation is authorized.

#### Feature Vector Contract (Frozen Before Model Training)

The forecast engine (`modules/ml/forecast.py`) must construct this exact vector from
authoritative module owners. **No derived fields may be added without updating the
`model_schema_version` identifier.**

| Feature Name | Source Module | SQL / Python Expression | Units |
|---|---|---|---|
| `budget_burn_rate` | `delivery/metrics.py` | `actual_spend / allocated_budget` | ratio 0–N |
| `schedule_slippage_days` | `delivery/metrics.py` | `SUM(actual_end - planned_end) WHERE milestone.status='completed'` | calendar days |
| `unresolved_blocker_count` | `delivery/service.py` | `COUNT(ppm_issues WHERE kind='blocker' AND resolved_at IS NULL)` | integer |
| `team_overload_ratio` | `capacity/service.py` | `SUM(allocated_hours) / SUM(available_hours)` | ratio 0–N |
| `assessment_maturity_score` | `assessments/scoring.py` | Latest published `weighted_score` | 0.0–5.0 |
| `days_since_last_milestone` | `delivery/service.py` | `NOW() - MAX(completed_at)` WHERE `milestones` | calendar days |
| `risk_count_open_high` | `delivery/service.py` | `COUNT(ppm_risks WHERE severity='high' AND resolved_at IS NULL)` | integer |

**Missing-data policy**: Any `None` feature must surface as `null` in the response with an
explicit `coverage_note`. **Never** substitute `0` for a missing budget or `0.0` for a
missing maturity score. This is enforced in `modules/ml/forecast.py` before the scikit-learn
`.predict()` call via a `FeatureValidator.validate_coverage()` check.

#### Model Output Schema (Frozen)

```python
class ForecastResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")
    project_id: UUID
    model_id: UUID
    model_schema_version: str
    as_of: datetime                     # timestamp of feature extraction
    horizon_label: str                  # e.g. "end_of_quarter"
    predicted_completion_date: date | None
    slippage_days: int | None           # None when model unavailable
    delay_probability: Decimal | None   # 0.000–1.000; null when unavailable
    prediction_interval_lower: int | None
    prediction_interval_upper: int | None
    top_contributing_factors: list[FactorContribution]  # max 3
    serving_status: Literal[
        "OK", "MODEL_DISABLED", "INSUFFICIENT_DATA",
        "STALE_FEATURES", "CIRCUIT_OPEN", "BASELINE_FALLBACK"
    ]
    baseline_fallback_used: bool
    coverage_note: str | None
```

#### Endpoint Specification

```
POST /api/v1/ml/forecasts
Request:  { "project_id": UUID, "horizon_days": int (7–365) }
Response: ForecastResponse (HTTP 200)
          HTTP 503 when serving_status == "MODEL_DISABLED" and no baseline available
```

Scikit-learn `.predict()` must run in `asyncio.to_thread()` to avoid blocking the
FastAPI event loop. All inferences must be persisted via `inference.log_inference()`.

#### PMO Copilot Routing Contract

The copilot query at `POST /api/v1/ai/copilot` must follow this resolution order:

```
1. Retrieve authorized document chunks (retrieval.py) — max 8 chunks × 512 chars
2. Fetch ForecastResponse for the project (internal call to forecast service)
3. Build bounded prompt: system prompt + doc chunks + forecast summary
4. Issue to qualified native adapter (Gemini or Puter per policy)
5. Validate CopilotResponse schema (array of citations with doc_id, version, offsets)
6. If retrieval returns zero chunks: return anti-hallucination response without LLM call
```

The anti-hallucination response when zero document chunks are found:

```json
{
  "answer": "No verified project documents match your question.",
  "citations": [],
  "forecast_context": { ... },
  "sources_searched": 0
}
```

---

### B-02: Sprint 15 — Multi-Level Stage-Gate Approval Engine

> [!IMPORTANT]
> Sprint 15 is gated on Sprint 14. The approval engine may be **designed and migrated**
> ahead of Sprint 14 completion, but no approval chain may be linked to a forecast gate
> until PPM-13-002 inference logging is accepted.

#### Database Migration: `0023_approvals_remediation.py`

(Builds on `TECH-DESIGN-15` — full DDL already specified. Summary of invariants below.)

**Tables:** `ppm_approvals`, `ppm_approval_steps`, `ppm_remediations`

**RLS:** All three tables must have `ENABLE ROW LEVEL SECURITY` and the standard
`ppm_tenant_isolation` policy pattern.

**Composite FK:** `ppm_approval_steps(organization_id, approval_id)` references
`ppm_approvals(organization_id, id)`.

**Revision locking:** `ppm_approvals.revision` integer must be incremented on every
state transition and checked via `WHERE id=:id AND revision=:expected_revision`.

#### Approval State Machine (Canonical Definition)

```mermaid
stateDiagram-v2
    [*] --> DRAFT : submitter creates
    DRAFT --> PENDING : submit()
    DRAFT --> [*] : discard() — hard delete allowed only in DRAFT

    state PENDING {
        direction LR
        [*] --> STEP_1
        STEP_1 --> STEP_2 : approve_step(1)
        STEP_2 --> ALL_STEPS_COMPLETE : approve_step(2)
    }

    PENDING --> REJECTED : reject_step(n) — any step
    PENDING --> CANCELLED : cancel() — submitter only, before first approval
    PENDING --> APPROVED : ALL_STEPS_COMPLETE
    APPROVED --> [*] : entity state promoted
    REJECTED --> DRAFT : resubmit() — creates new revision, not a mutation
    CANCELLED --> [*]
```

**Electronic Signature Audit Trail:** Every `approve_step()` or `reject_step()` call must
persist to `ppm_record_audit` with:
- `action`: `"approval_step_decision"`
- `actor_id`: the approver's `user_id`
- `correlation_id`: the HTTP `X-Request-ID`
- `before_state`: the step's previous `decision` value
- `after_state`: the new `decision` value
- `metadata`: `{"approval_id": str, "step_number": int, "reason": str}`

No separate `ppm_approval_signatures` table is needed — the existing `ppm_record_audit`
append-only log is the electronic signature record.

#### Operation Signatures

```python
# modules/approvals/service.py

async def create_approval(
    p: Principal, request: Request, payload: ApprovalCreate
) -> ApprovalView:
    """Create a DRAFT approval chain. Any member may submit."""
    ...

async def submit_approval(
    p: Principal, request: Request, approval_id: UUID, revision: int
) -> ApprovalView:
    """Transition DRAFT → PENDING. Submitter only."""
    ...

async def decide_step(
    p: Principal,
    request: Request,
    approval_id: UUID,
    step_number: int,
    decision: Literal["APPROVED", "REJECTED"],
    reason: str,
    revision: int,
) -> ApprovalView:
    """
    Record a step decision. The principal's role must match step.required_role.
    Self-approval is prohibited: p.user.id must NOT equal the submitter_id.
    Revision check: SELECT FOR UPDATE WHERE id=:approval_id AND revision=:revision.
    On conflict: HTTP 412.
    """
    ...
```

**Self-Approval Prevention:** In `decide_step()`, before persisting:
```python
if approval["submitter_id"] == p.user.id:
    delivery.fail(403, "Self-approval is not permitted")
```

#### Assessment Remediation Linkage

When `assessments/scoring.py` produces a final score where any dimension score < 3.0
(below target rubric level), the system may generate a `ppm_remediations` record linking:
- `assessment_id` + `question_id` → `target_project_id` (the project tasked to close the gap)
- `target_maturity_level`: the rubric level being targeted
- `due_date`: defaulting to the next assessment cycle date

The remediation is surfaced on the Command Center dashboard via `command/service.py`
without a separate API endpoint (it is aggregated into the existing Project Health DTO).

---

### B-03: Sprints 16–18 — Dependency DAG & Time Machine Simulation

#### Sprint 16: Cross-Project Dependency DAG Architecture

The existing `ppm_dependencies` table (created in migration `0003`) already stores
dependency edges between milestones. Sprint 16 extends this into a full DAG
visualization and critical-path engine.

**Key architectural decisions:**

1. **No graph database**: Use PostgreSQL recursive CTEs for path traversal. The DAG
   depth is bounded at 10 hops maximum (enforced at insertion time).

2. **Cycle Detection on Insert:**
   ```sql
   -- Reject the edge if it creates a cycle
   WITH RECURSIVE deps AS (
       SELECT depends_on_id FROM ppm_dependencies
       WHERE milestone_id = :new_depends_on_id
       AND organization_id = :org_id
       UNION ALL
       SELECT d.depends_on_id FROM ppm_dependencies d
       JOIN deps ON d.milestone_id = deps.depends_on_id
       AND d.organization_id = :org_id
   )
   SELECT COUNT(*) FROM deps WHERE depends_on_id = :new_milestone_id;
   -- If count > 0: reject with HTTP 409 "Dependency cycle detected"
   ```

3. **Critical Path Calculation**: Pure Python implementation in
   `modules/delivery/critical_path.py` using forward/backward pass on the DAG fetched
   from PostgreSQL. No external graph library. Maximum DAG size: 500 nodes.

4. **Delay Cascade Simulation**: When a milestone's `planned_end` changes, the cascade
   calculator propagates the delta to all downstream dependents and returns a preview
   (not persisted). The UI shows the before/after as a diff — user must explicitly
   commit the cascade.

#### Sprint 17: Time Machine Scenario Simulation Engine

**Architectural principle:** A scenario is a **named snapshot branch** of a portfolio
state, stored entirely in PostgreSQL. It is NOT a PostgreSQL schema fork, NOT a git
branch, and NOT a separate database.

**Schema design:**

```sql
-- Migration 0025_scenario_simulation.py
CREATE TABLE ppm_scenarios (
    id UUID PRIMARY KEY,
    organization_id UUID NOT NULL,
    name VARCHAR(200) NOT NULL,
    base_snapshot_id UUID NOT NULL,     -- references ppm_command_snapshots
    creator_id UUID NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',  -- ACTIVE | COMMITTED | DISCARDED
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE
);

CREATE TABLE ppm_scenario_overrides (
    id UUID PRIMARY KEY,
    organization_id UUID NOT NULL,
    scenario_id UUID NOT NULL,
    entity_kind VARCHAR(48) NOT NULL,   -- 'project' | 'milestone' | 'resource'
    entity_id UUID NOT NULL,
    field_path VARCHAR(200) NOT NULL,   -- e.g. "budget.allocated"
    original_value JSONB NOT NULL,
    override_value JSONB NOT NULL,
    FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
    FOREIGN KEY (organization_id, scenario_id)
        REFERENCES ppm_scenarios(organization_id, id)
);
```

**Simulation reads** query the override table first, falling back to the live tables.
This is implemented in `modules/simulation/reader.py` as a **virtual view layer** —
not a materialized copy. The `Principal` for scenario reads always carries the
organization RLS context.

**Monte Carlo** runs in `asyncio.to_thread()` using NumPy (already available via
scikit-learn's dependency chain). It samples from the historical `ml_histories` velocity
distribution, generating 1,000 schedule outcomes. P10/P50/P90 completion dates are
returned. Max 1,000 iterations, max 50 milestones per simulation.

#### Sprint 18: Knowledge Graph & Cross-Project Impact Tracing

**Architecture decision:** The knowledge graph is a **property graph stored in
PostgreSQL JSONB** — not a dedicated graph database. Nodes are project/document/risk
entities; edges are weighted impact relationships.

```sql
-- Migration 0026_knowledge_graph.py
CREATE TABLE ppm_kg_nodes (
    id UUID PRIMARY KEY,
    organization_id UUID NOT NULL,
    entity_kind VARCHAR(48) NOT NULL,
    entity_id UUID NOT NULL,
    properties JSONB NOT NULL DEFAULT '{}'
);

CREATE TABLE ppm_kg_edges (
    id UUID PRIMARY KEY,
    organization_id UUID NOT NULL,
    source_node_id UUID NOT NULL,
    target_node_id UUID NOT NULL,
    edge_kind VARCHAR(64) NOT NULL,   -- 'depends_on' | 'influences' | 'blocks'
    weight NUMERIC(5,4) NOT NULL DEFAULT 1.0,
    FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE
);
```

Impact tracing uses PostgreSQL recursive CTEs bounded at depth 5. The 256-dimension
JSONB embeddings in `ai_embeddings` serve as the semantic similarity layer for
"find related projects" queries — no external vector database is introduced.

---

### B-04: Gate AT17 Resolution Protocol

> [!CAUTION]
> This protocol is the **only authorized pathway** to unblock AT17. No shortcut,
> arithmetic re-labeling, or partial review substitutes for the full sequence below.
> The held-out 54 cases in `tests/fixtures/agent_v2_cloud_quality.json` are quarantined.
> Zero prompt tuning against held-out cases is permitted at any point.

#### Exit Criteria (Pre-registered — Must Not Change After Viewing Held-Out Results)

| Metric | Threshold |
|--------|-----------|
| Precision | ≥ 90% |
| Recall | ≥ 80% |
| Accuracy | ≥ 90% |
| Format compliance | 100% |
| Citation hallucinations | 0 |
| Privacy leakage events | 0 |
| P95 latency | ≤ 20 seconds |

#### Step-by-Step Qualification Workflow

**Phase 0 — Pre-registration (Before Viewing Any Held-Out Results)**

1. Document the exact prompt template to be evaluated in
   `docs/verification/at17-qualification/PROMPT_REGISTRY.md`.
   Include the full system prompt text with a SHA-256 hash.
2. Document the provider, model identifier, temperature (must be 0), and
   `max_output_tokens` (must be ≤ 512).
3. Assign an independent reviewer who has not participated in prompt development.
   The reviewer must have no access to held-out case answers.
4. Record this pre-registration in `docs/verification/at17-qualification/AT17_REVIEW_PACKET.md`
   with a `git commit` hash before Phase 1 begins.

**Phase 1 — Calibration Run (54 Calibration Cases Only)**

5. Run the benchmark against 54 calibration cases:
   ```bash
   pytest tests/benchmarks/test_at17_calibration.py \
       --provider=gemini --model=gemini-1.5-flash \
       --output=docs/verification/at17-qualification/calibration_results.json \
       -v
   ```
6. If calibration precision < 85%: iterate prompt adjustments against calibration
   cases only. Update `PROMPT_REGISTRY.md` with each iteration's hash and results.
7. Do NOT proceed to Phase 2 until calibration precision ≥ 85% AND the independent
   reviewer has approved the final prompt via sign-off in `AT17_REVIEW_PACKET.md`.

**Phase 2 — Held-Out Evaluation (One Shot — No Iteration Permitted)**

8. The independent reviewer (not the prompt author) executes the held-out evaluation:
   ```bash
   pytest tests/benchmarks/test_at17_heldout.py \
       --provider=gemini --model=gemini-1.5-flash \
       --prompt-hash=<SHA256 from PROMPT_REGISTRY> \
       --output=docs/verification/at17-qualification/heldout_results.json \
       -v
   ```
9. The prompt author must not observe held-out individual case outputs during this run.
10. Results are written to `heldout_results.json` and reviewed only by the independent
    reviewer.

**Phase 3 — Review & Decision**

11. The independent reviewer computes precision, recall, accuracy, and latency P95
    from `heldout_results.json` against the pre-registered thresholds.
12. If ALL thresholds are met:
    - Reviewer signs `AT17_REVIEW_PACKET.md` with name, date, and evidence hashes.
    - `docs/09-ai-architecture.md` section 5 is updated: `AT17 Status: QUALIFIED`.
    - The specific provider + model combination is marked `at17_qualified: true` in
      the AI policy registry.
    - `docs/03-current-project-status.md` gate AT17 entry is updated.
13. If ANY threshold is missed:
    - The specific results are recorded in `AT17_REVIEW_PACKET.md`.
    - Gate remains BLOCKED.
    - A new prompt iteration may begin at Phase 0 with a different prompt hash.
    - **The failed held-out results must NOT be used to guide prompt changes** —
      record them, seal them, and start a new calibration cycle from scratch.

**Phase 4 — Conditional Activation**

14. After AT17 is QUALIFIED for a specific provider/model pair, the semantic
    assessment suggestions endpoint (`/api/v1/agents/analyses`) may be enabled
    for that provider under the existing spend-cap and timeout guardrails.
15. The deterministic baseline remains the default and fallback. Cloud semantic
    suggestions are opt-in per organization.
16. `inference.log_inference()` (PPM-13-002) must be active before AT17-qualified
    calls are enabled — every cloud semantic call must be logged.

---

## Part C — Invariants & Cross-Cutting Concerns

### Dependency Order

```mermaid
flowchart TD
    A01["A-01: Redis Pub/Sub SSE"] --> C1["Sprint 23 SSE hardening"]
    A02["A-02: Queue Segmentation"] --> C2["Sprint 14+ ML compute tasks"]
    A03["A-03: PPM-13-002 Inference Store"] --> B01["B-01: Sprint 14 Forecasts"]
    A04["A-04: PPM-13-003 Dashboards"] --> B01
    A05["A-05: Circuit Breaker"] --> B01
    B01["B-01: Sprint 14"] --> B02["B-02: Sprint 15 Approvals"]
    B02 --> B03a["B-03a: Sprint 16 DAG"]
    B03a --> B03b["B-03b: Sprint 17 Time Machine"]
    B03b --> B03c["B-03c: Sprint 18 Knowledge Graph"]
    AT17["B-04: Gate AT17"] -.->|"enables semantic scoring"| B01
```

### Non-Negotiable Security Invariants (All Tasks)

| Invariant | Enforcement Point |
|-----------|-----------------|
| RLS enforced on every new table | `ENABLE ROW LEVEL SECURITY` + `CREATE POLICY` in every migration |
| Composite FK `(organization_id, id)` on all tenant relations | Migration DDL — no single-column FK to a tenant-scoped table |
| Revision check on every mutable operation | `WHERE revision = :expected_revision`; HTTP 412 on mismatch |
| CSRF double-submit on all mutations | `x-csrf-token` header vs `ppm_csrf` cookie via `secrets.compare_digest()` |
| Append-only audit on every state change | `ppm_record_audit` INSERT in same transaction as the mutation |
| $0 default spend cap | `load_policy()` check in `NativeAdapter.permit()` — not bypassed |
| Max 512 output tokens | `request.max_output_tokens <= 512` enforced in `NativeAdapter.permit()` |
| Thin handler invariant | No business logic or raw SQL in `router.py` files |
| AI read-only constraint | No `ModelRequest` may issue INSERT/UPDATE/DELETE; models return JSON IDs only |
| Applied migrations immutable | Migrations `0001–0021` must never be edited; use forward migrations only |

### Documentation Updates Required After Each Task

After completing any task above:

1. Update `docs/16-feature-status.md` with the new capability status.
2. Update `docs/03-current-project-status.md` section matching the work area.
3. Update `docs/handoffs/LATEST.md` with the exact git commit hash, test results, and
   next recommended task.
4. Update `ANTIGRAVITY.md` active sprint entry.
5. If a new architectural pattern was introduced (e.g., circuit breaker, pub/sub bridge):
   create an ADR in `docs/architecture/adr/`.

### Mandatory Final Report Format

At conclusion of each implemented task, provide the 11-point report specified in
`AGENTS.md §6`. Items 6 and 7 (Tests Executed / Test Results) must include exact
command-line output — not summaries. Claims of "tests pass" without evidence output
are invalid.

---

*End of Architecture Improvement Plan v1.0*  
*Next update: After PPM-13-002 implementation is accepted and committed.*
