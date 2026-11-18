# AI-PPM Project Overview

**Document ID:** `DOC-00`  
**Classification:** Core System Overview  
**Current Release Scope:** Sprint 12.1 Merged / Sprint 13 PPM-13-001 Verified (Disabled Slice)  
**Normal Schema Revision:** `0020_guided_cloud_timeout`  
**Optional Tested Revision:** `0021_model_registry` (disposable `ppm_test`)

---

## 1. Executive Summary & Purpose

The **AI-Powered Enterprise PPM Intelligence & Transformation Platform (AI-PPM)** is an enterprise-grade software system engineered to help complex organizations:
1. Assess and elevate project management maturity across departments and programs.
2. Deliver visibility and governance over portfolios, programs, projects, milestones, and deliverables.
3. Quantify resource capacity, staffing bottlenecks, and effort allocation with strict privacy safeguards.
4. Calculate explainable delivery performance metrics, strategic alignment scores, and risk plans.
5. Provide evidence-grounded AI intelligence, document extraction with optical character recognition (OCR), and specialist agent recommendations without hallucination.

Unlike conventional PMO software suites that offer isolated spreadsheets or static dashboards, AI-PPM anchors every metric, assessment finding, and intelligence recommendation to immutable facts, verified document citations, and cryptographic hashes.

---

## 2. Problem Statement & Business Objectives

Enterprise organizations struggle with:
- **Maturity Fragmentation:** Assessment frameworks are evaluated subjectively in spreadsheets without reproducible rubrics, audit trails, or cross-departmental cohort comparisons.
- **Data Blindspots:** Project schedules, budgets, risks, and resource allocations reside in disconnected tools (Jira, GitHub, ERP, custom spreadsheets), obscuring actual capacity and delivery velocity.
- **Unverified AI Hallucinations:** Generative AI tools often fabricate status updates, invent risk metrics, or expose private employee data without tenant isolation or provenance.
- **Compliance & Concurrency Failures:** Large PMOs suffer from lost updates, uncoordinated overwrites, and inadequate data retention governance.

**AI-PPM Objectives:**
- Deliver **deterministic governance**: All arithmetic, status calculations, and scoring run through strict, verified Python algorithms.
- Establish **strict multi-tenancy & privacy**: Organization boundaries and Row-Level Security (RLS) isolate data at the PostgreSQL engine level. Sensitive effort tracking requires distinct permissions.
- Provide **evidence-grounded intelligence**: AI specialists do not create facts; they cite exact text spans from authorized documents and structured records.
- Implement **idempotency & optimistic concurrency**: Every write requires version tokens or revision fingerprints, preventing accidental overwrites.

---

## 3. Target User Personas & Roles

The system enforces strict Role-Based Access Control (RBAC) and explicit grant authority across six standard roles:

| Role | Business Responsibilities | System Capabilities |
| --- | --- | --- |
| **Admin** | PMO Director, Platform Administrator | Organization configuration, member administration, invite issuance, framework publishing, connector approvals, system diagnostics. |
| **Project Manager (PM)** | Project Delivery Lead, Program Manager | Project/portfolio management, milestone and delivery record creation, assessment completion, guided review exploration. |
| **Resource Manager** | Staffing Director, Department Lead | Resource profiles, capacity calendars, skill management, team allocations, time-off scheduling. |
| **PMO Admin** | Enterprise Governance Lead, Auditor | Metric plans, risk/benefit policies, saved command-center views, compliance review, assessment scoring reviews. |
| **Viewer** | Stakeholder, Executive Observer | Read-only access to authorized projects, completed assessment summaries, and portfolio dashboards. |
| **Auditor** | Independent Reviewer, Compliance Officer | Read-only inspection of immutable audit logs, document retention holds, and verification receipts. |

---

## 4. Actual Verified Technology Stack

The platform is implemented strictly using locked, audited dependencies:

### Backend
- **Language & Runtime:** Python 3.12 (pinned in `pyproject.toml`)
- **Web Framework:** FastAPI `0.142.2` with Starlette and Uvicorn `0.54.0`
- **Database ORM & Driver:** SQLAlchemy `2.0.54` (asynchronous engine) with `asyncpg 0.31.0`
- **Database Migrations:** Alembic `1.20.0`
- **Configuration & Validation:** Pydantic `2.15.0` with Pydantic-Settings
- **Background Jobs & Message Broker:** Celery `5.6.3` with Redis `6.4.0`
- **Security & Cryptography:** `bcrypt 5.0.0` (passwords), `pyjwt 2.15.0` (HS256 tokens), `secrets`
- **Document & Data Processing:** `pypdf 6.21.4`, `pandas 3.1.0`, `scikit-learn 1.9.1`

> [!IMPORTANT]
> **Actual vs. Assumed Stack Note:**  
> While high-level documentation might mention LangChain, the actual codebase **does not use LangChain**. The AI architecture is implemented with pure Python, `httpx 0.28.1`, custom bounded graph planners (`modules/agents/planner.py`), deterministic baseline algorithms (`modules/agents/engine.py`), and native provider adapters (`modules/ai/adapters.py`). This prevents heavy unvetted dependency graphs and guarantees strict JSON schema adherence.

### Frontend
- **Framework:** Next.js `16.4.2` (App Router, Server & Client Components)
- **UI Library:** React `19.3.0`
- **Language:** TypeScript `5.9.3`
- **Styling:** Tailwind CSS `4.3.3` with CSS Custom Properties and responsive design
- **Contracts:** `@ppm/contracts` (auto-generated from FastAPI OpenAPI schema via `openapi-typescript 7.13.0`)
- **Theme:** Dual-mode light/dark system (`ppm-theme` with CSS variables)

### Storage & Security Infrastructure
- **Relational Database:** PostgreSQL 18 (image `postgres:18` pinned by SHA256 digest)
- **Cache & Message Broker:** Redis 8 (image `redis:8` pinned by SHA256 digest)
- **Malware Scanner:** ClamAV 1.4 daemon (image `clamav/clamav:1.4` for private document uploads)
- **Object Storage:** Local filesystem storage abstraction (`LocalObjectStore`) with SHA-256 byte verification and signed 60-second download tickets.

---

## 5. High-Level Architecture Overview

```mermaid
flowchart TD
    subgraph Client ["Frontend Layer (Next.js 16 / React 19)"]
        Browser["Next.js Web Client (:3000)"]
        Shell["App Shell & Navigation"]
        Views["Domain Views (Assessments, Projects, AI, ML)"]
        Browser --> Shell --> Views
    end

    subgraph API ["Backend API Layer (FastAPI / Python 3.12)"]
        FastAPIEntry["FastAPI Application (:8000)"]
        MW["Security Middleware (CSRF, Origin, Request ID, Body Limits)"]
        Auth["Authentication & Principal (JWT, Sessions, RLS Context)"]
        Routers["13 Thin HTTP Routers"]
        Operations["Feature Services & Operations"]
        
        FastAPIEntry --> MW --> Auth --> Routers --> Operations
    end

    subgraph Data ["Data & Storage Layer"]
        Postgres[("PostgreSQL 18\nSchema 0020 / RLS Enabled")]
        RedisCache[("Redis 8\nBroker & Rate Limiting")]
        ObjStore[("Local Object Store\nSHA256 Verified")]
    end

    subgraph AsyncWorker ["Background Tasks (Celery / Redis)"]
        CeleryWorker["Celery Worker (ppm_worker)"]
        CeleryBeat["Celery Beat (Scheduler)"]
        JobDispatch["Durable Jobs / Ingestion / OCR / Outbox"]
        CeleryBeat --> CeleryWorker --> JobDispatch
    end

    subgraph External ["External & Intelligence Layer"]
        ClamAV["ClamAV Scanner (:3310)"]
        LLMProviders["Native AI Adapters\n(Gemini Free-Tier, Puter, Groq, Ollama)"]
    end

    Views -->|HTTPS / REST / SSE| FastAPIEntry
    Operations --> Postgres
    Operations --> RedisCache
    Operations --> ObjStore
    Operations --> ClamAV
    Operations --> LLMProviders
    JobDispatch --> Postgres
    JobDispatch --> ObjStore
    JobDispatch --> LLMProviders
```

---

## 6. Current Project Maturity & Boundaries

As of November 2026:
- **Core Operations (Sprints 00–08.1):** Fully implemented, verified, and operational (Identity, Tenancy, Portfolio, Projects, Capacity, Assessments, Command Center, Durable Jobs).
- **Document Intelligence (Sprint 09):** Fully implemented and verified (PDF/DOCX/image OCR, ClamAV scanning, keyword retrieval, retention policies).
- **AI Gateway & Specialists (Sprints 10–11):** Bounded Gemini free-tier smoke verified, 9 specialist roles implemented with canonical deterministic fallbacks.
- **ML Baselines (Sprint 12):** Deterministic history/datasets, reproducible CPU split pipelines, and baseline evaluation verified.
- **API Selection Pilot (Sprint 12.1):** Research pilot on live cloud models completed and closed; PR #8 merged.
- **Model Registry (Sprint 13 / PPM-13-001):** Disabled model registry and eligibility rules implemented and verified in isolated test suite; models remain hard-disabled.
- **AI Quality Gate AT17:** Remains **BLOCKED** pending independent human evaluation of benchmark held-out sets.

---

## 7. Master Documentation Sitemap

For in-depth architectural and operational guides, consult:
- Master Index: [01-documentation-index.md](01-documentation-index.md)
- Complete Sprint History: [02-sprint-history.md](02-sprint-history.md)
- Current State Snapshot: [03-current-project-status.md](03-current-project-status.md)
- System Architecture: [04-system-architecture.md](04-system-architecture.md)
- Master Learning Guide: [AI-PPM MASTER LEARNING GUIDE.md](../AI-PPM%20MASTER%20LEARNING%20GUIDE.md)
