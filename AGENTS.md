# AI-PPM Development Rulebook & Agent Guidelines

**Document ID:** `ROOT-AGENTS-RULEBOOK`  
**Classification:** Permanent AI Coding Agent Operating Instructions  
**Repository Root:** `enterprise-ppm` (Must be opened from this folder, not parent)  
**Last Verified Baseline:** 2026-11-11  

---

## 1. Project Understanding & Repository Structure

The **AI-Powered Enterprise PPM Intelligence & Transformation Platform** is an enterprise-grade system for project portfolio management, resource capacity planning, maturity assessments, and evidence-grounded PMO intelligence.

### Actual Technology Stack (Locked & Verified)
- **Backend:** Python 3.12, FastAPI 0.142.2, SQLAlchemy 2.0.54 (Async engine with `asyncpg`), Alembic 1.20.0, Pydantic 2.15.0, Celery 5.6.3 with Redis 6.4.0, Bcrypt 5.0.0, PyJWT 2.15.0, PyPDF 6.21.4, Scikit-Learn 1.9.1.
- **Frontend:** Next.js 16.4.2 (App Router), React 19.3.0, TypeScript 5.9.3, Tailwind CSS 4.3.3, `@ppm/contracts`.
- **Infrastructure:** Docker Compose (PostgreSQL 18, Redis 8, ClamAV 1.4 daemon), local object storage with SHA-256 integrity verification.
- **AI & ML:** Pure Python, `httpx`, custom bounded graph planners, deterministic baseline engines, native provider adapters (Gemini Free-Tier, Puter, Groq, Ollama). **LangChain is NOT used.**

### Core Repository Map
- `services/api/ppm_api/`: FastAPI application factory (`main.py`), 12 feature modules under `modules/` (`identity`, `delivery`, `capacity`, `assessments`, `command`, `documents`, `integrations`, `ai`, `agents`, `selection`, `ml`, `workspace`), and `shared/`.
- `services/worker/ppm_worker/`: Celery asynchronous worker and beat dispatcher (`app.py`).
- `apps/web/`: Next.js App Router (`app/`), reusable components (`components/ui.tsx`, `shell.tsx`, `pilot.tsx`), and global styles.
- `packages/contracts/`: Committed OpenAPI specification (`openapi.json`) and TypeScript contracts (`src/schema.d.ts`).
- `docs/`: Comprehensive technical documentation, ADRs, contracts, sprint history, and planning.

### Primary Documentation Entry Points
1. [AI-PPM MASTER LEARNING GUIDE.md](AI-PPM%20MASTER%20LEARNING%20GUIDE.md) — Master conceptual and practical system guide.
2. [docs/00-project-overview.md](docs/00-project-overview.md) — Executive project overview.
3. [docs/03-current-project-status.md](docs/03-current-project-status.md) — Ground-truth operational snapshot.
4. [docs/handoffs/LATEST.md](docs/handoffs/LATEST.md) — Authoritative chronological sprint handoff chain.
5. [docs/sprints/README.md](docs/sprints/README.md) — Sprint planning and historical indexes.

---

## 2. Before Making Any Changes (Mandatory Checklist)

Before creating or editing any code or configuration:
1. **Check Git Status:** Run `git -c safe.directory=<root> status -s`. Identify and preserve unrelated uncommitted work. If Windows reports an ownership mismatch, use command-scoped `safe.directory`. Never add a global wildcard trust exception.
2. **Read Active Sprint Context:** Read `ANTIGRAVITY.md` and the top entry of `docs/handoffs/LATEST.md`.
3. **Inspect Relevant Contracts:** Review applicable domain contracts in `docs/contracts/` (e.g. `permissions.md`, `delivery.md`, `assessment.md`, `ai.md`, `ml.md`).
4. **Inspect Source Code First:** Use narrow search (`rg`) to locate existing symbols, schemas, and operations before adding new code.
5. **Verify Database Dependencies:** Check current migration head in `services/api/ppm_api/schemas.py`. Never assume an unapplied migration is active on normal databases.

---

## 3. Core Development Rules (Non-Negotiable)

1. **Preserve Existing Working Functionality:** Small, focused changes only. Do not perform speculative large-scale refactorings.
2. **Never Degrade Normal/Demo Databases:** Applied migrations on normal (`ppm_local`) or demo databases must never be reversed. Only the disposable `ppm_test` database may undergo lifecycle downgrade testing.
3. **Never Edit Past Migrations:** Applied migrations (`0001` through `0020`) are immutable. Schema changes require a new forward migration (`0021`, `0022`, etc.).
4. **Enforce Tenant Isolation (RLS):** Every query accessing tenant data must execute within a transaction that sets `ppm.organization_id`. Relationships must enforce composite foreign keys `(organization_id, id)`.
5. **Enforce Double-Submit CSRF & Origin:** Mutations (`POST`, `PUT`, `PATCH`, `DELETE`) require origin validation and matching `ppm_csrf` cookie vs `X-CSRF-Token` header.
6. **Optimistic Concurrency & Audit:** Entity updates require integer `revision` checks (HTTP 412/428 on stale writes) and append-only audit logging (`ppm_record_audit`).
7. **Keep Route Handlers Thin:** HTTP route handlers in FastAPI must act strictly as thin adapters. No raw SQL or complex business formulas belong in routers; delegate immediately to operations functions.
8. **Never Expose Credentials or Secrets:** Never hardcode or print `.env` variables, database passwords, JWT signing secrets, or API keys in logs, console outputs, or documentation.
9. **Never Introduce Unnecessary Dependencies:** Locked dependencies (Node 24, Python 3.12) are already configured. Do not install additional formatters, linters, or heavy third-party agent packages without explicit authorization.
10. **Evidence-Grounded AI Invariant:** AI models are read-only advisors. Specialist findings must cite exact document character offsets. Never allow models to execute ungrounded database writes or fabricate delivery metrics.

---

## 4. Testing & Quality Assurance Rules

1. **Never Report Untested Code as Passed:** Distinguish clearly between passed, failed, skipped, blocked, and not run.
2. **Mandatory Static Verification:**
   ```bash
   npm run check:static
   ```
   Runs Python lint (Ruff), Python format, Python types (Mypy), source prompt hash verification, OpenAPI contract checks, ESLint, TypeScript compilation, and Prettier formatting.
3. **OpenAPI & Contract Integrity:**
   If backend Pydantic schemas change, regenerate contracts immediately:
   ```bash
   npm run contracts:generate
   npm run contracts:check
   ```
4. **Documentation Link Integrity:**
   Ensure zero broken relative links or missing heading anchors across all 500+ Markdown files:
   ```bash
   .venv/Scripts/python.exe scripts/check_documentation.py
   ```
5. **Regression Scope:**
   Run focused unit tests during edits, followed by the full offline check:
   ```bash
   npm run check
   ```

---

## 5. Post-Task Documentation Rules

After completing any engineering task:
1. **Update Feature Status:** If a capability changed, update `docs/16-feature-status.md` and `docs/03-current-project-status.md`.
2. **Update Sprint Documentation:** Update the active sprint report in `docs/03-sprints/` or `docs/sprints/`.
3. **Record Decisions in ADRs:** If a new architectural pattern was introduced, document it in `docs/architecture/adr/`.
4. **Update Handoff Checkpoint:** Update `docs/handoffs/LATEST.md` and `ANTIGRAVITY.md` with exact results and the next actionable task.

---

## 6. AI Coding Agent Mandatory Final Reporting Format

At the conclusion of every implementation or analytical task, provide a clear, evidence-driven summary following this exact 11-point format:

1. **What Was Implemented:** Precise summary of completed work against the requested scope.
2. **Files Created:** Full repository paths of all newly created files.
3. **Files Modified:** Full repository paths of all edited files.
4. **Database Changes:** Details of any migrations created or schema adjustments.
5. **API Changes:** Endpoints added, modified, or deprecated.
6. **Tests Executed:** Exact command lines run to verify the work.
7. **Test Results:** Number of passed, failed, and skipped checks.
8. **Known Limitations:** Edge cases, unverified external dependencies, or environmental bounds.
9. **Incomplete Tasks:** Work intentionally deferred or remaining in the sprint backlog.
10. **Documentation Updated:** Documentation files refreshed or synchronized.
11. **Recommended Next Task:** The immediate next logical step for the succeeding engineer or agent.
