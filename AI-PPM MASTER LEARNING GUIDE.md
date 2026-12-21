# AI-PPM MASTER LEARNING & SYSTEM KNOWLEDGE GUIDE

**Classification:** Central Onboarding & Architecture Knowledge Base  
**Platform:** AI-Powered Enterprise PPM Intelligence & Transformation Platform  
**Target Audience:** New Engineers, Architects, Technical Leads, AI Pair-Programming Agents  
**Last Verified Audit:** 2026-11-11  

---

## 1. What AI-PPM Does & Why It Exists

The **AI-Powered Enterprise PPM Intelligence & Transformation Platform (AI-PPM)** is an enterprise system designed to solve the four fundamental failure modes of large-scale project portfolio management:

1. **Maturity Fragmentation:** Most enterprises evaluate their delivery capabilities using ad-hoc spreadsheets without standardized rubrics, reproducible scoring, or longitudinal cohort comparisons. AI-PPM provides a dynamic **Assessment Engine** with version-locked frameworks and independent reviewer separation.
2. **Delivery & Capacity Blindspots:** Organizations plan project schedules and budgets without visibility into actual working-day capacity or employee overload. AI-PPM provides unified **Delivery & Capacity Management** that balances demand against true working-day calendars while strictly guarding employee effort privacy.
3. **Unverified AI Hallucinations:** Generative AI tools frequently invent project metrics, hallucinate risks, or expose sensitive corporate data. AI-PPM enforces **Evidence-Grounded Intelligence**: AI specialists cite exact character offsets from authorized documents and structured records, or automatically fall back to pure deterministic Python formulas.
4. **Data Concurrency & Tenant Isolation Failures:** Enterprise PMOs have hundreds of concurrent users across different divisions. AI-PPM implements **PostgreSQL Row-Level Security (RLS)** and **Optimistic Concurrency Control (revisions)** to ensure zero cross-tenant data leakage and zero lost updates.

---

## 2. High-Level System Architecture & Component Interactions

```mermaid
flowchart TD
    subgraph Client ["Frontend Layer (Port 3000)"]
        NextApp["Next.js 16 Web Application\n(React 19, TypeScript, Tailwind)"]
        AppShell["App Shell & Grouped Navigation\n(shell.tsx)"]
        FormsViews["Domain Views & Forms\n(Projects, Capacity, Assessments, AI)"]
        NextApp --> AppShell --> FormsViews
    end

    subgraph API ["Backend API Layer (Port 8000)"]
        FastAPIServer["FastAPI Application Factory\n(ppm_api.main:create_app)"]
        SecurityMW["Security Middleware\n(CSRF, Origin, Request ID, Body Limits)"]
        PrincipalContext["Authenticated Principal\n(JWT decode + RLS set_config)"]
        Routers["13 Thin HTTP Routers\n(No SQL or business logic)"]
        Operations["12 Domain Feature Services\n(Pure business logic & formulas)"]
        
        FastAPIServer --> SecurityMW --> PrincipalContext --> Routers --> Operations
    end

    subgraph DataTier ["Data & Storage Layer"]
        Postgres[("PostgreSQL 18\n86 Tables / Schema 0020\nRow-Level Security Enabled")]
        Redis[("Redis 8\nBroker, Cache & Rate Limiting")]
        LocalStorage[("Local Object Store\nSHA-256 Verified Storage")]
    end

    subgraph AsyncTier ["Asynchronous Worker Tier"]
        CeleryWorker["Celery Worker (ppm_worker.app)"]
        CeleryBeat["Celery Beat (10s Schedule)"]
        JobDispatch["Durable Jobs / Ingestion / OCR / Mail Outbox"]
        
        CeleryBeat --> CeleryWorker --> JobDispatch
    end

    subgraph IntelligenceTier ["Intelligence & External Systems"]
        ClamAV["ClamAV Antivirus (:3310)"]
        AIAdapters["Native AI Adapters\n(Gemini, Puter, Groq, Ollama)"]
    end

    FormsViews -->|HTTPS REST / Cookies / SSE| FastAPIServer
    Operations --> Postgres
    Operations --> Redis
    Operations --> LocalStorage
    Operations --> ClamAV
    Operations --> AIAdapters
    JobDispatch --> Postgres
    JobDispatch --> LocalStorage
```

---

## 3. How the Frontend Communicates with the Backend

1. **App Router & Layout:** The Next.js 16 application under `apps/web/app/` serves 17 active routes grouped into three areas: *Plan & Deliver*, *Evidence & Intelligence*, and *Workspace Administration*.
2. **Typed Contracts (`@ppm/contracts`):** Request and response structures are not authored manually in TypeScript. They are compiled directly from the FastAPI OpenAPI schema via `npm run contracts:generate`, creating `packages/contracts/src/schema.d.ts`.
3. **Transport Security & Credentials:**
   - Client fetch requests use `credentials: "include"` to pass secure HTTP-only cookies (`ppm_access` and `ppm_csrf`).
   - Mutations (`POST`, `PUT`, `PATCH`, `DELETE`) automatically extract the `ppm_csrf` cookie and inject it into the `X-CSRF-Token` request header.
   - An `X-Request-ID` UUID is injected for cross-tier log correlation.
4. **Optimistic Locking & State Management:** When editing records (projects, allocations, framework questions), forms track the integer `revision`. If another user modifies the record concurrently, the server responds with HTTP 412 (Precondition Failed) or HTTP 428 (Precondition Required), prompting the user to reload instead of overwriting data.
5. **Real-Time Revision Updates (SSE):** The frontend connects to `/api/v1/workspace/stream` via Server-Sent Events to receive lightweight revision notifications without polling.

---

## 4. How Data Flows Through PostgreSQL & Row-Level Security

1. **Dual Database Users (Least Privilege):**
   - `ppm_owner`: Schema migration user possessing DDL privileges to execute Alembic upgrades. Never used during regular API requests.
   - `ppm_app`: Application runtime user restricted strictly to DML operations (`SELECT`, `INSERT`, `UPDATE`, `DELETE`).
2. **Transaction-Local Isolation (`set_config`):**
   When an authenticated request is checked out, `services/api/ppm_api/modules/identity/service.py` sets PostgreSQL session variables:
   ```sql
   SELECT set_config('ppm.user_id', :u, true),
          set_config('ppm.organization_id', :o, true),
          set_config('ppm.role', :r, true);
   ```
   The third parameter `true` makes these variables strictly transaction-local. Upon commit or rollback, the variables are cleared, preventing cross-tenant leakage across pooled database connections.
3. **PostgreSQL RLS Policies:**
   All tenant tables enforce Row-Level Security:
   ```sql
   CREATE POLICY tenant_isolation_policy ON <table_name>
       USING (organization_id = NULLIF(current_setting('ppm.organization_id', true), '')::uuid);
   ```
4. **Composite Foreign Keys:**
   Relationships between tenant tables require composite foreign keys `(organization_id, parent_id)` to ensure records cannot reference entities in foreign tenants.

---

## 5. How Authentication & Authorization Work

1. **Password Security:** Passwords (12 to 72 characters) are hashed using **Bcrypt with 12 rounds**. If an account does not exist, a constant-time comparison against a dummy hash (`DUMMY_HASH`) executes to prevent timing attacks.
2. **Token & Session Architecture:**
   - A short-lived (10-minute) HS256 JWT cookie (`ppm_access`) provides stateless authentication.
   - A stateful database session record in `sessions` tracks user ID, active organization ID, and revocation status for up to 7 days, enabling immediate session termination upon logout.
3. **Role-Based Access Control (RBAC):**
   Memberships support six roles: `Admin`, `Project Manager` (PM), `Resource Manager` (RM), `PMO Admin`, `Viewer`, and `Auditor`.
4. **Explicit Grants Over Ownership:**
   In AI-PPM, creating a project or document does not grant universal bypass rights. Project edit permissions, assessment review assignments, and sensitive effort tracking (`ppm_effort`) require explicit grants.

---

## 6. How the AI Architecture & Multi-Agent System Work

> [!IMPORTANT]
> **Actual vs. Assumed Implementation:**  
> The codebase **does not use LangChain**. The AI system is built with pure Python, `httpx`, bounded directed acyclic graph (DAG) planners (`modules/agents/planner.py`), and native provider adapters (`modules/ai/adapters.py`).

1. **The 9 Read-Only Specialist Roles (`modules/agents/registry.py`):**
   - `Financial`: Reconciles budgets, spend, and burn rates.
   - `Schedule`: Evaluates milestone slippage and critical dependencies.
   - `Risk`: Extracts candidate delivery risks and blockers.
   - `Resource`: Identifies capacity overload and staffing bottlenecks.
   - `Governance`: Compares deliverables against compliance rubrics.
   - `Agile Coach`: Evaluates sprint velocity and cadence.
   - `Sentiment`: Synthesizes anonymized blockers; strictly forbidden from inferring personal emotions or performance.
   - `PMO`: Aggregates cross-project portfolio dependencies.
   - `Executive`: Generates high-level alignment summaries.
2. **Execution Lifecyle:**
   - User requests an analysis -> Planner decomposes request into max 24 tasks with max depth 3.
   - Document retrieval fetches exact character spans (`modules/ai/retrieval.py`).
   - Default Mode: Pure Python deterministic baselines execute without LLM calls (`modules/agents/engine.py`).
   - Opt-In AI Mode: Bounded model call executes with spend permits, max 512 tokens, strict JSON schemas (`additionalProperties: false`), and response timeouts (22s / 60s).
   - If a provider fails or times out, the system automatically falls back to canonical Python baselines.
3. **Primary Quality Gate (AT17):**
   AI semantic evaluation accuracy remains **BLOCKED** pending independent human evaluation of the 108-case quality corpus (`agent_v2_cloud_quality.json`).

---

## 7. How the Major Features Work

- **Enterprise Assessments (`modules/assessments`):** Administrators author dynamic frameworks with weighted dimensions and rubric levels. Once published, frameworks are frozen into immutable JSONB snapshots. Project Managers complete assessments with draft autosaving. Reviews require a different active member (respondent cannot review self). Scores are calculated deterministically.
- **Resource Capacity Planning (`modules/capacity`):** Managers define resource profiles and working-day calendars (excluding weekends and leave). The system computes weekly/daily capacity vs. demand heatmaps. Actual logged effort is protected behind a distinct privacy policy.
- **Explainable Command Center (`modules/command`):** Synthesizes portfolio health, budget variance, and delivery risks into four views (Executive, Financial, Schedule, Quality). Metric formulas explicitly display `"Unknown"` when data is missing rather than fabricating misleading zeros. An interactive slide-over drawer displays the exact source lineage for every metric card.
- **Versioned Documents & OCR (`modules/documents`):** Uploaded files (PDF, DOCX, images) are scanned for malware by ClamAV. Clean files undergo text extraction and Tesseract OCR. Download tickets are signed and valid for 60 seconds with SHA-256 byte verification.

---

## 8. Development History Across Sprints

The platform was built incrementally across 15 sprints:
- **Sprints 00–03:** Planning, container infrastructure, identity/tenancy, and responsive UI shell.
- **Sprints 04–07:** Delivery records, optimistic concurrency, capacity calendars, assessment engine, and command center dashboards.
- **Sprints 08–8.1:** Durable jobs, outbox pattern, Gmail SMTP integration, and core workspace polish.
- **Sprints 09–10:** Versioned document library, ClamAV scanning, OCR extraction, AI gateway, and Gemini free-tier smoke verification.
- **Sprints 11–12.1:** 9 specialist agents, deterministic baselines, ML datasets/baselines, cloud financial selection pilot, and 32-step backend refactoring.
- **Sprint 13 (Implementation Complete; Qualification Pending):** Model registry (`PPM-13-001`), inference history and ground-truth feedback (`PPM-13-002`), and evaluation/drift views (`PPM-13-003`) are implemented and verified in disposable tests; optional migrations `0021`/`0022` stay opt-in and live model serving remains hard-disabled.

---

## 9. Current Implementation State vs. Remaining Work

| Category | Implemented & Verified | Partially Implemented / Gated | Planned (Future Sprints) |
| --- | --- | --- | --- |
| **Identity & Security** | Bcrypt, JWT, CSRF, RLS, Gmail SMTP | — | Passkeys / WebAuthn (Sprint 22) |
| **Delivery & Capacity** | Portfolios, projects, records, capacity, effort privacy | — | Multi-level approvals (Sprint 15) |
| **Assessments** | Framework builder, versions, scoring, reviews, evidence | AI semantic rubric evaluation (Gate AT17 BLOCKED) | Automated remediation plans (Sprint 15) |
| **Documents & OCR** | Multi-format uploads, ClamAV, Tesseract OCR, citations | — | Vector database extensions |
| **AI & Specialists** | 9 specialist baselines, native adapters, spend limits | Guided review observation selection | Natural language PMO Copilot (Sprint 14) |
| **Machine Learning** | Leakage-free datasets, CPU baseline models, registry/inference/feedback implementation (`PPM-13-001`–`003`) | Optional `0021`/`0022` schemas; live serving hard-disabled pending qualification | Predictive risk models (Sprint 14) |
| **Integrations** | Durable outbox, Celery dispatch, CSV mapper | Jira/GitHub connectors (fixture verified) | Live enterprise OAuth connectors |

---

## 10. Recommended Next Engineering Steps

1. **Qualify Sprint 13 Optional ML Serving:** `PPM-13-001` (Model Registry), `PPM-13-002` (Inference History & Ground Truth Store), and `PPM-13-003` (Registry Evaluation & Feedback UI) are implemented; keep live serving disabled until independent qualification and explicit migration approval for `0021`/`0022` complete.
2. **Execute Independent Review for Gate AT17:** Follow the evaluation protocol in `docs/verification/at17-qualification/AT17_REVIEW_PACKET.md` to benchmark `risk_extraction` under bounded conditions.
3. **Begin Sprint 14:** Implement predictive milestone delay models and the natural-language PMO Copilot interface.

---

## 11. Core Documentation Navigation Links

- [00-project-overview.md](docs/00-project-overview.md) — Executive project overview and objectives.
- [01-documentation-index.md](docs/01-documentation-index.md) — Master documentation index.
- [02-sprint-history.md](docs/02-sprint-history.md) — Complete sprint-by-sprint development history.
- [03-current-project-status.md](docs/03-current-project-status.md) — Operational status snapshot.
- [04-system-architecture.md](docs/04-system-architecture.md) — System architecture and topology.
- [05-backend-architecture.md](docs/05-backend-architecture.md) — FastAPI backend guide and 12 modules.
- [06-frontend-architecture.md](docs/06-frontend-architecture.md) — Next.js frontend guide and UI components.
- [07-database-design.md](docs/07-database-design.md) — PostgreSQL models, RLS, and Alembic migrations.
- [08-api-reference.md](docs/08-api-reference.md) — API routes and contracts reference.
- [09-ai-architecture.md](docs/09-ai-architecture.md) — Multi-agent system and Gate AT17 status.
- [10-security-architecture.md](docs/10-security-architecture.md) — Security controls and threat model.
- [11-development-setup.md](docs/11-development-setup.md) — Local development and environment setup.
- [12-testing-strategy.md](docs/12-testing-strategy.md) — Test suites and quality assurance.
- [13-deployment-guide.md](docs/13-deployment-guide.md) — Docker Compose and infrastructure.
- [14-technical-debt.md](docs/14-technical-debt.md) — Technical debt register and limitations.
- [15-future-roadmap.md](docs/15-future-roadmap.md) — Multi-sprint roadmap (Sprints 13–23).
- [16-feature-status.md](docs/16-feature-status.md) — Comprehensive 22-category feature matrix.
- [17-how-to-modify-project.md](docs/17-how-to-modify-project.md) — Developer operating guide.
- [adr/README.md](docs/adr/README.md) — Architecture Decision Records index.
- [AGENTS.md](AGENTS.md) — Permanent AI coding agent rulebook.
