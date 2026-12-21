# AI-PPM — PPM-13-001 Baseline Commit Plan

**Document ID:** `PPM-13-001-COMMIT-PLAN`  
**Execution Timestamp:** 2026-11-12T21:18:00+05:30  
**Current Branch:** `codex/ai-ppm-structure-cleanup`  
**Current HEAD:** `db566b9` (*"Finish reviewed browser fixes and restore broad review filters"*)  
**Git Working Tree Status:** Active Uncommitted (0 staged, 39 modified tracked files, 135 untracked files)  
**Status:** **AUDITED & VERIFIED — Awaiting Explicit User Approval Before Staging/Committing**

---

## 1. Commit Objectives & Scope

This commit establishes the **audited baseline for the Disabled Model Registry foundation (PPM-13-001)** under ADR 021.

### Key Deliverables in Scope
1. **Disabled Model Registry Core:** Versioned qualification contract (`eligibility.py`), immutable evidence and transition controls (`registry.py`), and optional forward migration (`0021_model_registry.py`).
2. **Schema Baseline Compatibility:** Preserves runtime compatibility on schema `0020_guided_cloud_timeout`; returns graceful `HTTP 503` if migration `0021` is not yet applied on target database.
3. **Contracts & DTOs:** Generated OpenAPI specifications and TypeScript contracts reflecting new registry endpoints.
4. **Deterministic Synthetic Test Suite:** 11 test functions (32 collected test items: 25 unit + 7 integration) asserting disabled model invariants, RLS policies, hash verification, and idempotency replays.
5. **Technical Documentation & Handoff:** ADR 021, ML contract updates, and verified handoff records.

---

## 2. Git Working-Tree Resolution & Repository State

### Working-Tree Audit Findings
- **Committed HEAD:** `db566b9` on branch `codex/ai-ppm-structure-cleanup`. None of the PPM-13-001 work is committed to HEAD.
- **Staging Index:** Completely clean (`git diff --cached --stat` returns 0 files, 0 insertions, 0 deletions).
- **Working Tree:** **NOT clean**. Contains 39 modified tracked files (3,200 insertions, 166 deletions) and untracked files.
- **Scope Breakdown of Working Tree:**
  - **Proposed Commit Slice (32 files):** Exactly 22 modified tracked files + 10 untracked files containing the complete, atomic PPM-13-001 implementation, tests, contracts, ADR 021, and primary handoffs.
  - **Excluded Tracked Modifications (17 files):** General repository documentation overhaul and historical sprint tracker updates (`docs/00-overview/`, `docs/02-sprint-history.md`, `docs/03-sprints/active/sprint-12.1/`, `docs/09-planning/`, `docs/10-reference/`, `docs/11-plain-language-sprint-reports/`, `docs/AI-PPM-MASTER-LEARNING-GUIDE.md`, etc.).
  - **Excluded Untracked Files (125 files):** `.agents/` workspace plugins, new guide chapters (`docs/01-` to `docs/17-`), sprint 13/14/15 plans, audit reports, and quarantined AT17 qualification benchmarks.

---

## 3. Verified 32-File Inclusion Inventory

Every file proposed for the PPM-13-001 baseline commit has been verified against disk existence, Git status, and feature relevance:

| # | File Path | Git Status | Size | PPM-13-001 Content | Requirement & Justification |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **A** | **Backend Code & Schemas (10 files)** | | | | |
| 1 | `services/api/ppm_api/main.py` | Modified Tracked | 12.8 KB | Optional 0021 migration support & route registration | Required: Application runtime entrypoint |
| 2 | `services/api/ppm_api/schemas.py` | Modified Tracked | 1.2 KB | Forward schema revision tuple update | Required: Database schema validation |
| 3 | `services/api/ppm_api/modules/ml/README.md` | Modified Tracked | 1.5 KB | Registry tables & state machine docs | Required: Backend module documentation |
| 4 | `services/api/ppm_api/modules/ml/pipeline.py` | Modified Tracked | 15.0 KB | Import & registry reference alignment | Required: ML pipeline consistency |
| 5 | `services/api/ppm_api/modules/ml/router.py` | Modified Tracked | 3.6 KB | `/registry` and `/registry/events` endpoints | Required: FastAPI HTTP routing |
| 6 | `services/api/ppm_api/modules/ml/schemas.py` | Modified Tracked | 7.1 KB | Pydantic DTOs for registry & qualification | Required: Request/response serialization |
| 7 | `services/api/ppm_api/modules/ml/tables.py` | Modified Tracked | 4.7 KB | SQLAlchemy models (`ml_registry`, heads, events) | Required: ORM schema mapping |
| 8 | `services/api/ppm_api/modules/ml/eligibility.py` | Untracked | 10.2 KB | Pure qualification contract & fail-closed logic | Required: Core qualification engine |
| 9 | `services/api/ppm_api/modules/ml/registry.py` | Untracked | 16.0 KB | Audited registry operations & state machine | Required: Core registry service |
| 10 | `services/api/migrations/versions/0021_model_registry.py` | Untracked | 5.5 KB | Forward Alembic migration with RLS & triggers | Required: Database schema definition |
| **B** | **Generated API Contracts (2 files)** | | | | |
| 11 | `packages/contracts/openapi.json` | Modified Tracked | 545.9 KB | OpenAPI specification for registry endpoints | Required: API contract integrity |
| 12 | `packages/contracts/src/schema.d.ts` | Modified Tracked | 342.5 KB | TypeScript types for registry contracts | Required: Frontend contract integrity |
| **C** | **Tests & Verification Evidence (6 files)** | | | | |
| 13 | `tests/test_model_registry.py` | Untracked | 28.2 KB | 11 test functions (32 collected test items) | Required: Test suite |
| 14 | `docs/verification/PPM-13-001.md` | Untracked | 6.7 KB | Verification report & evidence summary | Required: Audit trail |
| 15 | `docs/verification/PPM-13-001-check.log` | Untracked | 5.1 KB | Static checks and test execution logs | Required: Verification evidence |
| 16 | `docs/verification/PPM-13-001-follow-up.log` | Untracked | 1.0 KB | Follow-up check logs | Required: Verification evidence |
| 17 | `docs/verification/PPM-13-001-integration.log` | Untracked | 1.1 KB | Isolated integration test logs | Required: Verification evidence |
| 18 | `docs/verification/PPM-13-001-source-sha256.json` | Untracked | 1.8 KB | SHA-256 integrity digest of source files | Required: Integrity verification |
| **D** | **Architecture, ADR & Domain Contracts (9 files)** | | | | |
| 19 | `docs/architecture/adr/021-disabled-model-eligibility.md` | Untracked | 3.7 KB | Architectural Decision Record for registry | Required: Architectural record |
| 20 | `docs/architecture/adr/README.md` | Modified Tracked | 2.9 KB | Index entry linking ADR 021 | Required: Architecture index |
| 21 | `docs/contracts/ml.md` | Modified Tracked | 15.2 KB | Domain contract for ML module & registry | Required: Domain contract |
| 22 | `docs/contracts/metrics.md` | Modified Tracked | 12.1 KB | Domain contract referencing model status | Required: Domain contract |
| 23 | `docs/contracts/permissions.md` | Modified Tracked | 16.3 KB | Permissions contract for ML registry actions | Required: Security contract |
| 24 | `docs/01-architecture/18-api-contracts.md` | Modified Tracked | 78.1 KB | Architecture API contract documentation | Required: Architecture documentation |
| 25 | `docs/01-architecture/DATABASE-DICTIONARY.md` | Modified Tracked | 106.6 KB | Data dictionary for migration 0021 tables | Required: Database documentation |
| 26 | `docs/01-architecture/PROJECT_MAP.md` | Modified Tracked | 6.8 KB | Architecture mapping of ML files | Required: Project map |
| 27 | `docs/requirements/coverage.md` | Modified Tracked | 52.7 KB | Requirements traceability matrix | Required: Requirements traceability |
| **E** | **Handoff, Agent Rules & Changelog (5 files)** | | | | |
| 28 | `docs/handoffs/LATEST.md` | Modified Tracked | 91.3 KB | Authoritative sprint handoff record | Required: Sprint continuity |
| 29 | `ANTIGRAVITY.md` | Modified Tracked | 36.1 KB | Active sprint context & handoff pointer | Required: Agent operating context |
| 30 | `AGENTS.md` | Modified Tracked | 8.1 KB | Agent operating instructions & baseline | Required: Repository rulebook |
| 31 | `CHANGELOG.md` | Modified Tracked | 45.7 KB | Changelog record for PPM-13-001 | Required: Repository changelog |
| 32 | `docs/requirements/decisions-and-assumptions.md` | Modified Tracked | 11.0 KB | Decisions and assumptions for disabled models | Required: Requirements governance |

---

## 4. Test Count & Suite Analysis (`tests/test_model_registry.py`)

### Structural Analysis
- **Total Test Function Definitions:** **11**
- **Unit Test Functions:** **4**
  - `test_synthetic_state_machine_and_production_controls_stay_disabled` (1 test case)
  - `test_eligibility_failure_matrix` (17 parametrized test cases covering all failure reasons)
  - `test_version_change_invalidates_approval` (6 parametrized test cases covering hash changes)
  - `test_absent_self_revoked_and_stale_approval_and_integrity` (1 test case)
  - **Total Unit Test Items:** **25 test cases** (pure Python, zero I/O, runs in ~1.4s).
- **Integration Test Functions:** **7**
  - `test_registry_disabled_audit_replay_authorization_and_rls`
  - `test_insufficient_history_and_tampered_lineage`
  - `test_synthetic_disposable_atomic_promotion_rollback_and_concurrency`
  - `test_registry_forward_migration_preserves_all_prior_tables`
  - `test_queued_cached_binding_rechecks_withdrawal_session_and_revision`
  - `test_registry_audit_failure_rolls_back_state_and_event`
  - `test_optional_registry_migration_keeps_0020_ready`
  - **Total Integration Test Items:** **7 test cases** (async, requires PostgreSQL test database & `identity` fixture).
- **Total Collected Pytest Items:** **32 test items** (25 unit + 7 integration).

### Verification Results Across Environments
1. **Host Filtered Unit Run (`-m "not integration"`):**
   - Command: `.venv\Scripts\python.exe -m pytest -v -m "not integration" tests/test_model_registry.py`
   - Result: **25 passed, 7 deselected in 1.44s**.
2. **Host Full Test Run (`pytest tests/test_model_registry.py`):**
   - Command: `.venv\Scripts\python.exe -m pytest -v tests/test_model_registry.py`
   - Result: **25 passed, 7 errors in 2.55s**.
   - Explanation: The 7 errors occur at setup time (`_ ERROR at setup of test_...`) because the `identity` fixture requires test container database configuration (`PPM_DATABASE_URL`, `PPM_JWT_SECRET`, `PPM_REDIS_URL`, `PPM_STORAGE_ROOT`) which is only injected inside the isolated Docker test container.
3. **Isolated Test Container Run (Docker Compose / Linux CI):**
   - Environment: `ppm_test` disposable database via `docker compose --profile test run --rm test`
   - Result: **32 passed** (part of 97 passing tests recorded in `docs/verification/PPM-13-001-integration.log`).

---

## 5. Files Excluded from this Commit & Justifications

| File / Directory | Category | Reason for Exclusion |
| :--- | :--- | :--- |
| `docs/verification/at17-qualification/` | Quarantined AI Benchmark | Contains the 54 held-out quarantined quality cases and AT17 review packet. AT17 qualification is **BLOCKED**. Must remain strictly quarantined outside application commits. |
| `docs/03-sprints/active/sprint-13/` | Future Sprint Planning | Sprint 13 has not been authorized to start. PPM-13-002 and PPM-13-003 are not started. |
| `docs/09-planning/SPRINT_13_READINESS_PLAN.md` | Future Sprint Planning | Forward planning document; should be committed with Sprint 13 kickoff. |
| `.agents/` | Workspace Customization | Antigravity IDE rules, skills, and agent definitions belong to developer environment tooling. |
| `PROJECT_MASTER_CONTEXT.md` | Workspace Tooling | Session context priming file for Antigravity IDE. |
| `docs/SPRINT_INDEX.md`, `KNOWN_ISSUES.md`, `TECHNICAL_DECISIONS.md` | Workspace Tooling | IDE sprint continuity references created during environment optimization. |
| `docs/ANTIGRAVITY_*.md`, `POST_CONFIGURATION_*.md`, `PPM-13-001_INDEPENDENT_REVIEW.md`, `PPM-13-001_COMMIT_PLAN.md` | Audit Reports | Environment and review reports documenting setup and audit history. |
| `.vscode/settings.json`, `.vscode/extensions.json` | Local Editor Config | Local VS Code configuration; untracked/ignored per repo conventions. |
| General documentation refresh files (17 modified tracked files: `docs/00-overview/`, `docs/02-sprint-history.md`, `docs/03-sprints/active/sprint-12.1/`, `docs/09-planning/`, `docs/10-reference/`, `docs/11-plain-language-sprint-reports/`, `docs/AI-PPM-MASTER-LEARNING-GUIDE.md`, `scripts/documentation_inventory.py`; and untracked `docs/01-...` to `docs/17-...`, `docs/sprints/`, `docs/adr/`) | Documentation Overhaul | Unrelated broad documentation refreshes. Keeping them out preserves a clean, auditable, atomic PPM-13-001 commit. |

---

## 6. Dependency & Safety Analysis

- **Contracts Dependency:** `packages/contracts/src/schema.d.ts` and `openapi.json` depend directly on `services/api/ppm_api/modules/ml/schemas.py`. Both are included to ensure zero contract drift.
- **Migration & Table Dependency:** `services/api/migrations/versions/0021_model_registry.py` and `modules/ml/tables.py` share exact table and index schemas. Both are included.
- **Test Dependency:** `tests/test_model_registry.py` imports `modules/ml/eligibility.py`, `registry.py`, and `tables.py`. All are included.
- **Documentation Dependency:** `docs/contracts/ml.md` references ADR 021 and the disabled registry API. Both are included.
- **Invariants Verified:**
  1. `promotion_enabled: Literal[False] = False` hardcoded in `eligibility.py`.
  2. `_control_blockers() -> ["models_disabled"]` hardcoded in `registry.py`.
  3. Schema 0020 baseline remains unbroken; returns HTTP 503 if migration 0021 is unapplied.
  4. AT17 qualification benchmark remains quarantined.

---

## 7. Required Pre-Commit Verification Commands

Run these exact non-destructive commands prior to staging:

```powershell
# 1. Verify offline ML unit tests (25 passing tests):
.venv\Scripts\python.exe -m pytest -q --tb=short -m "not integration" tests/test_model_registry.py

# 2. Verify OpenAPI & TypeScript contracts match:
npm run contracts:check

# 3. Verify Python linting & formatting on changed ML files:
.venv\Scripts\ruff.exe check services/api/ppm_api/modules/ml services/api/ppm_api/main.py services/api/ppm_api/schemas.py
.venv\Scripts\ruff.exe format --check services/api/ppm_api/modules/ml services/api/ppm_api/main.py services/api/ppm_api/schemas.py

# 4. Verify Frontend TypeScript compilation:
npm run typecheck

# 5. Check Git whitespace warnings:
git -c safe.directory="c:/Users/alokg/OneDrive/Documents/Codex/enterprise-ppm" diff --check services/api/ packages/contracts/
```

---

## 8. Corrected Recommended Commit Message

```text
feat(ml): implement PPM-13-001 disabled model eligibility registry

Implement fail-closed model eligibility registry foundation under ADR 021.
Preserve schema 0020 runtime compatibility with optional 0021 forward migration.

- Add pure qualification contract, policies, and state machine in modules/ml/eligibility.py
- Add atomic audited registry operations, head control, and fencing in modules/ml/registry.py
- Add migration 0021_model_registry with RLS and column-restricted update grants
- Register ML registry HTTP routes in modules/ml/router.py
- Support optional 0021 alongside 0020 in main.py readiness probe with graceful 503 fallback
- Add 25 deterministic unit tests and 7 integration tests (32 test items across 11 test functions) in tests/test_model_registry.py
- Regenerate OpenAPI and TypeScript contracts
- Update ADR 021, ML contract, data dictionary, project map, and handoff checkpoints

Models remain strictly disabled in code. Model serving and inference remain unmounted.
AT17 model qualification remains BLOCKED pending independent human benchmark review.
```

---

## 9. Recommended PR Title and Description

### PR Title:
`feat(ml): implement PPM-13-001 disabled model eligibility registry`

### PR Description:
```markdown
## Summary
Implements the disabled model eligibility registry foundation for the ML module under ADR 021. This slice delivers the typed qualification contract, immutable evidence storage, and audited state-transition controls required before model promotion can ever occur.

## Key Invariants & Safety
- **Models Strictly Disabled:** Model serving and promotion are hardcoded to `False` in code. No API parameter, environment variable, or flag can enable model serving.
- **Schema 0020 Compatibility:** Existing normal and demo databases remain on schema `0020`. If migration `0021` is not applied, registry endpoints return a clean `HTTP 503` (*"registry_schema_unavailable"*).
- **Row-Level Security & Immutability:** Migration `0021` enables RLS on all 3 tables (`ml_registry`, `ml_registry_heads`, `ml_registry_events`). Evidence updates are denied; events are append-only.
- **AT17 Qualification Gate:** Genuine model qualification remains **BLOCKED**; held-out test cases remain quarantined.

## Validation
- Offline ML unit tests: 25 passed, 7 integration tests deselected in 1.44s.
- Isolated integration suite: 97 Linux passes (including 32 registry cases) in disposable `ppm_test`.
- Static checks: Contracts check, Ruff lint/format, and TypeScript typecheck all pass cleanly.
```

