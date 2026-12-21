# Sprint 13 Plan — In-Database Model Registry, Feedback Store & Qualified Forecast Serving

**Sprint ID:** `SPRINT-13`  
**Target Duration:** Standard 2-Week Engineering Sprint  
**Context:** Sprint 12.1 merged to `main` at `81b08e8`; PPM-13-001 disabled registry slice verified in disposable tests.  
**Normal Database Schema:** Moving from `0020_guided_cloud_timeout` to `0021_model_registry`.  

---

## 1. Business & Technical Objectives

### Business Objective
Prevent unvalidated machine learning and large language models from providing misleading schedule or budget forecasts to executive leadership. Ensure every predictive model or specialist recommendation is formally qualified against registered benchmarks, tracks prediction lineage, logs ground-truth outcomes, and displays confidence intervals.

### Technical Objective
1. Complete remaining Sprint 13 work packages:
   - `PPM-13-002`: Inference history, prediction logging, and ground-truth feedback store.
   - `PPM-13-003`: Model registry UI, performance evaluation cards, and private drift dashboards.
2. Formally promote migration `0021_model_registry.py` to normal schema.
3. Establish operational qualification gates to benchmark model eligibility without ungrounded live model serving.

---

## 2. Problems Solved & Value Proposition

- **Eliminates Black-Box Forecasts:** Every forecast is tied to a specific model version, feature pipeline hash, training dataset snapshot, and evaluation card.
- **Enforces Safety & Rollback:** Blocked models cannot be promoted. If a model experiences drift or accuracy degradation, it can be retired immediately via an audited API call.
- **Ground-Truth Tracking:** Provides a closed-loop system where historical predictions are compared with actual project completion dates to measure true error.

---

## 3. Scope & Boundaries

### In Scope
- Promotion of migration `0021_model_registry.py` (adds `ml_model_registry`, `ml_model_evidence`, `ml_model_audit`).
- Implementation of `PPM-13-002` (Inference history table `ml_inferences` and feedback table `ml_ground_truth`).
- Implementation of `PPM-13-003` (Frontend views under `apps/web/app/ml/registry/`).
- API endpoints for inference recording, feedback submission, and drift evaluation.
- Regression testing covering tenant isolation, RLS, and negative eligibility checks.

### Out of Scope
- Unlocking Gate AT17 without human review sign-off.
- Live automatic cloud model serving without explicit operator promotion.
- Live connector credential provisioning (Jira / GitHub).

---

## 4. Impact Analysis & File Changes

| Layer | Impacted Files | Description of Changes |
| --- | --- | --- |
| **Database** | `services/api/migrations/versions/0021_model_registry.py`<br>`services/api/migrations/versions/0022_inference_feedback.py` | Model registry tables + new inference logging and ground-truth feedback tables with RLS. |
| **Backend** | `services/api/ppm_api/modules/ml/` (`tables.py`, `schemas.py`, `service.py`, `router.py`, `registry.py`, `eligibility.py`) | Add inference recording, feedback ingestion, and evaluation calculation. |
| **Backend** | `services/api/ppm_api/schemas.py` | Update `SCHEMA_REVISION` to `0021_model_registry`. |
| **Contracts** | `packages/contracts/openapi.json`<br>`packages/contracts/src/schema.d.ts` | Expose new registry and inference endpoints to frontend. |
| **Frontend** | `apps/web/app/ml/page.tsx`<br>`apps/web/components/ml.tsx`<br>`apps/web/app/ml/registry/` | Add model registry tab, eligibility badges, evaluation cards, and feedback forms. |
| **Tests** | `tests/test_model_registry.py`<br>`tests/test_inference_history.py` | Add unit and integration tests for inference capture, feedback, and drift. |

---

## 5. Step-by-Step Implementation Sequence

1. **Step 1: Database Migration Setup:**
   - Review migration 0021 and author migration 0022 for inference history and feedback.
   - Run isolated migration upgrade/downgrade checks on disposable `ppm_test`.
2. **Step 2: Backend Domain Operations:**
   - Implement `record_inference()` and `record_ground_truth()` in `modules/ml/service.py`.
   - Implement drift computation comparing predicted vs. actual outcomes.
3. **Step 3: API Routers & Contracts:**
   - Expose endpoints in `modules/ml/router.py`.
   - Run `npm run contracts:generate` and verify drift with `npm run contracts:check`.
4. **Step 4: Frontend UI Components:**
   - Build Model Registry dashboard in `apps/web/components/ml.tsx`.
   - Display registered model versions, eligibility status (Eligible, Blocked, Retired), and evaluation metrics.
5. **Step 5: Testing & Verification:**
   - Run offline unit and integration tests.
   - Verify zero regression across all 587 backend tests.
   - Update documentation and handoff checkpoint.

---

## 6. Acceptance Criteria & Completion Conditions

1. **Schema Integrity:** Migration 0021/0022 applies cleanly; all tables enforce RLS and composite tenant foreign keys.
2. **Eligibility Enforcement:** Blocked models cannot serve predictions; calling an unpromoted model returns HTTP 403 / DomainError.
3. **Audit Trail:** Every promotion, retirement, or rollback attempt creates an append-only row in `ml_model_audit`.
4. **Feedback Logging:** Ground-truth actual delivery dates can be submitted and matched against prior predictions via correlation ID.
5. **Contract Synchronization:** OpenAPI JSON and TypeScript contracts match 100% without warnings.
6. **Passing Tests:** 100% passing test suite across `tests/test_model_registry.py` and existing test suites.
