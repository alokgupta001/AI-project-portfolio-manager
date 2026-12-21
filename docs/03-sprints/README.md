# Sprint history and future work

## 11 November 2026 — PPM-13-001 authorized disabled implementation

[Current task checkpoint](active/sprint-13/README.md): only PPM-13-001 application changes and isolated
tests are authorized. Disabled eligibility/registry/evidence/audit controls are
verified: 97 Linux cases, 444 offline passes (one OCR skip), contracts and disposable
migration/RLS checks pass. Genuine model qualification and
promotion remain BLOCKED. PPM-13-002/003 are not started. Schema 0021 is optional and
tested only in disposable ppm_test; unchanged 0020 remains compatible. No normal/demo
database or provider setting changed. No pilot restart, commit, push or deployment.
Both stopped experiments stay separate; human_reviewed=false; AT17 remains BLOCKED.
The documentation-only authorization statements below describe the earlier closeout.


## 11 November 2026 — merged checkpoint and Sprint 13 readiness

[Verified closeout](../10-reference/SPRINT-12.1-CLOSEOUT.md): PR #8 merged into main at
`81b08e8` on 11 November (08:03 IST), from reviewed head `db566b9`.
Both final hosted CI jobs and CodeRabbit passed; all seven inline threads are
resolved. Reviews are comments, not human approval. The final hosted run records
587 backend passes and 30 browser passes with five gated browser skips.

Sprint 12.1 software is complete and merged. Both authorized experiments are
stopped separately with `insufficient_data`, zero reserved cases measured and
`human_reviewed=false`; **S12.1-A4 is unmet and AT17 remains BLOCKED**.
Recorded normal schema is 0020; no database or runtime state was rechecked here.
The [Sprint 13 readiness plan](../09-planning/SPRINT_13_READINESS_PLAN.md) orders eligibility/promotion,
inference history/feedback, then dashboards. Sprint 13 is **planned, not started**;
disabled-model implementation and genuine qualification are separate gates.
Current authorization is documentation/planning only. No pilot restart, provider
call/settings change, database change, commit, push or deployment.

Earlier entries below are historical checkpoints; their pending/open/uncommitted
statements describe their dates and are superseded by this verified closeout.

**Active continuation:** [Sprint 12.1 — Current API financial selection pilot](active/sprint-12.1/README.md).
Local software and the approved automated run are complete. The run stopped at
f02 TIMEOUT: one measured match, ten unattempted, human review false. The live
fixture gate is unmet; see the saved run record. Broad AT17 remains BLOCKED; Sprint 13 is not started.

26 October 2026. Sprint 12 closeout checkpoint: schema **0018**. [Reviewed closeout](../10-reference/SPRINT-12-LOCAL-CLOSEOUT.md) records application commit `f93a596`, both passing hosted CI runs and CodeRabbit's final review with no actionable comments. Live connectors/genuine model quality remain unverified and AT17 remains BLOCKED. Earlier dated checkpoints below retain their original scope; stop before Sprint 13. The subsequent financial selection pilot at schema 0019 is recorded in [the latest handoff](../handoffs/LATEST.md).

**Earlier checkpoint before Sprint 12 (25 October 2026; superseded):** Sprint 11/11.1 is complete for the
local guided-sample scope; Sprint 12 local foundations are ready to start, not yet
implemented. Broad AI accuracy **AT17 remains BLOCKED**. Normal schema is 0016;
Gemini/Puter/Groq guided access covers the two approved projects with shared
50/day provider ceilings. See [the closeout](../10-reference/SPRINT-11-LOCAL-CLOSEOUT.md) and
[reconciled plan](../09-planning/LOCAL_SAMPLE_PLAN_UPDATE.md) for evidence, current scope and the Sprint 12 prompt.
This supersedes older runtime/rollout/stop statements below; dated test results
and original full-product acceptance requirements remain unchanged.

Historical Sprint 11.1 checkpoint: [Sprint 11.1 implementation](active/sprint-11.1/README.md), authorized after the architecture revision. Core v2 is locally verified behind a default-off flag; final controls/regression/browser receipts are linked. Normal 0012 and prior history remain preserved. Real-model qualification and rollout are open.

[Sprint 11.1 architecture initialization](../09-planning/sprint-11.1/README.md), 17 October 2026: planning package and fresh offline baseline; no application implementation or deployment. It extends the Sprint 11 checkpoint before future implementation, without starting Sprint 12.

Current: [Sprint 11](completed/sprint-11/README.md) implements nine typed agents, semantic suggestions and independent reviewed recommendations. [Validation](../04-testing/sprint-based/sprint-11/TESTING_REPORT.md) separates local deterministic acceptance from blocked real-model quality. Sprint 12 remains planned and unstarted.

## Historical checkpoints before Sprint 11

**Closeout — 16 October 2026: Sprints 8.1 and 10 are COMPLETED for their implemented development scope.** The reviewed application checkpoint `631c149` passed [hosted CI](https://github.com/alokgupta001/AI-project-portfolio-manager/actions/runs/38885041673), including regression, migration and browser checks. The current pilot Word guide is rendered and visually verified in the linked closeout evidence. Earlier blocked/active statements below describe their recorded checkpoints. Production deployment, broad real-model/agent quality and scale remain OPEN release/successor gates. Stop before 11. [Detailed closeout](../10-reference/SPRINT-8.1-AND-10-CLOSEOUT.md).

Current documentation closure for all Sprints 00–10 (including 8.1): [coverage, corrections, recorded evidence and remaining gates](../10-reference/PREVIOUS-SPRINTS-DOCUMENTATION-CLOSURE.md).

- [Completed Sprint 00: Scope reconciliation and architecture contracts](completed/sprint-00/README.md)
- [Completed Sprint 01: Reproducible runtime foundation](completed/sprint-01/README.md)
- [Completed Sprint 02: Identity and tenant authorization](completed/sprint-02/README.md)
- [Completed Sprint 03: Enterprise UI shell](completed/sprint-03/README.md)
- [Completed Sprint 04: Delivery system of record](completed/sprint-04/README.md)
- [Completed Sprint 05: Resource capacity](completed/sprint-05/README.md)
- [Completed Sprint 06: Versioned maturity assessments](completed/sprint-06/README.md)
- [Completed Sprint 07: Deterministic command center](completed/sprint-07/README.md)
- [Completed Sprint 08: Durable jobs and ingestion](completed/sprint-08/README.md)
- [Completed Sprint 8.1: pilot usability and account journeys](completed/sprint-8.1/README.md)
- [Completed locally Sprint 09: evidence, keyword retrieval and governance](completed/sprint-09/README.md)
- [Completed Sprint 10 (gateway/evaluation scope): AI gateway, embeddings, orchestration and evaluation](completed/sprint-10/README.md)
- [LOCAL Sprint 11: Nine agents, semantic assessment and reviewed recommendations](completed/sprint-11/README.md)
- [LOCAL Sprint 12: Connector authority, historical labels and baseline models](completed/sprint-12/README.md)
- [ACTIVE Sprint 12.1: Current API financial selection experiment](active/sprint-12.1/README.md)
- [PLANNED Sprint 13: Eligible forecast serving with uncertainty](planned/sprint-13/README.md)
- [PLANNED Sprint 14: Scoped copilot context and natural-language analytics](planned/sprint-14/README.md)
- [PLANNED Sprint 15: Approvals, due-event reminders and assessment follow-through](planned/sprint-15/README.md)
- [PLANNED Sprint 16: Transformation plans and decision records](planned/sprint-16/README.md)
- [PLANNED Sprint 17: Resource/budget scenarios that preserve the live plan](planned/sprint-17/README.md)
- [PLANNED Sprint 18: Derived knowledge graph and bounded impact paths](planned/sprint-18/README.md)
- [PLANNED Sprint 19: Compatible benchmarks and privacy safeguards](planned/sprint-19/README.md)
- [PLANNED Sprint 20: Meeting intake, cited minutes and approved actions](planned/sprint-20/README.md)
- [PLANNED Sprint 21: Reports, authorized alerts and daily briefings](planned/sprint-21/README.md)
- [PLANNED Sprint 22: Passkeys, account lifecycle and revocation](planned/sprint-22/README.md)
- [PLANNED Sprint 23: Integrated release, performance, recovery and deployment](planned/sprint-23/README.md)

[Documentation acceptance applies to every future sprint](../09-planning/SPRINT_DOCUMENTATION_CHECKLIST.md). Dates/numbers are execution order, not delivery promises.

## Sprint 10 shared AI runtime

[Sprint 10 runtime and evidence](completed/sprint-10/README.md). Local implementation and bounded Gemini free-tier smoke verified; general model/retrieval quality remains unverified. $0 authorization and source fallback apply; no daily renewal. Stop before 11.
