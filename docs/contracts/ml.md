# Local history and baseline contract — v1

Current implementation: [ml feature](../../services/api/ppm_api/modules/ml/README.md).
The [step 24 grouping](../04-testing/BACKEND_STRUCTURE_STEP_24.md) changes
file/import ownership while preserving the contract and permission/workflow rules below.

Owning modules: `connectors.py`, existing `jobs.py`/`ingestion.py`/`delivery.py`,
`ml_schemas.py`, `ml_pipeline.py`, `ml.py`, `ml_tables.py`. Schema 0017 adds five
scoped tables and two durable-job columns plus canonical source keys. See the
[generated database dictionary](../01-architecture/DATABASE-DICTIONARY.md).
Forward data migration 0018 assigns an integration-specific namespace only to legacy
CSV configurations without one. Explicit namespaces (including `manual`) stay unchanged;
affected derived source keys are rebuilt in place on sync, preserving local targets.
Queued legacy job snapshots use the same fallback without rewriting their history.
New CSV connections created through the API also receive an integration-specific
namespace when omitted; explicit `manual` or custom namespaces remain shared as supplied.
When keyed and legacy unkeyed sources coexist, the canonical keyed match takes priority;
unkeyed duplicate targets are retained for review rather than silently rewritten.

## Connector authority

`GET/PUT /api/v1/integrations/{id}/authority` uses Admin + Origin/CSRF + active
organization + `If-Match` (0 for initial enrollment). Every approval/rotation increments
revision and generation. Secrets are environment references with tenant/provider
prefixes; no raw credential is accepted. Live reference configuration remains local
operator work; rotation updates the reference and fences pending old generations.
A principal authorizes only imported work/sprints in its exact project. RLS adds
scoped connector policies, never Admin sessions or new memberships. Original actor
and session IDs are attribution, not effective authority. Unenrolled connections
retain the older live-session contract. Revoked enrollment cannot fall back to it.

Optional live polling uses the existing beat/dispatcher every ten seconds; configured
interval is 1–10080 minutes (0 off), no overlap with pending jobs, at most 20 due
connections per dispatch. Existing page/rate/retry/lease/cursor limits apply. Revocation,
rotation, connection disable and project archival are rechecked at every source effect.
Scheduling errors roll back only that connector and attempt a five-minute backoff in a
separate scoped transaction; later connectors and due job dispatch continue. Revoked or
disabled connectors cannot regain authority through this recovery path.

Canonical identity hashes provider/mode/normalized resource/Jira project/board/entity/
CSV namespace/external ID within tenant+project. Remote providers ignore the manual namespace. Unique database constraint plus the
existing organization lock prevents two connections creating the same new logical
record. Legacy null keys are matched across compatible connections on first sync;
ambiguous legacy duplicates stop rather than delete or overwrite records.

`GET .../{id}/conflicts` returns current local values and newest pending source
candidate. `POST .../{id}/conflicts/{conflict}/resolve` requires Admin, conflict
`If-Match`, exact source fingerprint and reviewed current local revision. New source
versions supersede pending candidates, invalidating old reviews. Keeping local edits
acknowledges that source version without writing domain fields; its local override remains protected on subsequent upstream changes. Accepting uses the
existing delivery validator/audit/lifecycle. Same-timestamp content collisions are
reviewable, never silent overwrites. Conflict errors retain the existing
`LOCAL_REVISION_CONFLICT` job code. Partial sync does not advance the cursor.

## History and datasets

The project **ML Forecasts** route at `/projects/{id}/forecasts` uses
`GET /api/v1/command/projects/{id}/briefing`. Unlike the historical delay
experiment below, this inference uses the current authorized delivery
snapshot and the versioned milestone-miss artifact. The project, guide and
chat share the briefing service and its typed available, insufficient-data and
unavailable results. [Training and evaluation](../capstone-delay.md).

`GET /api/v1/ml/template?project_id=...&target=...` returns a seeded fixture and
example dataset specification. `GET/POST /histories`, `POST /histories/{id}/withdraw`,
`GET/POST /datasets`, `GET /datasets/{id}`, `GET/POST /runs`, `GET /runs/{id}` and
`GET /runs/{id}/artifacts` are relative to `/api/v1/ml`. All research routes require
Admin, project validity and tenant RLS. Writes require Origin/CSRF + active organization;
creates require an idempotency key (1–100 characters). Replays with different input
fail 409. Request bodies are capped before JSON parsing at 650 KB, imports at 500 rows.
Lists return the newest 100; retain identifiers for older versions/artifacts.

History versions are immutable, with permanent withdrawal as their sole update.
Datasets are append-only and hash their manifest/rows. Project composite FKs prevent
cross-project lineage. Only aggregate numeric feature columns are accepted: velocity
(team points/period), bugs/count, scope change/work-count delta, spend ratio,
dependencies/count and allocation/percent. Unknowns stay null. Raw text is rejected,
so consent withdrawal cannot leave text in training. Dataset/run/artifact delivery
rechecks withdrawal and current authority. Downloads already copied out cannot be
recalled; retention/erasure beyond local use is a deployment follow-up.

Features and baseline facts must be known by observation; all timestamps need UTC
offsets and finite values. Outcome must follow observation, label availability cannot
precede outcome, and outcome must fall inside the declared horizon. Labels must be
available at train/validation/cutoff boundaries. Rows crossing a horizon boundary are
excluded; an entity occurring in multiple splits is purged entirely. No temporal or
entity overlap is allowed. Observations at or after the exclusive cutoff are
outside the cohort and cannot change its split membership or exclusions.
The manifest records exclusions and evidence references. Complete-case selection
inside a horizon can bias results when delayed/censored outcomes are excluded.
This is not survival analysis; missing outcomes never become negative labels.
Historical timing is importer-attested and cannot detect falsely backdated facts.

| Target | Outcome definition | Metric |
| --- | --- | --- |
| delay | Positive days actual finish exceeds plan known at observation; project/milestone/sprint history | MAE, days |
| overrun | Positive percent actual spend exceeds approved budget known at observation | MAE, percentage points |
| failure | Observed cancellation, abandonment or missed commitment versus accepted delivery | PR-AUC (average precision), recall at .5, Brier, calibration bins |
| risk | Independent outcome adjudication of adverse category 0/1; never a current heuristic | Same classifier metrics; no heuristic accuracy claim |
| sentiment | Consented team survey mean <=2 on a 1–5 scale; minimum five respondents | Same classifier metrics; no individual diagnosis |

Real histories require an explicit organization authorization and observed-outcome
(or unlabeled) declaration. Imports are attestations, not independent verification.
Synthetic and observed labels cannot mix. AI/heuristic evidence references are rejected.
No external real dataset is accepted by v1 without separate license/target review.
The internal seeded fixture is CC0-1.0; its lineage remains synthetic.

## Evaluation and eligibility

An optional `comparison: "ridge"` on regression runs evaluates the training
mean and Ridge, selects on validation MAE, and saves the earliest test forecast
as a held-out example. Dataset lists, dataset details, run lists, run details
and artifact requests all honor history withdrawal.

Minimum 12 training, 4 validation and 4 test rows; classifiers need both classes in
each. Missing/out-of-horizon/unavailable outcomes yield reasons, not invented labels.
Insufficient inputs still produce an inspectable model card without metrics.

Existing durable jobs carry `ml_run_id`, use the current Admin/session authority,
and serialize bounded CPU work with the organization lock. Interrupted transactions
roll back and are rediscovered. Maximum three pending jobs per tenant, 500 rows,
32 trees, depth 4, one CPU thread, seed 12. Preprocessing fits training medians and
missing indicators only; empty training columns use zero. Constant mean/prior,
Ridge/logistic and Random Forest are compared on validation MAE/Brier; a fixed tie-break
selects the reported held-out test result. Tests are never used for tuning.
Two hundred seeded row bootstraps give descriptive 95% intervals, not population proof.

Cards record dataset/code/library/seed/model/artifact hashes, counts/imbalance,
validation/test results, baseline comparison, missing data and limitations. JSON
artifacts contain predictions, forest trees, linear coefficients and preprocessing;
no executable pickle or forecast endpoint. Repeats compare stable result hashes;
documented numeric tolerance 1e-10, actual pinned-environment checks use exact equality.
Eligibility is `insufficient_data`, `demo_only`, `research_only`, `source_unavailable`,
`authority_revoked` or `evaluation_failed`. All promotion/serving remains BLOCKED before
Sprint 13. Synthetic metrics never establish real accuracy. Native MLflow tracking/import,
XGBoost and text model comparisons remain explicitly deferred; an MLflow-compatible
JSON record preserves local tracking provenance without a new service.

26 October 2026: [reviewed application closeout](../10-reference/SPRINT-12-LOCAL-CLOSEOUT.md)
records normal 0018, all nine corrected findings, both passing hosted CI runs and
CodeRabbit's final no-actionable-comments result. This validates local contracts and
controls; live integration/model quality and AT17 remain open/BLOCKED.


## PPM-13-001 — disabled registry contract v1

11 November 2026. Implementation authorization covers this task only. Contract
`model-eligibility-v1` lives in `modules/ml/eligibility.py`; orchestration lives in
`modules/ml/registry.py`. Existing history/baseline endpoints retain their contract.
The historical "before Sprint 13" statement above is superseded only for this
disabled registry slice. **No qualified model, promotion or serving is enabled.**

| Route relative to /api/v1/ml | Contract |
| --- | --- |
| GET /registry | Admin lists latest 100 registered candidates in active org/projects with live eligibility |
| POST /registry | Admin registers a finished run and exact source entity kind; Idempotency-Key required; returns immutable evidence, candidate state and live eligibility |
| GET /registry/{id} | Current Admin/project access and source integrity rechecked; persisted state is historical, eligibility is recomputed |
| POST /registry/{id}/transitions | evaluate/promote/rollback/retire with If-Match, Idempotency-Key, exact evidence_digest, head_revision and reason |
| GET /registry/{id}/events | Latest 100 immutable receipts, newest first; retain receipt IDs for older history |

Schema 0021 adds `ml_registry`, `ml_registry_heads`, `ml_registry_events`, no
backfill. App readiness remains compatible with 0020 and 0021, and foundation
reports the actual database revision. On unchanged 0020, registry routes return
503 `registry_schema_unavailable` after authorization. The task applies 0021 only
to disposable ppm_test. No normal/demo upgrade is authorized or performed.

Evidence binds run/dataset/history IDs, target/entity/horizon/units, source and
dataset hashes, complete model-card hash, artifact/code/library versions, feature
schemas, license/consent provenance, split policy, baseline, metrics and descriptive
calibration/uncertainty. Source records are reconstructed using the existing strict
history validator and split builder; source/dataset/card/artifact hashes are
rechecked. Current pipeline code, feature schema and installed library versions
must match. Artifact JSON is never executed or deserialized into a model.

QualificationPolicy, QualificationEvidence and ApprovalPolicy/Approval are typed
internal contracts, **not caller-attested upload or approval APIs**. There is no
trusted genuine-evidence adapter or adopted human approval policy. The current
adapter deliberately leaves them absent. `qualification_thresholds_missing`,
`genuine_outcome_evidence_missing`, `approval_policy_missing` and
`human_approval_missing` are explicit BLOCKED reasons. Synthetic data also returns
`demo_only`; real importer attestations remain `research_only`. Other reasons
include insufficient_data, source_unavailable, authority_revoked, evaluation_failed,
evidence_version_mismatch, incompatible_schema_or_artifact, sample_adequacy_failed,
leakage_or_split_failure, thresholds_not_preregistered, stale_approval and
subgroup_privacy_failed. No metric or unknown label is fabricated.

The pure state machine supports candidate → rejected/eligible by evaluation,
eligible → promoted, promoted → retired and retired → promoted only by rollback.
Retired versions cannot be reevaluated/promoted; register a new immutable version.
Eligibility/approval binds the entire evidence digest, including policies and
model/schema versions. A future trusted approval must have a current policy-listed
reviewer distinct from the requester and a time after evaluation. There is no
automatic conversion of CodeRabbit comments or arithmetic audits into approval.

All HTTP promotion/rollback attempts include `models_disabled`; there is no runtime
setting, fixture request flag or environment override. Returning ELIGIBLE from a
test evaluator alone does not bypass this guard. The only positive control tests
replace the guard inside tests after asserting current_database()=ppm_test and
synthetic lineage. They are mechanics tests, never genuine qualification evidence.

Writes serialize with the existing organization lock, recheck live session/role,
and compare registry/head revisions. Promotion atomically retires the previous
version and changes the head; rollback revalidates its destination and requires
explicit policy-listed rollback authority. A partial unique index prevents two
promoted versions for one project/target/entity/horizon/unit slot. Evidence cannot
be updated and events cannot be updated/deleted by the app role. Scoped composite
FKs, live Admin membership, active project RLS and immutable event actor/time/reason,
prior/current versions and evidence digest preserve attribution.

Successful evaluate/retire transitions and blocked promotion/rollback attempts
return HTTP 200 receipts with APPLIED/BLOCKED status; blocked actions make no state
change but commit their audit. A rejected evaluation is APPLIED with state rejected
and concrete eligibility reasons. Missing/stale revisions use 428/412, changed-key
replay 409, forbidden roles 403 and hidden/foreign records 404. Replay returns the
original receipt after current access checks; it is not a fresh serving decision.

`guard_use` is the mandatory future-consumer boundary: it rechecks live session,
membership, source withdrawal, evidence versions, current head and revision. It
always blocks serving in this slice, including stale queued/cached tokens. No job,
inference/cache/history/feedback/dashboard from PPM-13-002/003 is implemented.

Legacy delay labels are **calendar days**, not M16 working days. The registry retains
that unit; it cannot silently convert to a business calendar or a missed-milestone
probability. Overrun remains percentage points. Product target/horizon/calendar and
class-label decisions remain open. No probabilities, calibrated intervals, risk
categories or delivery-confidence values are served.

See [ADR 021](../architecture/adr/021-disabled-model-eligibility.md),
[verification](../verification/PPM-13-001.md) and
[task handoff](../03-sprints/active/sprint-13/HANDOFF.md).
