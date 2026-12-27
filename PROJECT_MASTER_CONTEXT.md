# AI-PPM Project Master Context

> **Purpose:** Compact context file for Antigravity to load at the start of sprint sessions.
> Read this first, then `ANTIGRAVITY.md`, then `docs/handoffs/LATEST.md`.

---

## Project Identity

**AI-Powered Enterprise Project Portfolio Management Platform**
- Repository: `c:\Users\alokg\OneDrive\Documents\Codex\enterprise-ppm`
- GitHub: [alokgupta001/AI-project-portfolio-manager](https://github.com/alokgupta001/AI-project-portfolio-manager)

---

## Current State (as of 2026-11-12)

| Item | Value |
|---|---|
| **Active branch** | `codex/ai-ppm-structure-cleanup` |
| **Latest stable** | `main @ 81b08e8` (Sprint 12.1 merged 2026-11-11) |
| **Sprint 13** | PLANNED — not started |
| **AT17 qualification** | ⛔ BLOCKED (requires independent human reviewer) |
| **Schema head** | `0020` (normal/demo), `0021` (ppm_test only — optional) |
| **Last CI** | 587 backend passes, 30 browser passes (5 gated skips) |
| **Uncommitted changes** | 39 modified docs + ML module files — do NOT touch |
| **Untracked** | `.agents/`, `docs/sprint-13/`, new docs files |

---

## Technology Stack (Locked)

| Layer | Technology |
|---|---|
| **Backend** | Python 3.12, FastAPI 0.142.2, SQLAlchemy 2.0.54 (async/asyncpg), Alembic 1.20.0, Pydantic 2.15.0 |
| **Task queue** | Celery 5.6.3 + Redis 6.4.0 |
| **Auth** | Bcrypt 5.0.0, PyJWT 2.15.0 |
| **Documents** | PyPDF 6.21.4 |
| **ML** | Scikit-Learn 1.9.1 (pure Python, no LangChain) |
| **Frontend** | Next.js 16.4.2 (App Router), React 19.3.0, TypeScript 5.9.3, Tailwind CSS 4.3.3 |
| **Contracts** | `@ppm/contracts` (committed `packages/contracts/openapi.json`) |
| **Infrastructure** | Docker Compose: PostgreSQL 18, Redis 8, ClamAV 1.4 |
| **AI providers** | Gemini Free-Tier, Puter, Groq, Ollama (custom `httpx` adapters) |

> **NO LangChain.** Custom bounded graph planners and native provider adapters only.

---

## Module Map (12 modules under `services/api/ppm_api/modules/`)

| Module | Responsibility |
|---|---|
| `identity` | Users, orgs, roles, JWT auth, CSRF, RLS |
| `delivery` | Projects, milestones, tasks — system of record |
| `capacity` | Resource planning and utilisation |
| `assessments` | Versioned maturity assessment engine |
| `command` | Deterministic command center and dashboard |
| `documents` | Durable ingestion, SHA-256, ClamAV, PDF/Word |
| `integrations` | External connector authority and labelling |
| `ai` | AI gateway, embeddings, orchestration |
| `agents` | Specialist typed agents (9 types), v2 controls |
| `selection` | Financial selection pilot (AT20 scope) |
| `ml` | Local baseline models, eligibility, pipeline |
| `workspace` | Shared workspace utilities and configuration |

---

## Reading Order for Each Sprint Session

1. `ANTIGRAVITY.md` — workspace state and active authorization
2. `docs/handoffs/LATEST.md` — chronological handoff chain (ground truth)
3. Active sprint handoff: `docs/03-sprints/active/sprint-13/HANDOFF.md`
4. Relevant domain contracts: `docs/contracts/` (e.g. `ml.md`, `ai.md`, `delivery.md`)
5. `AGENTS.md` — mandatory rules and final reporting format

---

## Key Validation Commands (run from repo root)

```bash
# Contracts (after any Pydantic schema change)
npm run contracts:generate
npm run contracts:check

# TypeScript and lint
npm run typecheck
npm run lint
npm run format:check

# Python static checks
.venv/Scripts/ruff.exe check services scripts tests
.venv/Scripts/ruff.exe format --check services scripts tests
.venv/Scripts/mypy.exe services/api/ppm_api services/worker/ppm_worker
.venv/Scripts/python.exe scripts/check_sources.py

# Full offline check
npm run check:static
npm run check

# Backend integration tests (disposable ppm_test only)
docker compose --profile test build test
docker compose --profile test run --rm test

# Browser tests
node scripts/check-identity-browser.mjs

# Documentation link check
.venv/Scripts/python.exe scripts/check_documentation.py
```

---

## Critical Constraints

| Constraint | Detail |
|---|---|
| **Immutable migrations** | Never edit `0001`–`0020`. New schema = new forward migration (`0021+`) |
| **No DB downgrade** | Never downgrade `ppm_local` or `ppm_demo`. Only `ppm_test` is disposable |
| **AT17 blocked** | No model qualification attempts. 54 held-out cases quarantined |
| **$0 AI ceiling** | Gemini free-tier only. Zero paid provider calls |
| **Sprint 13 not authorized** | Do not start Sprint 13 implementation automatically |
| **Thin routers** | No SQL or business logic in HTTP route handlers |
| **Evidence-grounded AI** | AI is read-only advisor; must cite exact document character offsets |
| **CSRF** | Double-submit: `ppm_csrf` cookie vs `X-CSRF-Token` header on all mutations |
| **Tenant RLS** | Every tenant query must set `ppm.organization_id` in transaction scope |
