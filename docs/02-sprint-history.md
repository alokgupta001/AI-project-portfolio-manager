# AI-PPM Chronological Sprint History

**Document ID:** `DOC-02`  
**Classification:** Sprint Historical Record & Audit  
**Sprint Span:** Sprint 00 through Sprint 13 (Current In-Flight)  
**Authoritative Source Documents:** `docs/03-sprints/`, `docs/handoffs/LATEST.md`, `ANTIGRAVITY.md`

---

## 1. Overview of Development Sprints

The AI-PPM platform has evolved across 15 distinct development sprints and sub-sprints:

```mermaid
timeline
    title AI-PPM Sprint Delivery Timeline
    2026-09 : Sprint 00 Specification
            : Sprint 01 Foundation (DB, Redis, Worker)
            : Sprint 02 Identity & Multi-Tenancy
            : Sprint 03 Shared Shell & Workspace
    2026-10 : Sprint 04 Delivery Facts & Concurrency
            : Sprint 05 Capacity & Staffing
            : Sprint 06 Assessment Engine
            : Sprint 07 Command Center Metrics
            : Sprint 08 Ingestion & Durable Jobs
            : Sprint 8.1 Core Polish & Gmail SMTP
            : Sprint 09 Documents, OCR & ClamAV
            : Sprint 10 AI Gateway & Gemini Smoke
            : Sprint 11 9 Specialist Agents
            : Sprint 11.1 Cloud Specialist Benchmark
            : Sprint 12 ML History & Baselines
    2026-11 : Sprint 12.1 Financial Selection Pilot
            : Structure Cleanup (32 Steps)
            : PR 8 Merged to Main
            : Sprint 13 PPM-13-001 Model Registry
```

---

## 2. Sprint-by-Sprint Historical Reconstruction

### Sprint 00: Project Planning & Requirements Specification
- **Objective:** Analyze business requirements, translate enterprise PMO specifications into an ordered technical backlog, and establish contract boundaries.
- **Intended Scope:** System architecture, data model requirements, RBAC matrix, and quality plan.
- **Implemented Scope:** Authored core requirements (`coverage.md`, `decisions-and-assumptions.md`, `product-scope.md`), ADRs 001–005, and permission/metric contracts.
- **Key Modules/Files:** `docs/source/INDEX.md`, `docs/requirements/`, `docs/architecture/overview.md`.
- **Database/Migrations:** None.
- **API/AI Changes:** Defined baseline contracts; no running code.
- **Validation:** `scripts/check_sources.py` verified 7 source documents against SHA-256 manifest.
- **Limitations & Outstanding Work:** Specification only; no running application.

---

### Sprint 01: Application Foundation & Container Infrastructure
- **Objective:** Establish reproducible local container infrastructure and service entry points.
- **Intended Scope:** FastAPI API service, PostgreSQL database, Redis broker, Celery worker, Next.js frontend, and health probes.
- **Implemented Scope:** Docker Compose setup, FastAPI app factory (`main.py`), SQLAlchemy async engine (`database.py`), Celery worker with database checkpoint task (`ppm_worker/app.py`), and health probes (`/api/v1/health/live`, `/ready`, `/foundation`).
- **Key Modules/Files:** `services/api/ppm_api/main.py`, `database.py`, `config.py`, `services/worker/ppm_worker/app.py`, `compose.yaml`.
- **Database/Migrations:** Migration `0001_foundation.py` created singleton `foundation_state` table with instance UUID and timestamp.
- **API Changes:** `/api/v1/health/live`, `/api/v1/health/ready`, `/api/v1/foundation`.
- **Validation:** Bounded probes for database, Redis, and storage; isolated Compose test run.
- **Remaining:** No authentication or domain business data.

---

### Sprint 02: Identity, Authentication & Multi-Tenant Access
- **Objective:** Secure the platform with genuine user authentication, tenant isolation, and session lifecycle.
- **Intended Scope:** User registration, password hashing, JWT access cookies, CSRF protection, organization switching, and RBAC.
- **Implemented Scope:** Bcrypt (12 rounds) password hashing, constant-time dummy comparisons, HS256 JWT access tokens (10-minute expiry), 7-day server-side sessions, double-submit CSRF cookie checks (`ppm_csrf`), organization switching with `set_config('ppm.organization_id', ..., true)`, and transaction-local RLS.
- **Key Modules/Files:** `services/api/ppm_api/modules/identity/` (`router.py`, `service.py`, `tables.py`, `schemas.py`), `apps/web/app/account/`.
- **Database/Migrations:** Migration `0002_identity.py` added `organizations`, `users`, `memberships`, `sessions`, `invitations`, `identity_challenges`, and RLS policies.
- **API Changes:** `/api/v1/identity/register`, `/login`, `/logout`, `/session`, `/switch-organization`, `/invitations`, `/memberships`.
- **Validation:** `tests/test_identity.py` verifying password security, tenant denial, CSRF enforcement, and session revocation.
- **Remaining:** Visual shell and domain entities.

---

### Sprint 03: Common UI Shell, Navigation & Design System
- **Objective:** Integrate identity into an enterprise SaaS user interface with consistent layouts and navigation.
- **Intended Scope:** Authenticated App Shell, responsive sidebar, breadcrumbs, user profile drawer, dark/light theme, and accessible UI controls.
- **Implemented Scope:** Next.js root layout, responsive App Shell (`shell.tsx`), command palette (`Ctrl+K`), accessible component primitives (`ui.tsx` - Button, Input, Modal, Table, Badge), theme toggle (`dataset.theme`), and Component Gallery (`/design-system`).
- **Key Modules/Files:** `apps/web/components/shell.tsx`, `ui.tsx`, `gallery.tsx`, `apps/web/app/globals.css`, `apps/web/app/design-system/page.tsx`.
- **Database/Migrations:** None.
- **Validation:** Playwright browser suite `tests/browser/shell.spec.ts` testing theme toggle, navigation, and keyboard accessibility.
- **Remaining:** Project delivery data and domain forms.

---

### Sprint 04: Project Delivery Facts & Optimistic Concurrency
- **Objective:** Persist project portfolio management entities with optimistic locking, revision control, and full auditability.
- **Intended Scope:** Portfolios, programs, projects, milestones, tasks, risks, issues, change requests, and dependencies.
- **Implemented Scope:** Polymorphic typed records (`ppm_records`), optimistic locking via integer `revision` and `precondition_required` headers, append-only audit trail (`ppm_record_audit`), idempotency keys (`ppm_idempotency_keys`), and delivery summary arithmetic (`metrics.py`).
- **Key Modules/Files:** `services/api/ppm_api/modules/delivery/` (`router.py`, `service.py`, `tables.py`, `schemas.py`, `metrics.py`), `apps/web/components/delivery.tsx`.
- **Database/Migrations:** Migration `0003_delivery.py` added delivery tables, composite foreign keys `(organization_id, id)`, and audit logging.
- **API Changes:** `/api/v1/portfolios`, `/api/v1/projects`, `/api/v1/records/delivery`.
- **Validation:** `tests/test_delivery.py` verifying state transitions, stale update rejections (HTTP 412/428), and idempotent replay.
- **Remaining:** Capacity calculations and assessment engine.

---

### Sprint 05: Resource Capacity, Workforce & Effort Privacy
- **Objective:** Plan workforce staffing, balance allocations against working calendars, and protect private actual-effort records.
- **Intended Scope:** Resource profiles, calendars, availability, skills, allocations, leave, and actual effort logging.
- **Implemented Scope:** Resource management, weekly/daily capacity calculation, working day calendars (excluding weekends and leave), allocation heatmaps, and a distinct sensitive permission gate for actual effort (`ppm_effort`).
- **Key Modules/Files:** `services/api/ppm_api/modules/capacity/` (`router.py`, `service.py`, `tables.py`, `schemas.py`), `apps/web/components/capacity.tsx`.
- **Database/Migrations:** Migration `0004_capacity.py` added 11 tables for resources, calendars, allocations, time off, and capacity snapshots.
- **API Changes:** `/api/v1/resources`, `/api/v1/capacity/summary`, `/api/v1/allocations`.
- **Validation:** `tests/test_capacity.py` verifying working-day boundary math, allocation caps, and unauthorized effort access denial.
- **Remaining:** Enterprise maturity assessments.

---

### Sprint 06: Enterprise Maturity Assessment Engine
- **Objective:** Create and execute structured maturity assessments under immutable published versions with independent review.
- **Intended Scope:** Framework builder, dimensions, questions, rubrics, assignments, draft autosave, submission, scoring, and private evidence.
- **Implemented Scope:** Dynamic framework builder with question weights, immutable published versions (`ppm_framework_versions`), 4 default frameworks (PMO, Agile, Governance, Delivery), draft answer autosave, independent reviewer assignment (respondent cannot review own answers), weighted deterministic scoring (`scoring.py`), and private evidence attachments.
- **Key Modules/Files:** `services/api/ppm_api/modules/assessments/` (`router.py`, `service.py`, `frameworks.py`, `evidence.py`, `scoring.py`, `validation.py`, `access.py`), `apps/web/components/assessments.tsx`.
- **Database/Migrations:** Migration `0005_assessment.py` added 8 assessment tables with JSONB snapshot immutability.
- **API Changes:** `/api/v1/assessments/frameworks`, `/api/v1/assessments`, `/api/v1/assessments/{id}/answers`, `/api/v1/assessments/{id}/evidence`.
- **Validation:** `tests/test_assessment.py` and `tests/browser/assessment.spec.ts` covering cross-tenant isolation, republishing integrity, and review workflows.
- **Post-Sprint Fix:** Transaction commit ordering fix (`14f1eea`) ensuring transactions commit before sending HTTP success responses.

---

### Sprint 07: Explainable Command Center & Portfolio Metrics
- **Objective:** Synthesize delivery, capacity, and maturity data into executive portfolio views with explainable metrics.
- **Intended Scope:** Portfolio health index, strategic alignment score, risk scores, snapshot freezes, and metric plans.
- **Implemented Scope:** Command center views (Executive, Financial, Schedule, Quality), explainable metric formulas (explicitly differentiating 0 from "Unknown"), source fact drawer displaying exact input lineages, frozen sprint point snapshots, and CSV/JSON downloads.
- **Key Modules/Files:** `services/api/ppm_api/modules/command/` (`router.py`, `service.py`, `tables.py`, `schemas.py`, `record_schemas.py`), `apps/web/components/command-center.tsx`.
- **Database/Migrations:** Migration `0006_command_center.py` added command snapshots, metric plans, risk plans, and saved views.
- **API Changes:** `/api/v1/command-center/snapshot`, `/api/v1/command-center/views`.
- **Validation:** `tests/test_command.py` verifying metric arithmetic, null handling, and snapshot persistence.

---

### Sprint 08: Durable Ingestion Jobs & External Connectors
- **Objective:** Import external project data safely with durable background processing, schema normalization, and conflict review.
- **Intended Scope:** Asynchronous job processing, CSV mapper, Jira/GitHub connector adapters, and progress event streams.
- **Implemented Scope:** Transactional outbox pattern (`ppm_outbox`), Celery pipeline dispatcher, bounded connector adapters (Jira REST, GitHub Issues/PRs), generation-fenced leases, source conflict detection, and Server-Sent Events (SSE) progress streams.
- **Key Modules/Files:** `services/api/ppm_api/modules/integrations/` (`router.py`, `connector_router.py`, `jobs.py`, `connectors.py`, `ingestion.py`, `tables.py`), `apps/web/components/integrations.tsx`.
- **Database/Migrations:** Migration `0007_durable_jobs.py` added integrations, durable jobs, outbox, events, and connector tables.
- **API Changes:** `/api/v1/integrations`, `/api/v1/integrations/jobs`, `/api/v1/integrations/connectors`.
- **Validation:** `tests/test_jobs.py`, `tests/test_integration.py` covering worker lease fencing, retry backoff, and synthetic Jira/GitHub payloads.
- **Limitation:** Live Jira/GitHub sync remains unverified without enterprise credentials; works via verified fixtures.

---

### Sprint 8.1: Core Polish, Member Administration & Gmail SMTP
- **Objective:** Finalize core platform usability, account recovery, member onboarding, and verified real-world email delivery.
- **Intended Scope:** User signup/activation flow, invitation management, personal notification drawer, and SMTP delivery.
- **Implemented Scope:** Real Gmail SMTP delivery with STARTTLS (port 587) and rate limiting, organization invite acceptance, personal feed (`PersonalFeed`), search improvements, and presentation documentation.
- **Key Modules/Files:** `services/api/ppm_api/modules/identity/mail.py`, `apps/web/components/pilot.tsx`.
- **Database/Migrations:** Migration `0008_pilot_completion.py`, `0009_account_repair.py`, `0010_account_authority.py`.
- **Validation:** Live Gmail receipt verification (activation, invitation, password reset confirmed in spam/inbox); 74 backend tests passed.

---

### Sprint 09: Versioned Document Library, Extraction, OCR & ClamAV
- **Objective:** Establish an evidence-grounded document repository capable of text extraction, OCR, and retention governance.
- **Intended Scope:** Multi-format document upload (PDF, DOCX, TXT, images), virus scanning, OCR for scanned documents, versioning, and retention.
- **Implemented Scope:** ClamAV malware scanner integration, `pypdf` extraction, Tesseract OCR for scanned PDFs and images, chunking with paragraph/page locations, SHA-256 byte verification, signed 60-second download tickets, keyword search, and retention holds (`source_retention_holds`).
- **Key Modules/Files:** `services/api/ppm_api/modules/documents/` (`router.py`, `files.py`, `parser.py`, `lifecycle.py`, `queries.py`, `worker.py`, `tables.py`), `apps/web/components/documents.tsx`.
- **Database/Migrations:** Migration `0011_document_sources.py` added 7 document and retention tables.
- **API Changes:** `/api/v1/documents`, `/api/v1/documents/{id}/versions`, `/api/v1/documents/{id}/download-ticket`.
- **Validation:** `tests/test_documents.py`, `tests/test_document_parser.py` (24 parser tests including real scanned PDF/image OCR).

---

### Sprint 10: Shared AI Gateway & Gemini Free-Tier Smoke
- **Objective:** Build a budgeted, policy-controlled AI gateway with zero-cost guarantees and strict model governance.
- **Intended Scope:** Model provider interface, spend caps ($0 default), rate limits, retrieval-augmented evidence selection, and Gemini integration.
- **Implemented Scope:** Native AI adapter (`modules/ai/adapters.py`), operator model policy (`registry.py`), spend limits with hard rejection, Gemini free-tier verification (key confirmation requiring no billing account), 256-dimension exact embedding projections, and deterministic fallback.
- **Key Modules/Files:** `services/api/ppm_api/modules/ai/` (`router.py`, `service.py`, `adapters.py`, `registry.py`, `retrieval.py`, `model_router.py`, `tables.py`), `apps/web/components/ai.tsx`.
- **Database/Migrations:** Migration `0012_ai_runtime.py` added AI runs, attempts, usage, and embeddings tables.
- **API Changes:** `/api/v1/ai/runs`, `/api/v1/ai/ask`, `/api/v1/ai/policy`.
- **Validation:** `tests/test_ai.py`, `tests/test_gemini.py` (verified zero-cost Gemini smoke test).
- **Limitation:** Model quality gate AT17 remained OPEN/UNVERIFIED.

---

### Sprint 11 & 11.1: 9 Specialist Agents, Bounded Graphs & Cloud Benchmark
- **Objective:** Orchestrate 9 read-only specialist roles to analyze project health without hallucinating or taking unverified actions.
- **Intended Scope:** 9 domain specialists (Financial, Schedule, Risk, Resource, Governance, Agile Coach, Sentiment, PMO, Executive), bounded dependency graphs, independent human review, and model evaluation.
- **Implemented Scope:** Specialist registry (`registry.py`), pure deterministic baseline engine (`engine.py`), untrusted input prompt construction (`prompts.py`), compact batch packing (`batch.py`), independent critique review (`critique.py`), guided project grants (`guided_grants`), and multi-provider benchmarking (Gemini, Puter, Groq, Ollama).
- **Key Modules/Files:** `services/api/ppm_api/modules/agents/` (20 files), `apps/web/components/agents.tsx`.
- **Database/Migrations:** Migration `0013_specialist_reviews.py`, `0014_specialist_reviewer.py`, `0015_agent_task_runtime.py`, `0016_guided_project_access.py`.
- **API Changes:** `/api/v1/agents/analyses`, `/api/v1/agents/reviews`, `/api/v1/agents/guided-review`.
- **Validation:** `tests/test_agents.py`, `tests/test_agent_planner.py`, `tests/test_cloud_specialists.py`.
- **Limitation:** General real-provider semantic quality remained UNVERIFIED; broad AT17 gate BLOCKED.

---

### Sprint 12: Machine Learning Foundations, Lineage & Baselines
- **Objective:** Create reproducible, leakage-free historical project datasets and train deterministic CPU baseline models.
- **Intended Scope:** Temporal train/test splitting, leakage checks, historical delivery datasets, CPU baselines (Ridge, Random Forest), and model cards.
- **Implemented Scope:** Immutable dataset snapshots (`ml_datasets`), temporal as-of point-in-time splitting, scikit-learn baseline training pipeline (`pipeline.py`), model artifact SHA-256 fingerprinting, reproducible evaluation cards, and CSV source namespace isolation.
- **Key Modules/Files:** `services/api/ppm_api/modules/ml/` (`router.py`, `pipeline.py`, `service.py`, `tables.py`, `schemas.py`), `apps/web/components/ml.tsx`.
- **Database/Migrations:** Migration `0017_local_ml_foundations.py`, `0018_csv_source_namespaces.py`.
- **API Changes:** `/api/v1/ml/datasets`, `/api/v1/ml/runs`.
- **Validation:** `tests/test_sprint12.py` verifying zero temporal leakage, feature determinism, and reproducible metrics.
- **Limitation:** Predictive inference serving remained disabled; models not promoted to production.

---

### Sprint 12.1: Financial Selection Pilot, Refactor & PR #8 Merge
- **Objective:** Test live model selection of financial review observations under rigorous timing and quota constraints.
- **Implemented Scope:** Financial selection research protocol (`modules/selection/`), automated audit checks (12/12 arithmetic assertions), repair follow-up distinguishing unavailable time from response latency, 60-second cloud timeout follow-up for guided reviews (`0020_guided_cloud_timeout`), complete 32-step backend structure reorganization (all 129 HTTP handlers made thin), and merge of PR #8 into `main` at `81b08e8`.
- **Key Modules/Files:** `services/api/ppm_api/modules/selection/`, `services/api/ppm_api/modules/` (structure refactor across all 12 modules).
- **Database/Migrations:** Migration `0019_selection_pilot.py`, `0020_guided_cloud_timeout.py` (normal head).
- **Validation:** 587 backend tests passed in full Linux suite; 30 browser tests passed.
- **Operational Result:** Financial pilot run stopped at case f02 with `insufficient_data` and `human_reviewed=false`; S12.1-A4 unmet; **AT17 remains BLOCKED**.

---

### Sprint 13 (In-Flight / Partially Implemented): Model Registry & Readiness
- **Objective:** Establish in-database model registry, qualification eligibility rules, and forecast serving safeguards.
- **Implemented Scope (PPM-13-001):** Disabled model registry (`modules/ml/registry.py`), eligibility rules (`modules/ml/eligibility.py`), audited blocked promotion attempts, and optional migration `0021_model_registry.py` (tested only in disposable `ppm_test`). Models remain hard-disabled.
- **Key Modules/Files:** `services/api/ppm_api/modules/ml/registry.py`, `eligibility.py`, `migrations/versions/0021_model_registry.py`, `tests/test_model_registry.py`.
- **Pending Tasks:** PPM-13-002 (Inference History & Ground Truth), PPM-13-003 (Model Dashboards), genuine model qualification against held-out benchmark sets.
- **Validation:** 97 Linux cases passed; 444 Windows offline passes.

---

## 3. Discrepancy Analysis (Documented vs. Actual)

| Area | Stated in Old Documents | Actual Implementation in Repo | Discrepancy Note |
| --- | --- | --- | --- |
| **AI Framework** | LangChain / Multi-agent Orchestration Frameworks | Pure Python + `httpx` + custom graph planner | LangChain is NOT installed or used. Agent execution is deterministic Python. |
| **Vector DB** | pgvector / Pinecone / External Vector Store | Exact 256-dimension JSONB arrays in `ai_embeddings` | No external vector database or pgvector extension is enabled; exact projections only. |
| **Model Quality (AT17)** | High accuracy / intelligent PMO assistant | **BLOCKED** | Live cloud models are NOT certified for production accuracy; held-out review pending. |
| **Jira / GitHub Sync** | Live cloud synchronization | Verified fixture replay | No production credentials; connector adapters are tested against labeled payloads. |
| **Model Registry** | Sprint 13 completed | PPM-13-001 implemented (disabled); PPM-13-002/003 not started | Schema 0021 is uncommitted and tested only in disposable `ppm_test`. Normal head is 0020. |
