# Sprint 13 — Eligible forecast serving with uncertainty

## 11 November 2026 — PPM-13-001 authorized disabled implementation

[Current task checkpoint](../verification/PPM-13-001.md): only PPM-13-001 application changes and isolated
tests are authorized. Disabled eligibility/registry/evidence/audit controls are
verified: 97 Linux cases, 444 offline passes (one OCR skip), contracts and disposable
migration/RLS checks pass. Genuine model qualification and
promotion remain BLOCKED. PPM-13-002/003 are not started. Schema 0021 is optional and
tested only in disposable ppm_test; unchanged 0020 remains compatible. No normal/demo
database or provider setting changed. No pilot restart, commit, push or deployment.
Both stopped experiments stay separate; human_reviewed=false; AT17 remains BLOCKED.
The documentation-only authorization statements below describe the earlier closeout.


11 November 2026. **Readiness plan only; NOT STARTED.** The owner authorized
documentation and planning, not implementation, pilots, providers, databases,
settings, commits, publication or deployment. This plan adds implementation detail
to the [canonical roadmap](FUTURE_SPRINT_ROADMAP.md#sprint-13--eligible-forecasts-and-uncertainty-views)
without changing its scope or claiming acceptance. Read the
[verified Sprint 12.1 closeout](../10-reference/SPRINT-12.1-CLOSEOUT.md) first.

## Entry checkpoint and dependencies

PR #8 is merged at `81b08e8`; reviewed/tested PR head is `db566b9`. Existing
Sprint 12 foundations provide immutable histories/datasets, leakage-safe splits,
baseline comparisons, model cards and bounded durable jobs. They do not provide
a production-eligible model or forecast endpoint. Sprint 12.1 supplies an unrelated
closed-choice synthetic API experiment; both runs stopped with insufficient data.
**AT17 is BLOCKED; neither experiment is qualification evidence for forecasts.**

Required reading: [ML contract](../contracts/ml.md), [metrics](../contracts/metrics.md),
[command center](../contracts/command-center.md), [permissions](../contracts/permissions.md),
[capacity privacy](../contracts/capacity.md), [jobs](../contracts/jobs-integrations.md),
[frontend](../contracts/frontend.md), [project map](../01-architecture/PROJECT_MAP.md),
and [requirement/gap traceability](FEATURE_GAP_TRACEABILITY.md).

Execution order is **PPM-13-001 → PPM-13-002 → PPM-13-003**. First verify Sprint 12
artifact/feature interfaces and shared Sprint 07 metric definitions. Later tasks
consume accepted versioned contracts, including a truthful disabled result; they
must not assume that genuine promotion is available. Sprint 14 may later consume
that forecast eligibility contract with models disabled under its own authorization.

## Scope that can proceed with models disabled

After separate implementation authorization, build registry/state validation,
rejection reasons, audit/rollback mechanics, async job and history contracts,
scoped cache invalidation, outcome feedback storage, and accessible empty/stale/
unavailable dashboards. Deterministic fixture models can exercise inference and
rollback in disposable tests with conspicuous synthetic/experimental provenance.
No production or normal-tenant promotion may be enabled by a fixture flag.

Real promotion, calibrated probabilities/intervals, real-world performance claims,
live accuracy acceptance and production serving remain blocked until the relevant
target passes its evidence gate. No provider calls are needed for disabled work;
no pilot restart or provider/settings change is implied. A genuine offline model
evaluation still needs authorized lawful data and review; cloud access alone is
neither necessary nor sufficient for qualification. Keep AT17 separately blocked
until its own broad acceptance evidence is reviewed.

## PPM-13-001 — Model eligibility and promotion

**Dependencies:** Sprint 12 history/dataset/run lineage; Sprint 07 metric units;
organization/project authority, consent/withdrawal, durable jobs and audit.
Traceability: G-022; F-035, F-050–F-052, F-057 and F-059.

**Affected modules (planned):** extend `services/api/ppm_api/modules/ml/`
(`pipeline.py`, `service.py`, `schemas.py`, `tables.py`, `router.py`) for model cards,
evidence and registry transitions. Introduce `modules/forecast/` only for serving
responsibilities that need a separate owner; this replaces the roadmap's older
proposed flat `forecast.py` location, not its scope. Reuse identity/workspace
authorization and shared audit/job infrastructure. Frontend registry controls may
extend the current ML lab; add a forecast screen only where needed. Update the
OpenAPI-generated contracts, ML/permission/metric contracts and an eligibility ADR.
Registry/evidence/approval tables, if needed, require a new forward migration
after the then-current head (recorded now as 0020); never edit applied migrations.

**Ordered work:**

1. Specify a versioned eligibility contract with target/entity/horizon, dataset and
   source hashes, consent/license provenance, train/serve feature schema, library/
   code/artifact hashes, split policy, baseline, metrics and calibration method.
2. Predeclare target-specific thresholds, sample adequacy, uncertainty coverage,
   subgroup/privacy checks, reviewer authority and rollback policy before viewing
   held-out results. Current 12/4/4 pipeline row minima are mechanics, not a
   sufficient production sample-size policy. Keep missing evidence explicit.
3. Implement fail-closed candidate/rejected/eligible/promoted/retired transitions
   with immutable evidence binding and revision/idempotency checks. Preserve
   existing demo_only/research_only/insufficient_data/revoked/unavailable reasons.
4. Make promotion and rollback authorized, audited and atomic; rollback must
   revalidate the destination version. Recheck eligibility/authority on serving,
   queued execution and cached read after withdrawal, revocation or incompatibility.

**Acceptance:** no rejected, synthetic-only, withdrawn, incompatible or unapproved
model can serve as qualified. Insufficient history returns BLOCKED with concrete
missing requirements. Approval is tied to exact evidence/schema/model versions;
changing any invalidates it. Promotion and rollback retain actor/time/reason and
prior/current versions. Genuine promotion requires lawful observed outcomes,
out-of-time/entity-separated evaluation against a baseline, preregistered thresholds,
calibration/interval evidence where applicable and actual authorized review.
No automated arithmetic audit or CodeRabbit comment substitutes for that review.

**Required tests:** eligibility matrix including absent/failed evidence, tampered
hashes, synthetic/real mixing, leakage and split boundaries; incompatible schema/
artifact; stale approval; concurrent promotion and rollback; idempotent replay;
two tenants, role/project denial, CSRF and app-role RLS; withdrawal/revocation after
queue/cache fill; migration preservation/upgrade/drift in disposable databases.
Test promotion mechanics with explicit test fixtures while asserting that the
normal disabled configuration cannot promote them. Genuine evaluation results
must be reported separately from these deterministic tests.

## PPM-13-002 — Inference history and feedback

**Dependencies:** accepted PPM-13-001 eligibility/state/version contract; Sprint 12
feature transforms and consent; shared durable jobs/outbox and scoped facts.
Traceability: G-023 and F-053, consuming the target models from PPM-13-001.

**Affected modules (planned):** serving owner `modules/forecast/` (proposed),
existing `modules/ml/pipeline.py` preprocessing/artifacts,
`modules/integrations/jobs.py` and `ingestion.py`, and `services/worker/ppm_worker/app.py`; use `modules/delivery`, `modules/capacity`
and `modules/command` for authoritative input facts. Add typed forecast/history/
feedback DTOs and generated client types. Append-only inference/input-snapshot/
feedback records and indexes need scoped tenant/project references and a forward
migration if existing tables cannot express them; caches are derived, not history.

**Ordered work:**

1. Freeze the serving response: status/reason, scope, target/horizon/as-of time,
   baseline/calendar/currency and units, model/feature/evidence versions, freshness,
   coverage, value and uncertainty only when justified. Unknown is null with a
   reason, never zero or a heuristic converted to a probability.
2. Build bounded async batches and cached reads. Reuse training transforms; key
   caches by tenant/project, model/schema/input versions and policy, with current
   permission checks. Fence stale jobs and cache entries after model/source changes.
3. Save immutable prediction/input lineage, timing and failure/unavailable state.
   Replays must not duplicate predictions. Retry only under the existing declared
   job policy; no silent alternative provider/model or fabricated fallback success.
4. Append authorized observed outcomes and correction lineage for drift/feedback.
   Missing/censored outcomes stay unknown; consent withdrawal suppresses access.
   Feedback never silently retrains or promotes a model.

**Acceptance:** fixture predictions reproduce from pinned artifacts/features;
train/serve parity holds; missing, stale and incompatible inputs have distinct
honest states; tenant/project boundaries apply to history, jobs, cache and downloads.
Delay uses declared working-day/calendar semantics; overrun distinguishes percentage
points from currency amounts and never totals currencies without a dated FX rule.
Risk categories and failure/delay probabilities require a declared target and
evaluated threshold/calibration policy. Record latency on stated hardware, data
size, concurrency and cold/warm cache conditions against a preregistered budget.

**Required tests:** parity/null transforms; staleness thresholds/as-of leakage;
unsupported horizon/schema; reproducibility/tolerance; duplicate/concurrent jobs,
lease crash/recovery and atomic history; cache poisoning/invalidation on rollback,
source change and revoked access; bounded pagination/batches; feedback correction,
late/censored labels, withdrawn consent and no auto-promotion; two-tenant API/RLS
and direct artifact access negatives. Benchmark deterministic fixtures separately
from real-model latency/quality. Disabled eligibility must schedule no inference
and expose no invented probability or interval.

## PPM-13-003 — Forecast dashboards and private trends

**Dependencies:** accepted PPM-13-001/002 contracts and evidence availability;
shared Sprint 07 metrics plus existing capacity privacy and explicit project scope.
Traceability: F-054–F-056 and F-058; display F-035/F-050–F-053/F-057/F-059 only for
their accepted serving status.

**Affected modules (planned):** `modules/command/service.py` and `schemas.py` for
dashboard DTO composition; authoritative delivery/capacity owners; proposed
`apps/web/app/forecast/` and `apps/web/components/forecast.tsx` or existing command
views as appropriate. Reuse shared `ui.tsx`, shell, evidence access, semantic tokens
and chart/table patterns. Avoid dashboard-only scoring formulas. No new database
tables unless an approved saved-view/history behavior requires them.

**Ordered work:**

1. Deliver sprint, milestone, project, budget and portfolio views using the same
   serving DTO; label scope, units, horizon, as-of/freshness, coverage, model version
   and experimental provenance. Incomplete project access must mark partial scope.
2. Render no eligible model, loading, insufficient history, low confidence, stale,
   withdrawn, forbidden, error and partial data states. Explain required evidence
   without displaying synthetic predictions as real results.
3. Define delivery confidence in a reviewed metric contract before display; keep
   it distinct from risk score, data coverage and model uncertainty. Feature
   contributions are associations with limitations, not causal explanations.
4. Show sentiment/workload trends only with authorized aggregate inputs and
   minimum groups of five (or stricter current policy). Suppress small cohorts
   after filters; do not expose raw notes or individual rankings/diagnoses.

**Acceptance:** all views, tables and evidence detail agree with serving data;
no eligible model is readable and actionable; heuristic risk remains labeled as
a rule, with no fabricated percentages. Version changes are visible in trends.
Portfolio aggregation respects missing data, currencies, scope and privacy.
Keyboard/focus, responsive layout, chart alternatives and light/dark states work.

**Required tests:** API/DTO versus chart/table reconciliation; no-model/low-confidence/
stale/error states; cross-tenant and restricted-project aggregates; suppression
below five and after filtering; mixed currencies/missing baselines; version-change
trends and evidence revocation. Browser tests at 360/768/1440 with synthetic data,
disabled/mocked models, keyboard/focus, axe, console and overflow checks; inspect
fresh screenshots. Mock UI evidence never qualifies the actual model.

## Required decisions before dependent implementation or promotion

| Decision and proposed owner | Blocks | Safe readiness position |
| --- | --- | --- |
| Product/domain owner: first targets, entity granularity, failure/risk labels, horizons, baseline calendars, currency/overrun units and delivery-confidence definition | Target contracts and real interpretation | Preserve all roadmap targets; select a first vertical slice without dropping the others; no invented confidence formula |
| Data/privacy owner: lawful histories, independently evidenced outcomes, license/consent, retention and cohort policy | Real-data import and qualification | Synthetic fixtures only in isolated tests; no normal database changes in this task |
| Evaluation owner and independent authorized reviewer: sample adequacy, temporal/entity splits, baseline improvement, calibration/coverage and subgroup thresholds | Genuine eligibility and promotion | Predeclare before held-out evaluation; existing row minima/bootstrap summaries do not prove population performance |
| Security/product owner: promotion approver, separation of duties, rollback authority and withdrawal response | Promotion control contract | Propose separate requester/reviewer and no self-approval; record policy before enabling controls |
| Engineering/operations owner: freshness TTLs, batch/cache bounds, latency budget/hardware, drift triggers and outcome cadence | Serving acceptance and operations | Fail closed; no silent retraining, paid infrastructure or provider change |
| Repository owner: explicit Sprint 13 implementation scope | All code/schema work | Documentation-only authorization remains in force |

These are unresolved decisions, not fabricated approvals or a request to restart
experiments. They do not prevent completing this plan. Genuine evidence gaps
cannot be waived by calling an implementation slice complete.

## Verification and completion handoff for later execution

For each task, record exact code revision, fixtures/environment, commands/results,
negative cases and remaining genuine-evidence blockers in proposed
`docs/verification/PPM-13-001.md`, `PPM-13-002.md`, `PPM-13-003.md`; create those
receipts only when work/evidence exists. Update sprint report/handoff, contracts,
ADR, requirement coverage, feature mapping and user/demo guides at each accepted
slice. Keep full product acceptance blocked where real evidence is absent.

Run focused offline tests first, then `npm run check`, `npm run contracts:check`,
guarded disposable backend integration/lifecycle/drift tests when schema/SQL/jobs
change, and the isolated browser runner for the changed forecast/command journeys.
Retain Sprint 12 history/ML and Sprint 12.1 pilot regressions without live calls.
No lifecycle downgrade or restore against normal/demo databases. Use existing
locked tooling; no new model/service dependency is selected by this plan.

Documentation-only checks for this readiness task are reported in the
[closeout](../10-reference/SPRINT-12.1-CLOSEOUT.md#documentation-verification--this-task).
This plan creates no API, model registry, migration, forecast view or qualification.
