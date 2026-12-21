# Architecture Decision Records (ADRs) Index

**Document ID:** `DOC-18`  
**Classification:** Architectural Governance  
**Directory:** `docs/architecture/adr/`  
**Total Active ADRs:** 21 Records + Index  

---

## 1. Overview of Architecture Decision Records

Architecture Decision Records (ADRs) capture critical architectural decisions made throughout the lifecycle of the AI-PPM Platform. These decisions represent deliberate engineering trade-offs and must not be reversed without formal architectural review.

---

## 2. Active ADR Register

| ADR # | File Link | Title | Core Architectural Decision |
| --- | --- | --- | --- |
| **001** | [001-runtime-and-boundaries.md](../architecture/adr/001-runtime-and-boundaries.md) | Runtime and Boundaries | Pinned Python 3.12, FastAPI, and Next.js as foundation; bounded containerized services. |
| **002** | [002-identity-and-tenancy.md](../architecture/adr/002-identity-and-tenancy.md) | Identity and Tenancy | PostgreSQL Row-Level Security (RLS) and transaction-local `set_config` context. |
| **003** | [003-authority-and-projections.md](../architecture/adr/003-authority-and-projections.md) | Authority and Projections | Polymorphic typed-record registry (`ppm_records`) with optimistic locking (`revision`). |
| **004** | [004-jobs-and-events.md](../architecture/adr/004-jobs-and-events.md) | Jobs and Events | Transactional outbox pattern with Celery worker and generation-fenced leases. |
| **005** | [005-ai-and-model-governance.md](../architecture/adr/005-ai-and-model-governance.md) | AI and Model Governance | Zero-spend policy ($0.00 default), strict JSON output schemas, and deterministic baseline fallbacks. |
| **006** | [006-deployment.md](../architecture/adr/006-deployment.md) | Deployment Strategy | Multi-container Docker Compose with isolated networks and pinned image digests. |
| **007** | [007-sprint-01-runtime.md](../architecture/adr/007-sprint-01-runtime.md) | Sprint 01 Runtime | Foundation state singleton table, readiness probes, and storage abstraction. |
| **008** | [008-identity-implementation.md](../architecture/adr/008-identity-implementation.md) | Identity Implementation | Bcrypt password hashing (12 rounds), constant-time dummy comparisons, and JWT access tokens. |
| **009** | [009-enterprise-shell.md](../architecture/adr/009-enterprise-shell.md) | Enterprise Shell | Next.js App Router, accessible ARIA shell, and dual-theme (light/dark) styling. |
| **010** | [010-delivery-system-of-record.md](../architecture/adr/010-delivery-system-of-record.md) | Delivery System of Record | Delivery hierarchy, integer revision locking, and append-only audit trail. |
| **011** | [011-resource-capacity.md](../architecture/adr/011-resource-capacity.md) | Resource Capacity & Privacy | Working-day calendar math, allocation caps, and sensitive actual-effort access gate. |
| **012** | [012-assessment-engine.md](../architecture/adr/012-assessment-engine.md) | Assessment Engine | Dynamic framework builder, immutable published snapshots, and independent reviewer separation. |
| **013** | [013-command-center.md](../architecture/adr/013-command-center.md) | Command Center | Portfolio health metrics, explainable formulas (explicit "Unknown"), and source fact lineage. |
| **014** | [014-durable-ingestion.md](../architecture/adr/014-durable-ingestion.md) | Durable Ingestion | Asynchronous outbox dispatching, Celery worker recovery, and connector authority review. |
| **015** | [015-document-sources.md](../architecture/adr/015-document-sources.md) | Document Sources & OCR | ClamAV antivirus quarantine, Tesseract OCR for scanned PDFs, signed 60s download tickets. |
| **016** | [016-budgeted-ai-runtime.md](../architecture/adr/016-budgeted-ai-runtime.md) | Budgeted AI Runtime | Cryptographic execution permits, spend caps, and token limits (max 512 tokens). |
| **017** | [017-specialists-and-human-review.md](../architecture/adr/017-specialists-and-human-review.md) | Specialists & Human Review | 9 read-only specialist roles, bounded task graphs, and independent human review decisions. |
| **018** | [018-limited-guided-review.md](../architecture/adr/018-limited-guided-review.md) | Limited Guided Review | Model selects observation IDs; Python generates and renders all displayed text. |
| **019** | [019-local-model-foundations.md](../architecture/adr/019-local-model-foundations.md) | Local Model Foundations | Temporal point-in-time train/test splitting; zero leakage across historical delivery datasets. |
| **020** | [020-financial-selection-pilot.md](../architecture/adr/020-financial-selection-pilot.md) | Financial Selection Pilot | Research protocol for live model observation selection under 12/12 automated assertions. |
| **021** | [021-disabled-model-eligibility.md](../architecture/adr/021-disabled-model-eligibility.md) | Disabled Model Eligibility | In-database model registry with hard-disabled serving state (Sprint 13 / PPM-13-001). |
