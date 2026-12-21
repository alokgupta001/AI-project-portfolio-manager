# AI-PPM Backend Architecture & Service Guide

**Document ID:** `DOC-05`  
**Classification:** Backend Engineering Reference  
**Framework:** FastAPI 0.142.2 on Python 3.12  
**Path:** `services/api/ppm_api/`  
**Worker Path:** `services/worker/ppm_worker/`  

---

## 1. Backend Design Philosophy & Organization

The backend was refactored across 32 sequential structural cleanup steps (completed 10 November 2026) to achieve clean separation of concerns:

1. **Thin HTTP Adapters:** All 129 feature route handlers do not contain business logic or raw SQL queries. They parse HTTP parameters, unpack the session `Principal`, and delegate immediately to operations functions.
2. **Operations & Service Layer:** Pure business logic functions receive explicit typed arguments and `Principal.conn`. They handle entity validation, state machines, and calculations.
3. **Shared Foundation (`ppm_api/shared`):** Shared database metadata, record primitives, and polymorphic table constructors prevent circular dependencies between domain modules.
4. **Standard Error Envelopes:** All errors (HTTP, domain, validation) are formatted through `ppm_api.main.error_response` with correlation `request_id`.

---

## 2. Directory Layout & Module Responsibilities

The API source is organized under `services/api/ppm_api/`:

```
services/api/ppm_api/
├── config.py              # Pydantic Settings & environment validation
├── database.py            # SQLAlchemy async engine & FoundationState model
├── errors.py              # DomainError exceptions
├── main.py                # FastAPI app factory, middleware, probes
├── schemas.py             # Global schemas (ErrorResponse, Health, Ready)
├── storage.py             # LocalObjectStore filesystem abstraction
├── shared/                # Shared table registry & record schemas
│   ├── record_schemas.py  # Money, currency, record primitives
│   ├── table_base.py      # Declarative Base & typed-record constructor
│   └── table_registry.py  # Eager registration of all feature tables
└── modules/               # 12 Cohesive Feature Packages
    ├── identity/          # Accounts, sessions, membership, auth, mail
    ├── delivery/          # Portfolios, projects, records, audit, revisions
    ├── capacity/          # Workforce, calendars, availability, allocations
    ├── assessments/       # Frameworks, assignments, scoring, evidence
    ├── command/           # Dashboards, metrics, snapshots, saved views
    ├── documents/         # Uploads, OCR, parser, retention, downloads
    ├── integrations/      # Connectors, durable jobs, outbox, SSE streams
    ├── ai/                # Gateway, policy, adapters, retrieval, budgets
    ├── agents/            # 9 specialists, baseline engine, graphs, reviews
    ├── selection/         # Financial-selection fixture pilot research
    ├── ml/                # Datasets, leakage checks, baselines, registry
    └── workspace/         # Personal My Work feed, search, preferences
```

---

## 3. The 12 Domain Feature Modules in Detail

### 1. `identity` (`modules/identity/`)
- **Owns:** User registration, bcrypt password hashing, login sessions, organization membership, invitations, account mail delivery.
- **Key Files:** `service.py` (authentication context & Principal), `router.py`, `mail.py` (SMTP & local mailbox), `tables.py`, `schemas.py`.
- **Security Invariant:** `set_config('ppm.organization_id', ..., true)` is executed on every authenticated connection checkout.

### 2. `delivery` (`modules/delivery/`)
- **Owns:** Portfolio, program, project, milestone, risk, issue, and dependency records.
- **Key Files:** `service.py`, `metrics.py` (budget & alignment math), `tables.py`, `schemas.py`.
- **Concurrency Invariant:** Requires integer `revision` checks on all updates; logs every change to `ppm_record_audit`.

### 3. `capacity` (`modules/capacity/`)
- **Owns:** Resource profiles, working-day calendars, skills, team allocations, time off.
- **Key Files:** `service.py` (weekly/daily capacity aggregation), `tables.py`, `schemas.py`.
- **Privacy Invariant:** Actual logged effort (`ppm_effort`) is restricted by a dedicated sensitive-access policy.

### 4. `assessments` (`modules/assessments/`)
- **Owns:** Maturity framework builder, immutable published snapshots, assessment lifecycle, weighted scoring, private evidence.
- **Key Files:** `frameworks.py`, `scoring.py` (pure weighted math), `evidence.py` (attachment quarantine/release), `access.py`, `service.py`.
- **Separation Invariant:** Respondent and Reviewer must be different active members.

### 5. `command` (`modules/command/`)
- **Owns:** Portfolio command center views (Executive, Financial, Schedule, Quality), explainable metric formulas, frozen snapshots.
- **Key Files:** `service.py` (source assembly), `record_schemas.py` (metric plans & saved views), `schemas.py`, `tables.py`.
- **Arithmetic Invariant:** Missing metrics produce explicit `"Unknown"` states, never misleading zeros.

### 6. `documents` (`modules/documents/`)
- **Owns:** Versioned file library, malware scanning, text extraction, OCR, chunk locations, retention holds.
- **Key Files:** `files.py` (upload/download), `parser.py` (Tesseract OCR & pypdf), `lifecycle.py` (holds/purges), `worker.py` (job processor).
- **Integrity Invariant:** Source files require SHA-256 validation; downloads require signed 60-second tickets.

### 7. `integrations` (`modules/integrations/`)
- **Owns:** External connectors (Jira, GitHub), transactional outbox, durable jobs, progress SSE streams.
- **Key Files:** `jobs.py` (durable execution lifecycle), `connectors.py` (authority & conflicts), `ingestion.py`, `limits.py` (ASGI body guard).
- **Reliability Invariant:** Generation leases fence worker concurrency and recover stalled jobs.

### 8. `ai` (`modules/ai/`)
- **Owns:** Shared AI gateway, operator model policies, spend budgets, native provider transports, retrieval quote validation.
- **Key Files:** `adapters.py` (native HTTP clients), `registry.py` (policy parsing), `retrieval.py` (character span citation), `model_router.py`.
- **Governance Invariant:** Hard $0 default spend cap; strict JSON schema validation on all provider outputs.

### 9. `agents` (`modules/agents/`)
- **Owns:** 9 read-only specialist roles, bounded task graph execution, deterministic baselines, independent review.
- **Key Files:** `registry.py` (9 roles), `engine.py` (pure Python baselines), `planner.py` (DAG builder), `guided_review.py`, `critique.py`.
- **Safety Invariant:** All specialist inputs are treated as untrusted data; models select IDs, Python renders words.

### 10. `selection` (`modules/selection/`)
- **Owns:** Bounded financial-selection fixture research protocol and label reviews (Sprint 12.1 pilot).
- **Key Files:** `protocol.py`, `service.py`, `audit.py`, `tables.py`.

### 11. `ml` (`modules/ml/`)
- **Owns:** Historical project datasets, temporal train/test splitting, CPU baselines, model registry (PPM-13-001).
- **Key Files:** `pipeline.py` (leakage-free dataset builder), `eligibility.py` (qualification contracts), `registry.py` (in-DB model registry), `tables.py`.
- **Serving Invariant:** Models remain hard-disabled; no predictive serving switch is exposed.

### 12. `workspace` (`modules/workspace/`)
- **Owns:** Personal My Work dashboard, cross-project search, cohort comparison, notification preferences.
- **Key Files:** `service.py`, `tables.py`, `schemas.py`.

---

## 4. Asynchronous Background Worker Architecture

Background execution is powered by **Celery** with **Redis** as broker and result store (`services/worker/ppm_worker/app.py`):

```mermaid
flowchart LR
    subgraph CeleryProcess ["Celery Worker & Beat"]
        Beat["Celery Beat\n(reconcile-durable-jobs every 10s)"]
        Dispatcher["pipeline.dispatch\n(polls public.ppm_due_jobs())"]
        Worker["pipeline.run\n(acks_late=True, reject_on_worker_lost=True)"]
        
        Beat --> Dispatcher
        Dispatcher -->|Enqueues Task| Worker
    end

    subgraph JobExecution ["Job Lifecycle Execution"]
        RunJob["integrations.jobs.run_job()"]
        DocJob["Document OCR & Parsing"]
        OutboxJob["Mail Outbox Delivery"]
        MLJob["ML Baseline Dataset Run"]
        
        Worker --> RunJob
        RunJob --> DocJob
        RunJob --> OutboxJob
        RunJob --> MLJob
    end
```

- **Database Connection Safety:** The worker instantiates its own async engine per task/event loop using `make_engine()`, ensuring engine instances are never shared across threads or event loops.
- **Fencing & Late Acknowledgment:** `pipeline.run` uses `acks_late=True` and `reject_on_worker_lost=True`. If a worker terminates abruptly, the message is requeued and another worker claims it.
