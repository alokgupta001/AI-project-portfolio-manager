# ADR 021 — Disabled model eligibility and audited registry

11 November 2026. Engineering choice implemented under PPM-13-001 authorization;
qualification/approval policy decisions below are proposals, not owner sign-off.

## Context and decision

Sprint 12 can produce inspectable research cards, but importer attestations and
synthetic metrics cannot qualify a deployed forecast. Keep the registry in the ML
owner; no forecast serving module, UI, inference job, cache or feedback store is
needed for this first task. Reuse strict history/split reconstruction, identity,
organization serialization, audit, scoped composite FKs and restricted app-role RLS.

Capture immutable evidence per registry version and require exact evidence and
registry/head revisions on every transition. Return explicit blockers; preserve
prior/current version and actor/time/reason in append-only receipts. Keep the
control disabled in code, with no fixture/config override. Positive transactions
are tested only by synthetic monkeypatches in disposable ppm_test. The pure typed
evaluator is a future trusted-adapter contract, not an evidence-verification service.
No HTTP input can claim reviewed=true, supply approval or override qualification.

Use additive 0021_model_registry, without changing 0001–0020 or normal/demo data.
Existing 0020 installations stay ready and receive explicit registry-unavailable
responses; 0021 is optional for this slice and tested only in a new isolated stack.
Runtime code/library/schema changes invalidate compatibility rather than silently
authorizing old models. Evidence/approval changes require a new immutable version.
Retirement is allowed as a safety action; rollback requires fresh qualification.

## Proposed decisions still blocking actual qualification

| Owner | Decision needed | Current safe state |
| --- | --- | --- |
| Product/domain | Target/entity/label, horizon, calendar and first vertical slice | All roadmap targets retained; no working-day or confidence formula invented |
| Data/privacy | Lawful source/consent/license, independent observed outcomes, retention | No genuine evidence adapter/import authorized; research attestations insufficient |
| Evaluation | Preregistered target thresholds, adequate sample, baseline improvement, uncertainty coverage, cohort/subgroup checks | No numeric production thresholds chosen; synthetic thresholds exist only in tests |
| Security/product | Eligible independent reviewers, separation of duties, rollback authority and withdrawal response | Propose no self-approval and explicitly listed rollback actors; no adopted policy or approval API |
| Operations | Future serving freshness, bounds, latency/drift policy | Serving hard-disabled; PPM-13-002/003 not started |

These choices cannot be resolved by invented evidence or fabricated human approval.
The stopped original and repair selection experiments retain separate denominators;
both remain insufficient_data, human_reviewed=false, and AT17 remains BLOCKED.

## Consequences and validation

No model can become qualified through the API, even when a synthetic evaluator is
patched to return eligible. Missing evidence is inspectable instead of disguised
as zero accuracy. Full target acceptance remains blocked. Future consumers must use
guard_use, recheck current authority/head/evidence and never trust cached receipts.
Migration downgrade is destructive to registry data and permitted only in disposable
tests; real recovery requires a reviewed forward repair or backup restore.

[Contract](../../contracts/ml.md#ppm-13-001--disabled-registry-contract-v1) ·
[actual verification](../../verification/PPM-13-001.md)
