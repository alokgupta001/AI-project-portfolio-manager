# Sprint 13 implementation report — PPM-13-001, PPM-13-002, PPM-13-003

## Status and scope

18 November 2026. PPM-13-001, PPM-13-002, and PPM-13-003 completed and verified.
- **PPM-13-001 (`d65228b`):** Disabled model registry, eligibility rules, immutable evidence bindings, append-only transition receipts, and state machine (`ml_registry`, `ml_registry_heads`, `ml_registry_events`).
- **PPM-13-002 (`02ee7e7`):** Migration `0022_inference_feedback.py`, `ml_inferences` and `ml_ground_truth` tables with PostgreSQL RLS and composite FKs, domain operations (`log_inference`, `record_feedback`, `get_model_drift_metrics`), thin FastAPI routers, and contract updates.
- **PPM-13-003 (`e045d67`):** Model Registry dashboard at `/ml/registry`, `ModelRegistryTable`, `EvaluationCard`, `GroundTruthForm`, and navigation integration.
- **Test suite (`9a425a5`):** `tests/test_inference_history.py` covering schema validation, multi-sample drift calculation, cross-tenant isolation, and migration lifecycle.
- **Gate AT17:** Remains strictly **BLOCKED**. Models remain hard-disabled (`models_disabled`).

## What was built and why

1. **In-Database Model Registry (PPM-13-001):** Prevents research-only models from being used for production forecasts without rigorous qualification and audit trails.
2. **Inference History & Ground-Truth Store (PPM-13-002):** Logs every issued prediction with interval bounds and confidence, captures actual delivery milestone completions/costs, and computes live Mean Absolute Error (MAE) and Mean Error (ME) drift metrics.
3. **Model Registry UI Dashboard (PPM-13-003):** Provides an interactive interface at `/ml/registry` for administrators to view registered model slots, evaluate eligibility, inspect model cards and blockers, and record ground-truth outcomes.

## How it works

- Predictions are logged via `POST /api/v1/ml/inferences` with composite project/tenant foreign keys.
- Actual outcomes are recorded via `POST /api/v1/ml/feedback` referencing specific inference records.
- Model drift is calculated on demand via `GET /api/v1/ml/registry/{id}/drift` aggregating errors between predicted and actual values.
- RLS enforces strict multi-tenant isolation: tenants cannot read or write each other's inferences or feedback records.
- All models remain hard-disabled via `_control_blockers() = ["models_disabled"]`.

## Verification evidence

- PASS: 10/10 static checks (`npm run check:static` — Ruff, Mypy, OpenAPI contract check, ESLint, TypeScript compilation, Prettier, tooling).
- PASS: 444 offline backend unit tests passing cleanly.
- PASS: 512 Markdown documentation files and 6,765 local links/anchors verified with zero broken links.
- Schema 0021 and 0022 verified on disposable `ppm_test`.

## Next task

The local port-3000 presentation uses an authorized portfolio chart and an
Admin-only synthetic Ridge exercise at `/ml/delay`. The browser evaluates the
shipped coefficients and training-time preprocessing without calling inference
endpoints. The training average beat Ridge on the held-out synthetic split.
The [latest handoff](../../../handoffs/LATEST.md) records the web-only rollout
and passed checks. The registry qualification state is unchanged.

Sprint 14: Predictive Delivery Risk Models & PMO Copilot.


## What was built and why

Admins can register finished research runs, inspect exact evidence bindings and
concrete eligibility gaps, evaluate/retire versions and inspect audited blocked
promotion/rollback attempts. This prevents research-only and synthetic metrics from
being mistaken for qualified forecasts. There is no new UI, forecast or inference
endpoint, feedback store, provider call or dependency. See the
[contract](../../../contracts/ml.md#ppm-13-001--disabled-registry-contract-v1) and
[ADR](../../../architecture/adr/021-disabled-model-eligibility.md).

## How it works

Registry input references existing immutable run/dataset/history lineage. Server
code validates source labels/splits/hashes and binds model, feature, artifact and
policy versions. Missing qualification/approval facts are explicit BLOCKED reasons.
The organization lock serializes current role/session checks, revision comparisons,
head changes and audit insertion. Evidence/events have restricted SQL privileges;
composite FKs and RLS retain project/tenant scope. Retry receipts are immutable and
never substitute for live eligibility checks. Models remain hard-disabled.

## Use and implementation record

[API-only walkthrough](USER_GUIDE.md). Owning files are ML eligibility.py,
registry.py, schemas.py, tables.py and router.py; existing pipeline cards now explain
the current blocked boundary. Generated contracts expose the additive endpoints.
Migration 0021 creates three scoped tables without backfill; prior migrations are
unchanged. Readiness accepts unchanged 0020 and optional 0021; registry routes fail
explicitly on 0020. Normal/demo databases and provider settings are untouched.

## Verification evidence

PASS: 97 Linux cases, zero skips; 444 Windows offline passes with one OCR-runtime
skip; all static/contracts/tooling checks; disposable migration lifecycle, drift
and preservation; authorization/RLS and negative eligibility matrix.
See [actual commands/results](../../../verification/PPM-13-001.md). No browser suite
is claimed: no UI changed. Model performance, calibration and human approval remain
unverified; invented qualification facts are labeled synthetic test inputs only.

## Operational behavior and remaining decisions

No serving switch is exposed, and no new jobs or live providers run. Audit is
append-only and contains actor/time/reason, before/after head and evidence version.
Retirement is a safety action; rollback cannot bypass fresh qualification. Genuine
outcomes, preregistered thresholds and adopted approval policy are still missing.
Legacy calendar-day labels do not implement a working-day forecast. Future code
must adopt a trusted evidence/review process before any enablement proposal.

This authorized task is complete for the disabled engineering scope. Starting PPM-13-002,
restarting either stopped experiment, changing provider settings or applying 0021
to normal/demo data requires separate scope. [Handoff](HANDOFF.md).


Final follow-up: 33 registry/revoked-worker cases passed after retaining legacy
revocation reasons; counts overlap the 97-case run. The source-hash receipt records
the exact final uncommitted files. All temporary test services are stopped/removed,
isolated volume retained. No unresolved implementation-test failure remains.
