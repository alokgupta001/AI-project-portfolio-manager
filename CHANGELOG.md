# Changelog

## 18 November 2026 — Sprint 13 PPM-13-001, PPM-13-002, and PPM-13-003 completed

- **PPM-13-001:** Disabled model registry, immutable evidence digests, append-only transition audit, and state machine (`d65228b`).
- **PPM-13-002:** Migration `0022_inference_feedback.py`, `ml_inferences` and `ml_ground_truth` tables with PostgreSQL RLS, domain operations (`log_inference`, `record_feedback`, `get_model_drift_metrics`), thin FastAPI router adapters, and synchronized contracts (`02ee7e7`).
- **PPM-13-003:** Model Registry dashboard at `/ml/registry`, `ModelRegistryTable`, `EvaluationCard`, `GroundTruthForm`, and navigation integration (`e045d67`).
- **Tests:** `tests/test_inference_history.py` suite covering schema validation, multi-sample drift calculation, cross-tenant RLS isolation, and migration 0022 lifecycle (`9a425a5`).
- **Verification:** 10/10 static checks pass cleanly; zero contract drift; zero broken documentation links across 512 Markdown files; 444 offline passes.
- **Safety Invariant:** All models remain hard-disabled (`models_disabled`); Gate AT17 remains BLOCKED.


[Current task checkpoint](docs/verification/PPM-13-001.md): only PPM-13-001 application changes and isolated
tests are authorized. Disabled eligibility/registry/evidence/audit controls are
verified: 97 Linux cases, 444 offline passes (one OCR skip), contracts and disposable
migration/RLS checks pass. Genuine model qualification and
promotion remain BLOCKED. PPM-13-002/003 are not started. Schema 0021 is optional and
tested only in disposable ppm_test; unchanged 0020 remains compatible. No normal/demo
database or provider setting changed. No pilot restart, commit, push or deployment.
Both stopped experiments stay separate; human_reviewed=false; AT17 remains BLOCKED.
The documentation-only authorization statements below describe the earlier closeout.


## 11 November 2026 — merged checkpoint and Sprint 13 readiness

[Verified closeout](docs/10-reference/SPRINT-12.1-CLOSEOUT.md): PR #8 merged into main at
`81b08e8` on 11 November (08:03 IST), from reviewed head `db566b9`.
Both final hosted CI jobs and CodeRabbit passed; all seven inline threads are
resolved. Reviews are comments, not human approval. The final hosted run records
587 backend passes and 30 browser passes with five gated browser skips.

Sprint 12.1 software is complete and merged. Both authorized experiments are
stopped separately with `insufficient_data`, zero reserved cases measured and
`human_reviewed=false`; **S12.1-A4 is unmet and AT17 remains BLOCKED**.
Recorded normal schema is 0020; no database or runtime state was rechecked here.
The [Sprint 13 readiness plan](docs/09-planning/SPRINT_13_READINESS_PLAN.md) orders eligibility/promotion,
inference history/feedback, then dashboards. Sprint 13 is **planned, not started**;
disabled-model implementation and genuine qualification are separate gates.
Current authorization is documentation/planning only. No pilot restart, provider
call/settings change, database change, commit, push or deployment.

Earlier entries below are historical checkpoints; their pending/open/uncommitted
statements describe their dates and are superseded by this verified closeout.

## 10 November 2026 — complete remaining service/table separation

Extract remaining HTTP operations and inline DTOs, make all feature handlers thin,
and replace domain-to-router imports with direct operation dependencies. Move
workforce, connector and mail tables to their owners and compose metadata explicitly.
Update file guides and verify all 583 backend cases with no skips, including live
scanner/OCR/worker recovery. API and table/index definitions remain identical.
See [actual checks](docs/04-testing/BACKEND_STRUCTURE_STEP_32.md).

## 10 November 2026 — backend feature organization complete

Group remaining backend features, clarify workspace/selection ownership and add
file guides. Replace chronological landing pages with current navigation, preserving
their dated history. Extend documentation checking to feature guides. See the
[project map](docs/01-architecture/PROJECT_MAP.md) and [actual checks](docs/04-testing/BACKEND_STRUCTURE_STEP_29.md).

## 10 November 2026 — backend structure cleanup, step 28

The selection files are grouped under modules/selection; callers use the new owners.
Existing statements, API/table definitions and schema **0020** are preserved.
Retarget source navigation and record actual checks in the [step 28 report](docs/04-testing/BACKEND_STRUCTURE_STEP_28.md).

## 10 November 2026 — backend structure cleanup, step 27

The workspace files are grouped under modules/workspace; callers use the new owners.
Existing statements, API/table definitions and schema **0020** are preserved.
Retarget source navigation and record actual checks in the [step 27 report](docs/04-testing/BACKEND_STRUCTURE_STEP_27.md).

## 10 November 2026 — backend structure cleanup, step 26

The agents files are grouped under modules/agents; callers use the new owners.
Existing statements, API/table definitions and schema **0020** are preserved.
Retarget source navigation and record actual checks in the [step 26 report](docs/04-testing/BACKEND_STRUCTURE_STEP_26.md).

## 10 November 2026 — backend structure cleanup, step 25

The ai files are grouped under modules/ai; callers use the new owners.
Existing statements, API/table definitions and schema **0020** are preserved.
Retarget source navigation and record actual checks in the [step 25 report](docs/04-testing/BACKEND_STRUCTURE_STEP_25.md).

## 10 November 2026 — backend structure cleanup, step 24

The ml files are grouped under modules/ml; callers use the new owners.
Existing statements, API/table definitions and schema **0020** are preserved.
Retarget source navigation and record actual checks in the [step 24 report](docs/04-testing/BACKEND_STRUCTURE_STEP_24.md).

## 10 November 2026 — backend structure cleanup, step 23

The integrations files are grouped under modules/integrations; callers use the new owners.
Existing statements, API/table definitions and schema **0020** are preserved.
Retarget source navigation and record actual checks in the [step 23 report](docs/04-testing/BACKEND_STRUCTURE_STEP_23.md).

## 10 November 2026 — backend structure cleanup, step 22

The identity files are grouped under modules/identity; callers use the new owners.
Existing statements, API/table definitions and schema **0020** are preserved.
Retarget source navigation and record actual checks in the [step 22 report](docs/04-testing/BACKEND_STRUCTURE_STEP_22.md).

## 10 November 2026 — backend structure cleanup, step 21

The delivery files are grouped under modules/delivery; callers use the new owners.
Existing statements, API/table definitions and schema **0020** are preserved.
Retarget source navigation and record actual checks in the [step 21 report](docs/04-testing/BACKEND_STRUCTURE_STEP_21.md).

## 10 November 2026 — backend structure cleanup, step 20

The command files are grouped under modules/command; callers use the new owners.
Existing statements, API/table definitions and schema **0020** are preserved.
Retarget source navigation and record actual checks in the [step 20 report](docs/04-testing/BACKEND_STRUCTURE_STEP_20.md).

## 10 November 2026 — backend structure cleanup, step 19

The capacity files are grouped under modules/capacity; callers use the new owners.
Existing statements, API/table definitions and schema **0020** are preserved.
Retarget source navigation and record actual checks in the [step 19 report](docs/04-testing/BACKEND_STRUCTURE_STEP_19.md).

## 10 November 2026 — backend structure cleanup, step 18

Seven lifecycle/retention handlers delegate to operations; the orphan-candidate helper moves with its callers. Authorization, revision, retention/hold, evidence-link and filesystem eligibility statements are preserved.
Record compatibility and actual checks in the [step 18 report](docs/04-testing/BACKEND_STRUCTURE_STEP_18.md).

## 10 November 2026 — backend structure cleanup, step 17

Four file handlers delegate to operations for upload, download tickets, private downloads and reprocessing. Existing statement bodies, storage/hash checks and transport responses are preserved.
Record compatibility and actual checks in the [step 17 report](docs/04-testing/BACKEND_STRUCTURE_STEP_17.md).

## 10 November 2026 — backend structure cleanup, step 16

Seven read handlers delegate to query operations with identical statement bodies. HTTP defaults/Query validation stay on the routes; operations receive Principal and explicit arguments. AI retrieval and agent citations use the query owner directly.
Record compatibility and actual checks in the [step 16 report](docs/04-testing/BACKEND_STRUCTURE_STEP_16.md).

## 10 November 2026 — backend structure cleanup, step 15

Response loading, processing-job/outbox enqueueing and authorized replay now have a shared service owner. All three complete definitions move unchanged, reusing the existing scoped transaction.
Record compatibility and actual checks in the [step 15 report](docs/04-testing/BACKEND_STRUCTURE_STEP_15.md).

## 10 November 2026 — backend structure cleanup, step 14

- Extract the unchanged document revision and request-identity helpers into
  `mutations.py`; point document/AI/agent-review callers at the new owner.
- Preserve canonical fingerprint inputs, UUID key validation, If-Match errors,
  caller authorization, locking and replay order. AI no longer imports document routes.
- Keep API/table definitions, tests, worker/parser/access behavior and unrelated work;
  update current navigation and affected source-index entries.
- Record actual checks in the [step 14 report](docs/04-testing/BACKEND_STRUCTURE_STEP_14.md).

## 10 November 2026 — backend structure cleanup, step 13

- Move `document_worker` and its nested authority resolver unchanged to `worker.py`;
  preserve job dispatch order, lease fencing, parser/scanner/storage and publication.
- Update dispatcher/recovery imports and existing scanner/parser test patch targets.
- Reduce the document router from 859 to 730 lines, removing worker-only imports;
  keep HTTP contracts, access checks, schema and unrelated work.
- Record actual checks in the [step 13 report](docs/04-testing/BACKEND_STRUCTURE_STEP_13.md).

## 10 November 2026 — backend structure cleanup, step 12

- Extract three unchanged document access helpers into `access.py`: scoped document
  lookup, version resolution and write eligibility, retaining deleted-source handling.
- Point router/worker callers and direct AI/agent version readers at the new owner;
  preserve endpoint bodies, contracts and tenant/project permission rules.
- Reduce the document router from 897 to 859 lines and refresh affected navigation.
- Record actual checks in the [step 12 report](docs/04-testing/BACKEND_STRUCTURE_STEP_12.md).

## 10 November 2026 — backend structure cleanup, step 11

- Group five existing document files under `modules/documents`: router, schemas,
  tables, parser and retrieval types; add a file-responsibility guide.
- Update imports/callers, worker dispatch, migration metadata registration and test
  module targets. Preserve the bounded parser subprocess's effective Python path.
- Keep public contracts, source/scanner/storage/retention rules, schema **0020** and
  unrelated work; update affected navigation and source links.
- Record actual checks in the [step 11 report](docs/04-testing/BACKEND_STRUCTURE_STEP_11.md).

## 10 November 2026 — assessment structure cleanup, step 10

- Separate six framework operations, their response helper and example loader
  into `frameworks.py`; redirect six thin HTTP delegates to the new owner.
- Reduce the assessment service from 591 to 423 lines while preserving all moved
  functions and all 15 remaining service functions. The two services are independent.
- Keep the example resource in place, reuse existing tests and preserve the API,
  transactions, permissions, migrations and unrelated work.
- Record actual checks in the [step 10 report](docs/04-testing/ASSESSMENT_STRUCTURE_STEP_10.md).

## 10 November 2026 — assessment structure cleanup, step 9

- Move grant creation/listing and private event-history reads to the service,
  preserving operation statements and original route signatures/decorators.
- Reduce the router from 282 to 219 lines; all 21 HTTP handlers now delegate to
  operations, with SQL removed from the routing module.
- Extend existing workflow assertions for grant listing/target validation, tenant
  denial, result-reader history/grant denial and chronological event responses.
- Record actual checks in the [step 9 report](docs/04-testing/ASSESSMENT_STRUCTURE_STEP_9.md).

## 10 November 2026 — assessment structure cleanup, step 8

- Extract six attachment operations into `evidence.py`; keep the HTTP signatures,
  response models and mutation decorators and reduce the router by 136 lines.
- Preserve private access, revisions, text/file limits, storage, SHA-256 checks,
  quarantine/release, events and download headers with unchanged operation bodies.
- Keep API/table definitions and unrelated work; update affected navigation and
  record actual checks in the [step 8 report](docs/04-testing/ASSESSMENT_STRUCTURE_STEP_8.md).

## 10 November 2026 — assessment structure cleanup, step 7

- Delegate six assessment lifecycle routes to services, preserving HTTP metadata,
  roles, revisions, scoring, state transitions, notifications and event statements.
- Keep the answer-save read-back inside the service; reduce the router by 205 lines.
- Preserve prior framework/helper operations, API contracts and table definitions;
  refresh only the affected source navigation and current guides.
- Record lifecycle/private-caller/cohort regression checks in the
  [step 7 report](docs/04-testing/ASSESSMENT_STRUCTURE_STEP_7.md).

## 10 November 2026 — assessment structure cleanup, step 6

- Delegate six framework routes to service operations while preserving their
  signatures, decorators and operation statements; reduce the router by 121 lines.
- Move the unchanged example-resource loader to the same-package service and
  retain immutable version publication, revision checks and scoped transactions.
- Extend the existing database workflow with successful paginated framework reads,
  empty next-page/bounds checks and immutable ordered version-history reads.
- Record actual regression checks in the
  [step 6 report](docs/04-testing/ASSESSMENT_STRUCTURE_STEP_6.md).

## 10 November 2026 — assessment structure cleanup, step 5

- Extract seven unchanged workflow/data helpers into the assessment service;
  reduce the router by a further 94 lines.
- Point the agent answer-loading caller at that service, removing its dependency
  on the assessment HTTP router.
- Preserve scoring, response fields, lifecycle events, completion checks, scoped
  transactions, API contracts and table definitions; refresh current navigation.
- Record actual regression checks in the
  [step 5 report](docs/04-testing/ASSESSMENT_STRUCTURE_STEP_5.md).

## 10 November 2026 — assessment structure cleanup, step 4

- Move the unchanged assessment mutation decorator and revision check into
  `modules/assessments/mutations.py`; reduce the router by a further 70 lines.
- Preserve write locking, live access checks before replay, idempotency/conflict
  handling, revision preconditions, sanitized errors and request audit recording.
- Keep decorated endpoint signatures, OpenAPI and database definitions unchanged;
  refresh the feature guide, source index and current handoff.
- Record actual regression checks in the
  [step 4 report](docs/04-testing/ASSESSMENT_STRUCTURE_STEP_4.md).

## 10 November 2026 — assessment structure cleanup, step 3

- Extract nine unchanged assessment authorization and tenant-lookup helpers into
  `modules/assessments/access.py`; reduce the router by a further 77 lines.
- Point document and agent permission callers at the owning access module.
- Preserve live checks before idempotent replay, named respondent/reviewer rules,
  tenant/grant/evidence boundaries, HTTP contracts and database definitions.
- Record actual regression checks and preservation evidence in the
  [step 3 report](docs/04-testing/ASSESSMENT_STRUCTURE_STEP_3.md).

## 10 November 2026 — assessment structure cleanup, step 2

- Extract unchanged deterministic scoring and framework/answer validation into
  separate assessment feature modules; reduce the HTTP router by 101 lines.
- Point agents, planner and existing tests directly at those rule modules.
- Preserve HTTP/OpenAPI definitions, scoring formulas, table metadata and applied
  migrations; refresh affected source navigation and the feature guide.
- Record actual checks and remaining limits in the
  [step 2 report](docs/04-testing/ASSESSMENT_STRUCTURE_STEP_2.md).

## 5 November 2026 — assessment structure cleanup, step 1

- Group assessment routes/workflow, schemas, tables and example frameworks under
  `services/api/ppm_api/modules/assessments`; document each file's purpose.
- Update callers, migration metadata registration, fixture/test imports and current
  source links while preserving applied migrations and unrelated local edits.
- Regenerate the single module-qualified `ReviewInput` contract reference; HTTP
  endpoints and request/response definitions retain their existing behavior.
- Record checks, Docker verification limitations and the next step in the
  [structure report](docs/04-testing/ASSESSMENT_STRUCTURE_STEP_1.md).

## 31 October 2026 — local frontend redesign

- Introduce forest/mint light/dark surfaces, local Geist, stroke icons and grouped navigation.
- Connect overview health, spend and drill-downs to the authorized command snapshot;
  preserve organization calendar dates, unknown values and separate currencies.
- Add an eight-step keyboard-accessible tutorial with skip confirmation, resume,
  completion and replay from workspace/account settings.
- Fix truncated external table pages and undefined project financial summaries;
  add loaded-row controls, nested-route highlighting and dirty delivery-form guards.
- Record actual checks and scope in [the redesign report](docs/04-testing/FRONTEND_REDESIGN.md).

## 30 October 2026 — ordinary guided cloud timeout

[Approved timeout follow-up](docs/03-sprints/active/sprint-12.1/TIMEOUT_FOLLOWUP.md): new ordinary cloud guided reviews can wait up to **60 seconds**, recorded per run. Normal schema is **0020** after a forward-only migration; all 83 table hashes matched. Existing fixture pilots retain **22 seconds**, the **20-second gate**, and their stopped results. Legacy runs retain their original limit. Shared quotas, $0 policy and access remain unchanged; **AT17 stays BLOCKED**. No new model call, PR, push, deployment or Sprint 13 work.

Validation: 580 full-suite passes plus two corrected test assertions verified in a **28-pass focused rerun** (overlapping); one skip. Migration lifecycle/drift, static/contracts and **two browser journeys** passed. See the linked report for exact evidence and limitations. Earlier dated sections below are historical.

## 28 October 2026 — Sprint 12.1 timing repair

[Current repair report](docs/03-sprints/active/sprint-12.1/REPAIR_FOLLOWUP.md) supersedes the operational checkpoint below. Failed calls retain elapsed timing; UI/downloads distinguish unavailable time from accepted-response p95. Separate repair pilot `3f0f3a7f`: **insufficient_data**, 5/12 measured, 5 exact matches, 1 unavailable, 0/6 reserved measured; accepted-case p95 7936 ms. Original ce874a14 history remains unchanged; experiments are not combined. Automated audit records **human_reviewed=false**. Broad **AT17 remains BLOCKED**.

Fresh validation: **566 backend passed, 1 skipped**, one inherited warning; disposable migration lifecycle/drift, two browser journeys, static/contracts and tooling checks passed. Normal schema remains frozen **0019**. Provider configuration, explicit grants, shared limits and $0 policy are preserved. No commit, PR, push, deployment or Sprint 13 work. The single repair experiment is complete under its gate/stop rule; do not start another without authorization.

## Earlier dated checkpoint (historical)

## 2026-10-26 — Sprint 12.1 automated fixture quality checks

- Add an owner-approved local one-pilot exact arithmetic audit with immutable
  machine provenance, human_reviewed=false, UI/API flow and queued revocation checks.
- Preserve the separate personal-review path, explicit grants, frozen corpus,
  shared provider ceilings, one/minute pacing, $0 policy and applied 0019.
- Execute the actual run: f01 matched in 21.437 seconds; f02 TIMEOUT/unknown
  stopped it. One measured, one unavailable, ten unattempted, no held-out results.
  Fixture acceptance unmet; AT17 BLOCKED; no retry/reset or Sprint 13.
- Record 562 passing backend tests/one skip, lifecycle/drift, two pilot browser
  journeys, actual downloaded report and updated Sprint 12.1 documentation.

## Earlier 2026-10-26 — Sprint 12.1 naming and operational preparation

- Name the existing current-API financial selection experiment Sprint 12.1 in
  its UI, sprint hub, plan, report, handoff, test/learning/user guides and indexes.
- Publish the twelve-case draft label-review packet with frozen corpus/strategy
  hashes and a specific demo-only access proposal.
- Record the live access mismatch: existing demo Admin roles do not satisfy the
  pilot's additional explicit-grant gate. Automatic approval review rejected
  removing that gate; the rejected patch was not applied.
- Apply the owner's explicit approval of four existing demo Admins' demo-only
  grants, preserving all other grants, roles, policies and quota history. Ashu
  prepared pilot ce874a14; independent human review and live cases remain open.
- Preserve schema 0019 and unrelated artifacts.
  AT17 remains BLOCKED; no Sprint 13 or publication.

## 2026-10-26 — Financial selection pilot

- Add a usable `/agents` UI/API for frozen synthetic financial selection fixtures,
  a second person's label review, ordered one-case jobs, saved history and reports.
- Reuse the current Gemini route and shared admission/usage controls; retain all
  provider scopes, 50/day and one/minute ceilings, $0 and four-user access.
- Add forward 0019 with one pilot table; preserve applied 0001–0018, existing rows,
  source/prompts and the 21 unrelated artifact changes.
- Keep fixture evaluation separate from semantic qualification, real outcomes and
  Sprint 13. AT17 remains BLOCKED. [Checks](docs/verification/financial-selection-pilot/README.md).

## 2026-10-26 — Sprint 12 documentation and reviewed closeout

- Reconcile maintained root/status/planning/coverage, architecture/contracts/schema,
  setup/user/presentation/demo/learning, report/tracker/handoff and evidence pages
  with normal 0018 and reviewed application commit `f93a596`.
- Record both passing hosted workflows, all nine corrected findings, the final
  CodeRabbit review with no actionable comments and the follow-up paused at closure.
- Regenerate the database guide using the current schema revision and PostgreSQL
  type rendering; add the plain-language Sprint 12 report and canonical closeout.
- Preserve source/prompts, applied migrations, raw historical evidence, Word archives
  and all 21 original artifact edits. Live/model gates and AT17 remain open/BLOCKED.
- This documentation refresh has its own checks and CI; it does not claim that a
  newly pushed documentation revision has already passed the application review.

## 2026-10-26 — Sprint 12 PR review fixes

- Correct authority loading, saved-card clearing, stale polling and the ML breadcrumb.
- Isolate connector scheduling failures and terminalize revoked ML lookup access.
- Add forward 0018 legacy CSV namespace backfill, preserving explicit namespaces,
  source targets, local edits and historical job configurations.
- Isolate new CSV connections when namespaces are omitted; prefer canonical keys
  when keyed and legacy sources coexist. Preserve explicit shared namespaces.
- [Review evidence and validation](docs/verification/sprint12/REVIEW_FIXES.md).

## 2026-10-25 — Sprint 12 local foundations

- Scoped organization connector principals with generation rotation/revocation, existing-beat schedules, canonical source identity and current local/source conflict review.
- Immutable aggregate history and as-of dataset manifests with five outcome contracts, permission/lineage checks, temporal embargo/entity purging and permanent withdrawal.
- `/ml` import-to-model-card flow, durable bounded CPU baselines, comparison tables, JSON artifacts and explicit demo/research/insufficient-data states.
- Forward 0017 migration; final checks and preservation are recorded in the [Sprint 12 report](docs/03-sprints/completed/sprint-12/SPRINT_REPORT.md).
- Real connector equality, genuine model quality, native MLflow tracking and promotion remain unavailable/deferred. AT17 remains BLOCKED; no Sprint 13, PR/push or deployment.

## 25 October 2026 — PR 6 dependency audit fix

Pin pypdf 6.21.2 and regenerate its lockfile entry to address the three advisories
reported by Foundation's dependency audit. Frozen dependency sync and the same
pip-audit check pass with no known vulnerabilities; local non-integration tests
pass (367 passed, one skipped). Hosted checks must rerun for this correction.

## 25 October 2026 — local closeout and Sprint 12 planning

Reconcile project planning with the delivered Sprint 11/11.1 local guided sample,
schema 0016, approved project access and three shared 50/day provider ceilings.
Record local-scope completion separately from blocked AT17/full-product acceptance.
Add a Sprint 12 local implementation plan and copyable starting prompt; update
documentation entry points, handoffs and ADR 018. No Sprint 12 code or new runtime
verification is claimed by this documentation update.

## 25 October 2026 — verified provider ceilings

Activate 50 requests/day per provider in the private local pilot after checking
Gemini's actual free-project quota and Puter's remaining credit/current rates.
Preserve shared quota scope/history, one-request-per-minute pacing and the $0
policy. Verify all nine routes in the running API and worker without model calls.
Puter availability remains subject to monthly credits and token usage.

## 24 October 2026 — project-scoped guided access

Add owner-managed user/project grants, limited zero-cost guided-run permissions,
worker revalidation and a guided-only UI for permitted non-Admin users. Preserve
existing business roles; grant the four requested users synthetic-demo Admin
membership. Deploy additive 0016 locally. Following explicit bounded data approval,
enable Customer Onboarding Portal for the three providers while preserving shared
caps and quota history. See [access validation](docs/limitations/USER_ACCESS.md).

## 24 October 2026 — limited guided review

Add one-role closed-choice API selection with application-owned facts/actions,
128 output tokens, existing quota/egress controls and nine persistent manual
checklists. Retain broad semantic qualification blocks. Add responsive guided UI,
contract updates, negative/DB/browser tests, a separate local synthetic demo and
the requested limitations/future-solutions folder. Normal backed-up database is
forward-upgraded to 0015. Following explicit synthetic-demo scope approval, one
live request each to Gemini/Puter/Groq succeeded; other projects stay blocked.
Full backend: 509 passed, one skipped;
two browser journeys passed. No model training or Sprint 12 execution.

## 23 October 2026 — Sprint 11.1 review closeout

Bound local benchmark attempts to logical evidence across case/corpus/output
changes, preserving legacy history by failing closed on opaque roots. Propagate
worker cancellation after attempt settlement, reject oversized context before
database binding, and keep heartbeat cleanup failures from replacing run outcomes.
Add eight regression cases and document production function contracts with refreshed
API descriptions and source indexes. Independent AI label review is being arranged;
no model quality approval, provider activation or Sprint 12 advancement.

## 23 October 2026 — GitHub CI security audit repair

Pinned Next.js 16.4.2 to resolve the newly reported image optimization and Server
Actions advisories. CI cleanup now skips Compose before environment initialization.
Local production build, frontend checks, zero-vulnerability audit and cleanup cases pass.
The subsequent Python audit identified three affected packages; updated certifi to
2026.10.19, opentelemetry-api to 1.45.1 and pypdf to 6.21.1. Exported-lock audit and
350 offline backend tests pass; hosted full-stack checks are pending.

## 22 October 2026 — nine-role batching and cloud acceptance preparation

Added explicit all-specialists analysis in four bounded calls, with primary-scope
financial/resource gates, all-member qualification checks and durable batch resume/
revocation. Measured format fit assigns Gemini delivery, native Puter assurance and
Groq synthesis. Eighteen bounded repair calls retain three failures and 42 hard-valid
role results. Fresh synthetic acceptance labels, held-out review gates and a separate
cloud scorer are ready for the user's nominated reviewer. Normal activation and
semantic acceptance remain blocked; no weight training or quota reset.

## 17 October 2026 — three cloud providers across nine roles

Stopped Ollama at the user's request. Added disabled Groq/Gemini/Puter role assignments,
native Puter Free-allowance transport, verified native catalogue identity mapping,
versioned prompt examples, strict Gemini fields and prompt-resume fencing. 36 original
reference-informed examples/export; current free integrations cannot be weight-tuned.
26 synthetic calls: each role has a supported hard-valid result; seven/nine absence
cases pass, financial/resource rejected. No independent qualification or activation.
Final 198 offline/101 DB-provider/37 prompt-fence checks pass (overlap); full backend
446 passes/three corrected fixture failures retained. Normal 0012, five objects and
24 frozen files preserved; refresh-token-only snapshot exception documented.
[Current guide](docs/03-sprints/active/sprint-11.1/CLOUD_SPECIALISTS.md).

## 17 October 2026 — authorized small local Ollama trial

Installed Qwen3 0.6B/native `ppm-small` preset, 2K context/512 output defaults and a
memory-checked launcher with thinking off/immediate unload. Four local synthetic
requests completed alongside the project: two basic controls passed, while the
initial/project one-item repair failed strict validation. No class promoted. Fixed
Windows runner-descendant memory sampling, reserved measured peak +25%, and separated
cold from warm timing. Final 53 offline tests passed. [Results](docs/03-sprints/active/sprint-11.1/OLLAMA_SMALL.md).

## 17 October 2026 — Sprint 11.1 benchmark implementation

Added the missing bounded local benchmark runner, 108 synthetic cases across all nine
task classes, six held-out cases per class, persistent attempt/unknown fencing, sampled
Windows memory/timing records and independent review/scoring with report/candidate
fingerprints. All cases prepare offline; 45 focused corpus/control/review tests pass.
Expected labels remain draft. No local generation, provider activation or model-quality
approval occurred. [Benchmark workflow](docs/03-sprints/active/sprint-11.1/BENCHMARK.md).

Integration: migration lifecycle/drift passed; 422 backend passes and six image-template
fixture errors were followed by a corrected 58-pass packaged scope. Final corpus
scope: 51 passed. Browser: 18 full-suite passes plus separate hybrid pass; final hybrid
text correction passed again. Normal database/object/frozen hashes preserved. Corrected
unavailable-role limitation text so it cannot imply cited support. Real-model acceptance
remains BLOCKED; no new live calls or normal activation.

## 17 October 2026 — cloud credentials and decoder boundaries

Verified saved Groq/Puter/DeepInfra credentials using read-only endpoints; DeepInfra reports a balance blocker and Puter still needs native free-driver integration. Added an operator-only three-call synthetic Groq probe with durable account/case limits and no activation. Live checks rejected configuration/evidence faults; runtime JSON schemas now bind valid aliases/section/mode and strict empty arrays have typed items. 110 offline checks pass; no successful live retest or qualification is claimed. Normal 0012 preserved; local testing deferred by user. [Current status](docs/03-sprints/active/sprint-11.1/CLOUD_PROVIDER_STATUS.md).

## 17 October 2026 — provider and local runtime setup

Added bounded Groq/OpenRouter/Mistral transports, private key metadata checks and fresh Windows/Ollama readiness checks. Installed Ollama 0.40.5/Qwen3 4B and verified Docker-to-loopback inventory reachability. 103 focused offline and 16 isolated DB cases passed. Keys, sufficient host RAM and real per-class model qualification remain pending. Normal 0012 and default-off v2 preserved; no inference, cloud request, spend or rollout. [Setup record](docs/03-sprints/active/sprint-11.1/PROVIDER_SETUP.md).

## 17 October 2026 — Sprint 11.1 bounded hybrid implementation

Implemented goal-aware hybrid execution for all nine role IDs, separate baseline/semantic coverage, immutable task/section checkpoints, provider-independent routing, zero-spend eligibility, global local-host/quota admission, bounded replacement/optional critique and live evidence-dependent assembly. Added source-free metric checkpoint coverage, nullable semantic confidence, role/goal controls and safe attempt diagnostics. New 0015 remains isolated-test-only; normal 0012 is preserved. [Current report](docs/03-sprints/active/sprint-11.1/README.md) records checks and blocked real-model qualification. No real inference, normal rollout, commit/push or Sprint 12.

## 17 October 2026 — Sprint 11.1 hybrid specialist revision

Updated the [blueprint](docs/09-planning/sprint-11.1/README.md) so all nine roles combine deterministic services with optional qualified AI interpretation. Added goal-aware call allocation, requested synthesis slot reservations, separate baseline/semantic coverage, synthesis provenance and qualification/tests for each role. ADR 11.1-11 supersedes the initial fixed role split. Existing output/call/deadline/spend/privacy boundaries remain; this is a documentation revision, with no application implementation or new runtime test claim.

## 17 October 2026 — Sprint 11.1 architecture planning

Added [implementation blueprint](docs/09-planning/sprint-11.1/README.md): repository discovery, alternatives/decisions, nine capability contracts, provider-independent local/hybrid routing, zero-spend controls, durable task state, validation/recovery, API/schema contracts, ordered tasks, benchmarks and traceability. The initial fixed role split was superseded by the hybrid revision above. Fresh offline baseline 148 passed, one skipped, 108 deselected; focused 85 passes overlap. Application code, dependencies, migrations, data and provider configuration remain unchanged. Model quality, hardware benchmarks and live integration remain unverified in this planning sprint.

## 16 October 2026 — Sprint 11 specialists and independent review

Implemented nine bounded read-only agents, evidence aggregation/conflicts, separate semantic maturity suggestions and independent append-only reviews at `/agents`. Shared metrics/scoring/jobs/budgets/provider controls remain. Added 0013 after verified 0012; validated only in disposable databases. Normal data, objects and configuration preserved. Fixed atomic run/job reads for polling. [Report](docs/03-sprints/completed/sprint-11/SPRINT_REPORT.md) · [actual tests](docs/04-testing/sprint-based/sprint-11/TESTING_REPORT.md). Real-model quality UNVERIFIED/BLOCKED; USD 0; no commit/deployment or Sprint 12 work.

16 October 2026: closed Sprint 8.1 and Sprint 10 development scope, reconciled successful hosted CI and reviewed fixes, published a current rendered pilot Word guide, moved both canonical/ordinary-language reports to completed, and repaired references/checkers. See [closeout](docs/10-reference/SPRINT-8.1-AND-10-CLOSEOUT.md).

## 16 October 2026 — previous-sprint documentation completion

Reconciled Sprint 00–10/8.1 current versus historical status, later Gmail/Gemini evidence, no daily confirmation expiry, current user/demo/operator/learning instructions, source inventories and all canonical sprint navigation. Added complete package/status validation and [a single closure record](docs/10-reference/PREVIOUS-SPRINTS-DOCUMENTATION-CLOSURE.md). Original test results, source/prompts, application/configuration and legacy Word snapshots remain preserved. No Sprint 11, provider calls or product behavior changes.

## 15 October 2026 — Sprint 10 controlled AI runtime

Implemented shared completion/embedding provider boundaries, disabled defaults,
versioned snapshots, tenant reservations/usage/circuits, protected evidence tools,
fenced jobs/cancellation/replay, bounded hybrid projection and Admin operations/
evaluation UI. Real calls disabled by user instruction; provider acceptance BLOCKED.
Source head 0012 follows frozen 0011. Local gates and actual normal rollout are in
[the Sprint 10 report](docs/03-sprints/completed/sprint-10/SPRINT_REPORT.md). Complete user/demo/operator/practical learning,
contracts/ADR, traceability, inventories, indexes and closure matrix are maintained.
No Sprint 11 agents, plan edits, paid calls, commit/push or external deployment.

## 2026-10-15 Sprint 09 local acceptance

- Added scanner-gated versioned document library, bounded extraction/OCR, scoped keyword/citations and signed originals, with additive migration 0011.
- Added private assessment references, policy metadata and guarded retention/hold/purge/orphan controls, including held archived-project protection and scratch recovery evidence.
- Preserved 62 quiesced table hashes/counts, five object hashes and all prior applied migrations. Backend 123 plus focused 24/final security 9; fourteen browser regressions and final source flow passed. Reports/checks/coverage/handoff updated; semantic/hybrid remain later work. Stop before Sprint 10.

## 2026-10-09 Sprint 8.1 local implementation

- Added verified signup, first organization/Admin, revisioned organization profile and invitation resend/cancel with durable account delivery adapter. Real SMTP inbox acceptance remains BLOCKED.
- Added scoped record search, server-paged selectors, full-period departmental comparison, assessment access controls, My work, persistent private receipts/preferences and nullable delivery metadata.
- Added revision-based manual-change SSE and dashboard freshness, additive migration 0008, isolated 125-record browser fixtures, negative/revocation tests and private scratch restore. Established 59 table hashes/counts preserved.
- Corrected guide and system wording; regenerated Word content has unverified layout because the bundled renderer is unavailable. Hosted CI remains UNVERIFIED; parent 8.1 acceptance OPEN. See docs/sprints/SPRINT-8.1-REPORT.md.

## 2026-10-09 Sprint 08

- Added durable scoped jobs, transactional outbox, fenced worker recovery, retry/dead letters/cancellation, and resumable authenticated SSE in additive migration 0007.
- Added integration settings, preview/import, sync history, row quality errors/provenance and command-center sync refresh; bounded CSV, Jira issue/sprint and GitHub issue/PR adapters with signed GitHub replay protection.
- Preserved 54 established table hashes/counts, checkpoint/storage, applied migrations and pre-existing work.
- Verified 63 backend tests, 8 final focused job tests, 9 browser tests, static/source gates and zero-vulnerability npm audit. Real provider credentials/sync remain unverified; Sprint 09 not started. See Sprint 08 report/checks/handoff.

## 2026-10-08 Sprint 07

- Added four command-center dashboards with shared typed metrics, saved filters, evidence drill-down and scoped JSON DTO download.
- Added risk lifecycle, recorded business benefits, configurable deterministic thresholds, explicit baseline/calendar plans and immutable sprint closure velocity in additive migration 0006.
- Preserved tenant/resource privacy, existing assessment results and normal checkpoint/data; repaired a nondeterministic assessment test without changing scoring.
- Verified 53 backend tests, seven prior browser scenarios and the final command scenario, responsive/axe checks, source hashes, zero-vulnerability npm audit and local worker/restart/storage behavior. See Sprint 07 checks for run boundaries and baseline measurements.

## 2026-10-06 Sprint 06

- Added typed maturity framework builder, immutable publishing, four editable examples, independent review, deterministic scoring, comparisons and history.
- Added scoped RLS/grants, revisions/replay protection and quarantined text evidence with reviewer release.
- Added responsive `/assessments` UI, generated contracts and migration 0005; preserved existing local data.
- Verified 49 backend tests, six existing browser checks plus final assessment case, static/security checks and runtime persistence. See Sprint 06 checks and handoff for evidence and limits.

## 2026-10-06 Sprint 05

- Added independent resource profiles, skills, dated teams/availability, immutable calendars,
  approved time off, allocations, restricted effort/coverage and allocation snapshots.
- Added migration 0004, resource/project grants, sensitive audit RLS, daily/weekly metrics,
  unknown/partial capacity handling and five-resource team support signals.
- Added `/resources` staffing matrix, profiles, heatmap/tables, editors and history using
  existing identity/shared UI. No dependency or existing user-data seed changes.
- Verified 44 backend tests and migration lifecycle; existing five browser regressions
  and final targeted staffing acceptance. See Sprint 05 checks for runtime and limits.

## 2026-10-06 Sprint 04

- Added scoped portfolios/programs/projects, goals, teams, delivery work, dependencies, plan history and decimal budget/expenditure records.
- Added migration 0003, RLS/grants, audited revisions, idempotent creates, validated transitions and immutable baseline/ledger corrections.
- Added delivery UI using shared shell/components and generated consumer DTOs; seeded a separate deterministic business demo.
- Verified 38 backend tests and migration lifecycle; browser/runtime evidence and limits are in the Sprint 04 checks. Updated coverage, contracts, ADR, report and handoff. Sprint 05 not started.

## 2026-10-05 Sprint 03

- Added enterprise workspace overview, responsive navigation, organization switcher, breadcrumbs, command palette and explicit notification availability state.
- Added light/dark semantic themes, shared UI primitives, audit table/filtering, confirmation dialogs and illustrative component gallery.
- Restyled existing identity flows; moved operator diagnostics to `/system`; retained backend/session/tenant contracts and migrations.
- Four Chromium tests passed, including identity, axe accessibility, keyboard and 360/768/1440 theme checks; static/contract/build/source checks passed.
- Added frontend contract, ADR 009, report and handoff. No PPM domain module or paid service; Sprint 04 not started.

## 2026-10-05 Sprint 02

- Added organization identity, Admin/Project Manager/Viewer membership, controlled Admin activation, invitations and password recovery through a private local mailbox.
- Added bcrypt passwords, secure cookie JWT sessions, atomic refresh rotation/replay revocation, CSRF/origin checks, rate limits and immediate session revocation.
- Added migration 0002_identity with tenant RLS, composite membership references, revision checks, final-admin concurrency protection and scoped identity audit. Preserved 0001_foundation.
- Added responsive login/account/recovery/invitation screens and a same-origin typed API transport with stale-organization write preconditions.
- Verified 28 backend tests, three browser tests, static/contract checks, production builds, real worker and restart persistence. Added Sprint 02 report, evidence, operation guide and handoff.
- No external email, paid cloud, later domain modules or hosted CI run. Sprint 03 not started.

## 2026-10-05 Sprint 01

- Implemented locked Next.js/FastAPI/Linux Celery foundation with PostgreSQL, Redis and local object storage; added responsive real-service status UI.
- Added migration 0001_foundation, restricted database roles, environment validation, sanitized errors/logging and UUID request correlation.
- Added deterministic OpenAPI/TypeScript client generation, digest-pinned Compose images, isolated test/demo configuration and CI workflow.
- Verified 16 backend tests, two browser tests, real worker execution, static/contract checks and database/object persistence across service restart.
- Added setup guide, runtime ADR, dependency/license inventories, actual check evidence, Sprint 01 report and technical handoff; preserved all source hashes.
- Hosted CI and a separately running demo stack remain unverified. Identity and later modules are not started.

## 2026-10-05 Sprint 00

- Created the enterprise-ppm workspace and local Git repository without a remote or commit.
- Preserved both user specifications and five prompt-pack files, with SHA256 manifest.
- Added source traceability, personas, roadmap, dependency clarifications and proposed decisions.
- Added module architecture, ER diagrams, six ADRs, permissions, API/event/AI contracts and metric definitions.
- Added quality plan, repeatable documentation verification, Sprint 00 report and technical handoff.
- Application implementation has not started; Sprint 01 is the next work package.

## 15 October 2026 — Sprint 09 documentation completion follow-up

Reconciled current status/catalogue, learning/user/demo/operator guides, setup,
architecture/contracts, API/schema/symbol inventories, indexes, tracker and feature
mapping. Added source learning, scanner/recovery operations, current demo and bugs/fixes;
replaced the stale Sprint 09 planned entry with a compatibility link. Reproducible local
inventory/link checks and [documentation closure](docs/04-testing/sprint-based/sprint-09/DOCUMENTATION_CHECKS.md)
record exact scope. No application/data/migration/secret mutation in this follow-up;
hosted CI/archived Word QA and production gates remain open. Stop before Sprint 10.
