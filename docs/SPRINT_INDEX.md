# Sprint Index

> **Purpose:** Quick-reference index of all sprints — completed, active, and planned.
> For full detail on any sprint, follow the linked README or HANDOFF.

---

## Sprint History

| Sprint | Key Deliverable | Branch / Commit | Schema Head | Status |
|---|---|---|---|---|
| **00** | Scope reconciliation and architecture contracts | _(initial)_ | `0001` | ✅ COMPLETED |
| **01** | Reproducible runtime foundation (Docker, DB, migrations) | — | `0003` | ✅ COMPLETED |
| **02** | Identity and tenant authorization (JWT, RLS, CSRF) | — | `0005` | ✅ COMPLETED |
| **03** | Enterprise UI shell (Next.js App Router, forest/mint design) | — | `0005` | ✅ COMPLETED |
| **04** | Delivery system of record (projects, milestones, tasks) | — | `0007` | ✅ COMPLETED |
| **05** | Resource capacity planning | — | `0008` | ✅ COMPLETED |
| **06** | Versioned maturity assessments | — | `0009` | ✅ COMPLETED |
| **07** | Deterministic command center | — | `0010` | ✅ COMPLETED |
| **08** | Durable jobs and ingestion (Celery, ClamAV, SHA-256) | — | `0011` | ✅ COMPLETED |
| **8.1** | Pilot usability and account journeys | `631c149` (hosted CI) | `0011` | ✅ COMPLETED |
| **09** | Versioned evidence, keyword retrieval and governance | — | `0011` | ✅ COMPLETED (local scope) |
| **10** | AI gateway, embeddings, orchestration and evaluation | `631c149` | `0012` | ✅ COMPLETED (local/bounded) |
| **11** | Nine typed agents, semantic suggestions, reviewed recommendations | — | `0016` | ✅ COMPLETED (local scope) |
| **11.1** | Architecture revision; v2 controls behind default-off flag | — | `0016` | ✅ COMPLETED (local scope) |
| **12** | Connector authority, historical labels, baseline models | `f93a596` | `0018` | ✅ COMPLETED (local scope) |
| **12.1** | Current API financial selection pilot | `main @ 81b08e8` (PR #8) | `0020` | ✅ MERGED TO MAIN (2026-11-11) |
| **13** | Eligibility/promotion, inference history/feedback, dashboards | `codex/ai-ppm-structure-cleanup` | `0020` / `0021`* | 🔲 PLANNED — NOT STARTED |

> \* Schema 0021 is optional and tested only in disposable `ppm_test`. Normal/demo databases remain at `0020`.

---

## Sprint 13 Detail (Planned)

**Branch:** New branch from `main` required — do NOT branch from `codex/ai-ppm-structure-cleanup`.

| Ticket | Description | Status |
|---|---|---|
| **PPM-13-001** | Disabled AI model eligibility/promotion implementation | ⚠️ Code exists but uncommitted on cleanup branch |
| **PPM-13-002** | Inference history and feedback tracking | 🔲 Not started |
| **PPM-13-003** | Dashboards for model metrics and forecast serving | 🔲 Not started |

**Blocking gate:** AT17 model qualification is ⛔ BLOCKED (requires independent human reviewer; 54 held-out cases quarantined). Sprint 13 implementation and genuine qualification are separate gates.

---

## Planned Sprints (Future)

| Sprint | Key Deliverable |
|---|---|
| **14** | Scoped copilot context and natural-language analytics |
| **15** | Approvals, due-event reminders and assessment follow-through |
| **16** | Transformation plans and decision records |
| **17** | Resource/budget scenarios that preserve the live plan |
| **18** | Derived knowledge graph and bounded impact paths |
| **19** | Compatible benchmarks and privacy safeguards |
| **20** | Meeting intake, cited minutes and approved actions |
| **21** | Reports, authorized alerts and daily briefings |
| **22** | Passkeys, account lifecycle and revocation |
| **23** | Integrated release, performance, recovery and deployment |

---

## References

- Sprint documentation: `docs/03-sprints/`
- Current handoff: `docs/handoffs/LATEST.md`
- Sprint readiness plan: `docs/09-planning/SPRINT_13_READINESS_PLAN.md`
- Sprint 12.1 closeout: `docs/10-reference/SPRINT-12.1-CLOSEOUT.md`
