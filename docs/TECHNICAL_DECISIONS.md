# Technical Decisions

> **Purpose:** Consolidated summary of key architectural decisions.
> Detailed ADRs live in `docs/architecture/adr/` — this file is a navigable index and quick reference.
> Do NOT edit past ADRs. Record new decisions as new ADR files.

---

## Locked Versions

| Component | Version | Rationale |
|---|---|---|
| **Python** | 3.12 | Modern syntax, async support, locked in `pyproject.toml` |
| **Node** | 24 | LTS, locked in `.nvmrc` and Docker base image |
| **FastAPI** | 0.142.2 | Locked in `pyproject.toml` |
| **SQLAlchemy** | 2.0.54 (async) | Required for `asyncpg` engine and async session patterns |
| **Pydantic** | 2.15.0 | V2 required for schema discipline and performance |
| **Next.js** | 16.4.2 (App Router) | Locked in `package.json` |
| **React** | 19.3.0 | Locked |
| **TypeScript** | 5.9.3 | Strict mode |
| **Tailwind CSS** | 4.3.3 | Utility-only, no inline styles |
| **PostgreSQL** | 18 (Docker) | RLS, composite FK, app-role enforcement |
| **Alembic** | 1.20.0 | Forward-only migrations |
| **Celery** | 5.6.3 + Redis 6.4.0 | Async task queue for durable jobs |

---

## Key Architecture Decisions (Summary)

### No LangChain
**Decision:** Use custom `httpx`-based provider adapters instead of LangChain.
**Rationale:** Bounded graph planners, $0 cost ceiling, deterministic audit trail, no hidden LLM calls.
**ADR:** [005-ai-and-model-governance.md](architecture/adr/005-ai-and-model-governance.md)

### Async SQLAlchemy with asyncpg Engine
**Decision:** `create_async_engine("postgresql+asyncpg://...")` throughout.
**Rationale:** Consistent async I/O with FastAPI; avoids event-loop blocking.
**ADR:** [001-runtime-and-boundaries.md](architecture/adr/001-runtime-and-boundaries.md)

### Composite Tenant Foreign Keys
**Decision:** All tenant-scoped entities enforce `(organization_id, id)` composite FK pairs.
**Rationale:** Prevents cross-tenant data leakage at the database level.
**ADR:** [002-identity-and-tenancy.md](architecture/adr/002-identity-and-tenancy.md)

### Row-Level Security (RLS) via App Role
**Decision:** RLS enforced through a dedicated PostgreSQL app role, not superuser. Every tenant query sets `ppm.organization_id` in its transaction.
**Rationale:** Defense-in-depth; app-level and DB-level enforcement are independent.
**ADR:** [002-identity-and-tenancy.md](architecture/adr/002-identity-and-tenancy.md)

### Double-Submit CSRF
**Decision:** All mutations (`POST`, `PUT`, `PATCH`, `DELETE`) require matching `ppm_csrf` cookie and `X-CSRF-Token` header, plus origin validation.
**Rationale:** Stateless CSRF protection compatible with JWT auth.
**ADR:** [002-identity-and-tenancy.md](architecture/adr/002-identity-and-tenancy.md)

### Optimistic Concurrency with `revision`
**Decision:** Entity updates compare integer `revision`; return HTTP 412/428 on stale writes.
**Rationale:** Prevents lost-update races without pessimistic locking.
**ADR:** [003-authority-and-projections.md](architecture/adr/003-authority-and-projections.md)

### Append-Only Audit Logging
**Decision:** All entity mutations append a row to `ppm_record_audit`. Audit rows are never deleted or updated.
**Rationale:** Immutable history for compliance and evidence grounding.
**ADR:** [003-authority-and-projections.md](architecture/adr/003-authority-and-projections.md)

### Forward-Only Migrations
**Decision:** Applied migrations (`0001`–`0020`) are immutable. Schema changes require a new numbered forward migration.
**Rationale:** Prevents irreversible damage to production and demo databases.
**ADR:** [001-runtime-and-boundaries.md](architecture/adr/001-runtime-and-boundaries.md)

### $0 AI Cost Ceiling
**Decision:** Only Gemini Free-Tier (and fallback Puter/Groq/Ollama) are permitted. No paid provider calls, ever.
**Rationale:** Project budget constraint and audit-safety.
**ADR:** [005-ai-and-model-governance.md](architecture/adr/005-ai-and-model-governance.md), [016-budgeted-ai-runtime.md](architecture/adr/016-budgeted-ai-runtime.md)

### Evidence-Grounded AI
**Decision:** AI specialist findings must cite exact document character offsets. Models are read-only advisors; they never execute ungrounded database writes or fabricate delivery metrics.
**Rationale:** Audit integrity and trust.
**ADR:** [017-specialists-and-human-review.md](architecture/adr/017-specialists-and-human-review.md)

### Thin HTTP Route Handlers
**Decision:** FastAPI route handlers are pure thin adapters — no SQL or business logic. Delegate immediately to operations functions in the module.
**Rationale:** Testability, consistency, separation of concerns.
**ADR:** [001-runtime-and-boundaries.md](architecture/adr/001-runtime-and-boundaries.md)

### Disabled Model Eligibility Gate (ADR-021)
**Decision:** Model eligibility and promotion controls are implemented but disabled behind a flag. Genuine qualification requires an independent human reviewer (AT17).
**ADR:** [021-disabled-model-eligibility.md](architecture/adr/021-disabled-model-eligibility.md)

---

## Full ADR Index

| ADR | Title |
|---|---|
| [001](architecture/adr/001-runtime-and-boundaries.md) | Runtime and boundaries |
| [002](architecture/adr/002-identity-and-tenancy.md) | Identity and tenancy |
| [003](architecture/adr/003-authority-and-projections.md) | Authority and projections |
| [004](architecture/adr/004-jobs-and-events.md) | Jobs and events |
| [005](architecture/adr/005-ai-and-model-governance.md) | AI and model governance |
| [006](architecture/adr/006-deployment.md) | Deployment |
| [007](architecture/adr/007-sprint-01-runtime.md) | Sprint 01 runtime |
| [008](architecture/adr/008-identity-implementation.md) | Identity implementation |
| [009](architecture/adr/009-enterprise-shell.md) | Enterprise shell |
| [010](architecture/adr/010-delivery-system-of-record.md) | Delivery system of record |
| [011](architecture/adr/011-resource-capacity.md) | Resource capacity |
| [012](architecture/adr/012-assessment-engine.md) | Assessment engine |
| [013](architecture/adr/013-command-center.md) | Command center |
| [014](architecture/adr/014-durable-ingestion.md) | Durable ingestion |
| [015](architecture/adr/015-document-sources.md) | Document sources |
| [016](architecture/adr/016-budgeted-ai-runtime.md) | Budgeted AI runtime |
| [017](architecture/adr/017-specialists-and-human-review.md) | Specialists and human review |
| [018](architecture/adr/018-limited-guided-review.md) | Limited guided review |
| [019](architecture/adr/019-local-model-foundations.md) | Local model foundations |
| [020](architecture/adr/020-financial-selection-pilot.md) | Financial selection pilot |
| [021](architecture/adr/021-disabled-model-eligibility.md) | Disabled model eligibility |
