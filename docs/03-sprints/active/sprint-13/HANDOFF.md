# PPM-13-001 technical handoff

## Verified checkpoint

11 November 2026. db566b9, branch codex/ai-ppm-structure-cleanup, uncommitted changes.
PPM-13-001 only is authorized; disabled implementation locally verified: 97 Linux passes, 444 offline passes
(one OCR-runtime skip), static/contracts, RLS and disposable migration checks. The prior 15-file documentation closeout,
two untracked planning/closeout files and .agents/ are preserved. No commit/push.
[Report](SPRINT_REPORT.md) · [verification](../../../verification/PPM-13-001.md).

## Read first and current implementation

AGENTS.md, ANTIGRAVITY.md, this handoff, the readiness plan's PPM-13-001 section,
[ML contract](../../../contracts/ml.md#ppm-13-001--disabled-registry-contract-v1),
[ADR 021](../../../architecture/adr/021-disabled-model-eligibility.md),
modules/ml/eligibility.py and registry.py, and tests/test_model_registry.py.
Only typed eligibility, immutable registry evidence, transition/audit/head mechanics
and the future-consumer guard exist. No inference, cache, feedback, dashboard or
approval-ingestion surface exists. Promotion/serving disabled in code, no flag.

## Preserved boundaries and migration state

App minimum schema 0020 remains supported, optional source-chain head is
0021_model_registry. 0021 is applied only in a new disposable ppm_test stack.
Unchanged 0020 remains ready; registry operations return a clear 503 until an
authorized migration. No prior migration changed. App-role RLS, live Admin/session,
CSRF, organization lock and exact project lineages apply. Existing metrics, source
prompts, provider configuration and separate stopped experiments are preserved.
Both experiments remain insufficient_data with human_reviewed=false; AT17 BLOCKED.

## Reproduction and evidence

Use npm run check, npm run contracts:check, tests/test_model_registry.py and the
relevant Sprint 12/identity/selection regressions. Guard all lifecycle/downgrade
commands by APP_ENV=test and both database names ppm_test. Exact isolated command
and observed results are in the verification receipt. No new dependencies, normal
services, live calls, normal/demo migration or browser journey was required.

## Remaining gates and next action

The disabled slice is verified; the linked receipt records exact results. Keep target/
calendar/label choices, lawful observed evidence, sample/metric/calibration/subgroup
thresholds and reviewer/rollback policy explicit and BLOCKED. See ADR 021 proposed
owners. There is no human approval to carry forward. Do not implement PPM-13-002/003,
restart pilots, call providers, change settings, commit/push or deploy in this task.


Final follow-up: 33 registry/revoked-worker cases passed after retaining legacy
revocation reasons; counts overlap the 97-case run. The source-hash receipt records
the exact final uncommitted files. All temporary test services are stopped/removed,
isolated volume retained. No unresolved implementation-test failure remains.
