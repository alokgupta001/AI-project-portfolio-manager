# AI-PPM Database Architecture & Schema Design

**Document ID:** `DOC-07`  
**Classification:** Database Engineering & Schema Reference  
**Engine:** PostgreSQL 18  
**ORM:** SQLAlchemy 2.0.54 (Async Engine with `asyncpg 0.31.0`)  
**Migration Tool:** Alembic 1.20.0  
**Current Normal Schema:** `0020_guided_cloud_timeout`  
**Optional Tested Schema:** `0021_model_registry` (tested in disposable `ppm_test`)

---

## 1. Database Architecture & Multi-Tenancy Design

The AI-PPM database schema is engineered for enterprise security, multi-tenant data isolation, and auditability:

1. **PostgreSQL Row-Level Security (RLS):**
   Every tenant-scoped table enforces Row-Level Security:
   ```sql
   ALTER TABLE ppm_projects ENABLE ROW LEVEL SECURITY;
   CREATE POLICY tenant_isolation_policy ON ppm_projects
       USING (organization_id = NULLIF(current_setting('ppm.organization_id', true), '')::uuid);
   ```
2. **Transaction-Local Isolation Context:**
   The application sets transaction-scoped session parameters during authentication:
   ```python
   await conn.execute(
       sa.text(
           "SELECT set_config('ppm.user_id', :u, true), "
           "set_config('ppm.organization_id', :o, true), "
           "set_config('ppm.role', :r, true)"
       ),
       {"u": str(user_id), "o": str(org_id), "r": role},
   )
   ```
   The `true` parameter guarantees that parameters are automatically cleared upon connection commit or rollback, preventing tenant leakage in pooled connections.
3. **Composite Foreign Keys for Cross-Tenant Prevention:**
   Relationships between tenant tables enforce composite foreign keys containing `(organization_id, id)`. This guarantees that a record in Tenant A can never reference an entity in Tenant B, even if an attacker guesses a foreign UUID.

---

## 2. Table Categorization & Entity-Relationship Model

The database comprises **86 SQLAlchemy metadata tables** grouped into 12 functional domains:

```mermaid
erDiagram
    organizations ||--o{ memberships : has
    organizations ||--o{ ppm_portfolios : owns
    organizations ||--o{ ppm_projects : contains
    organizations ||--o{ source_documents : stores
    organizations ||--o{ ppm_frameworks : authors
    organizations ||--o{ ppm_resources : employs

    users ||--o{ memberships : holds
    users ||--o{ sessions : authenticates

    ppm_portfolios ||--o{ ppm_projects : groups
    ppm_projects ||--o{ ppm_milestones : tracks
    ppm_projects ||--o{ ppm_risks : monitors
    ppm_projects ||--o{ ppm_allocations : assigns
    ppm_projects ||--o{ ppm_assessments : evaluates

    ppm_resources ||--o{ ppm_allocations : allocated
    ppm_resources ||--o{ ppm_resource_calendars : uses

    ppm_frameworks ||--o{ ppm_framework_versions : publishes
    ppm_framework_versions ||--o{ ppm_framework_questions : defines
    ppm_framework_questions ||--o{ ppm_framework_rubrics : grades
    ppm_assessments ||--o{ ppm_assessment_answers : contains
    ppm_assessments ||--o{ ppm_assessment_evidence : attaches

    source_documents ||--o{ source_versions : versions
    source_versions ||--o{ source_chunks : chunks
    source_versions ||--o{ source_evidence_links : links

    ai_runs ||--o{ agent_tasks : decomposes
    agent_tasks ||--o{ agent_sections : executes
    agent_tasks ||--o{ agent_reviews : reviews
```

### Table Count by Domain

| Domain | Table Count | Primary Entities |
| --- | --- | --- |
| **Foundation & Identity** | 8 | `foundation_state`, `organizations`, `users`, `memberships`, `sessions`, `invitations`, `identity_challenges`, `account_mail_deliveries` |
| **Delivery & Projects** | 12 | `ppm_portfolios`, `ppm_programs`, `ppm_projects`, `ppm_milestones`, `ppm_risks`, `ppm_issues`, `ppm_dependencies`, `ppm_records`, `ppm_record_audit`, `ppm_idempotency_keys` |
| **Capacity & Resources** | 11 | `ppm_resources`, `ppm_resource_calendars`, `ppm_teams`, `ppm_skills`, `ppm_allocations`, `ppm_time_off`, `ppm_resource_access`, `ppm_effort`, `ppm_capacity_snapshots` |
| **Assessments** | 10 | `ppm_frameworks`, `ppm_framework_versions`, `ppm_framework_questions`, `ppm_framework_rubrics`, `ppm_assessments`, `ppm_assessment_answers`, `ppm_assessment_evidence`, `ppm_assessment_reviews`, `ppm_assessment_scores`, `ppm_assessment_grants` |
| **Command Center** | 6 | `ppm_command_snapshots`, `ppm_metric_plans`, `ppm_risk_plans`, `ppm_benefit_plans`, `ppm_saved_views`, `ppm_sprint_points` |
| **Documents & Retention** | 7 | `source_documents`, `source_versions`, `source_chunks`, `source_evidence_links`, `source_retention_holds`, `source_retention_policies`, `source_processing_jobs` |
| **Integrations & Jobs** | 8 | `ppm_integrations`, `ppm_connectors`, `ppm_connector_principals`, `ppm_connector_conflicts`, `ppm_durable_jobs`, `ppm_outbox`, `ppm_events`, `ppm_provenance` |
| **AI Gateway & Usage** | 7 | `ai_runs`, `ai_attempts`, `ai_usage`, `ai_embeddings`, `ai_source_index`, `ai_answers`, `guided_grants` |
| **Agent Runtime** | 5 | `agent_analyses`, `agent_reviews`, `agent_tasks`, `agent_sections`, `agent_task_runs` |
| **Selection Research** | 3 | `selection_pilot_runs`, `selection_pilot_labels`, `selection_pilot_lineage` |
| **ML & Model Registry** | 6 | `ml_histories`, `ml_datasets`, `ml_runs`, `ml_model_registry`*, `ml_model_evidence`*, `ml_model_audit`* (*Migration 0021) |
| **Workspace & Receipts** | 3 | `notification_preferences`, `notification_receipts`, `workspace_searches` |

---

## 3. Alembic Database Migration History

The schema is versioned sequentially using Alembic migrations in `services/api/migrations/versions/`:

| Revision | File | Description | Impact |
| --- | --- | --- | --- |
| `0001` | `0001_foundation.py` | Singleton foundation state | `foundation_state` table with instance UUID. |
| `0002` | `0002_identity.py` | Identity & tenant isolation | Organizations, users, memberships, sessions, challenges, RLS. |
| `0003` | `0003_delivery.py` | Delivery & portfolio hierarchy | Portfolios, projects, records, append-only audit, idempotency. |
| `0004` | `0004_capacity.py` | Workforce & resource capacity | 11 capacity tables, working-day calendars, private effort. |
| `0005` | `0005_assessment.py` | Assessment engine & rubrics | Dynamic frameworks, immutable version snapshots, scoring. |
| `0006` | `0006_command_center.py` | Command center snapshots | Executive portfolio views, metric plans, saved views. |
| `0007` | `0007_durable_jobs.py` | Durable jobs & integrations | Transactional outbox, durable jobs, connector authority. |
| `0008` | `0008_pilot_completion.py` | Pilot completion updates | Workspace receipts and search indexing. |
| `0009` | `0009_account_repair.py` | Account repair & verification | Email challenge enhancements and token expiry safeguards. |
| `0010` | `0010_account_authority.py` | Account authority & mail outbox | Account mail delivery queue and SMTP tracking. |
| `0011` | `0011_document_sources.py` | Document library & OCR | Source documents, versions, chunks, retention holds. |
| `0012` | `0012_ai_runtime.py` | Shared AI runtime | AI runs, attempt logs, token usage, 256-dim embeddings. |
| `0013` | `0013_specialist_reviews.py` | Specialist agent review tables | Analysis findings and independent review decisions. |
| `0014` | `0014_specialist_reviewer.py` | Specialist review constraints | Reviewer assignment checks and revision locking. |
| `0015` | `0015_agent_task_runtime.py` | Agent task graph runtime | Persisted DAGs (`agent_tasks`, `agent_sections`). |
| `0016` | `0016_guided_project_access.py`| Guided project access grants | Project-level guided review permissions (`guided_grants`). |
| `0017` | `0017_local_ml_foundations.py` | Machine learning foundations | Historical delivery datasets, CPU baseline run tracking. |
| `0018` | `0018_csv_source_namespaces.py`| CSV source namespaces | Namespace isolation for CSV ingestion datasets. |
| `0019` | `0019_selection_pilot.py` | Financial selection pilot | Research protocol runs, label reviews, and audit logs. |
| `0020` | `0020_guided_cloud_timeout.py` | Guided cloud timeout (60s) | **Current Normal Applied Head**. Forward-only timeout column. |
| `0021` | `0021_model_registry.py` | In-database model registry | **Optional / Tested Only**. Model registry, evidence, and audit. |

---

## 4. Concurrency, Revisions & Data Deletion Rules

1. **Optimistic Locking via Integer Revision:**
   - Any mutable record contains an integer `revision` field (starts at 1).
   - Writes require the client to supply the expected revision.
   - Updates use conditional SQL:
     ```sql
     UPDATE ppm_projects SET name = :name, revision = revision + 1
     WHERE id = :id AND revision = :expected_revision AND organization_id = :org_id;
     ```
   - If row count is 0, the server aborts with HTTP 412 (Precondition Failed) or 428 (Precondition Required).
2. **Soft Deletion & Tombstones:**
   - Deleting a document or project marks it deleted (`deleted_at = now()`).
   - Active queries filter `WHERE deleted_at IS NULL`.
   - Purge operations remove associated versions and OCR chunks from disk while retaining audit tombstones for compliance.
3. **Immutable Published Snapshots:**
   - Published assessment frameworks and command-center snapshots are frozen permanently in JSONB columns. Future updates never modify historical assessment answers or scores.
