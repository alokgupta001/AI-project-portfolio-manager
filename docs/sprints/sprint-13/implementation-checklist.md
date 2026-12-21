# Sprint 13 Implementation Checklist

**Document ID:** `CHECKLIST-13`  
**Classification:** Agile Engineering Task Checklist  
**Sprint:** Sprint 13  

---

## 1. Database & Migrations
- [ ] Review uncommitted migration `services/api/migrations/versions/0021_model_registry.py`.
- [ ] Create migration `0022_inference_feedback.py` for `ml_inferences` and `ml_ground_truth`.
- [ ] Apply migration upgrades to disposable test database (`ppm_test`).
- [ ] Verify rollback down to `0020_guided_cloud_timeout` on test database without data residue.
- [ ] Verify foreign keys: all reference composite `(organization_id, id)`.
- [ ] Enable PostgreSQL RLS on all new tables and attach tenant isolation policies.

---

## 2. Backend Engineering (`services/api/ppm_api/modules/ml/`)
- [ ] Add SQLAlchemy model definitions to `tables.py` for inferences and feedback.
- [ ] Register new tables in `services/api/ppm_api/shared/table_registry.py`.
- [ ] Define Pydantic request/response schemas in `schemas.py`:
  - `InferenceLogRequest`, `InferenceLogResponse`
  - `GroundTruthFeedbackRequest`, `GroundTruthFeedbackResponse`
  - `ModelEvaluationSummary`
- [ ] Implement domain operations in `service.py`:
  - `log_inference(p: Principal, payload: ...)`
  - `record_feedback(p: Principal, payload: ...)`
  - `get_model_drift_metrics(p: Principal, model_id: UUID)`
- [ ] Add thin route handlers in `router.py`.
- [ ] Update `SCHEMA_REVISION` in `services/api/ppm_api/schemas.py`.

---

## 3. Contracts & Code Generation
- [ ] Export OpenAPI schema via `python scripts/export_openapi.py`.
- [ ] Run `npm run contracts:generate`.
- [ ] Run `npm run contracts:check` to ensure 0 drift.

---

## 4. Frontend Engineering (`apps/web/`)
- [ ] Create Model Registry view at `apps/web/app/ml/registry/page.tsx`.
- [ ] Implement `ModelRegistryTable` component in `apps/web/components/ml.tsx`.
- [ ] Add status badges (`ELIGIBLE`, `BLOCKED`, `RETIRED`).
- [ ] Implement `EvaluationCard` displaying MAE, $R^2$, and training dataset lineage.
- [ ] Implement `GroundTruthForm` for recording actual project completion metrics.
- [ ] Verify responsive layout across Desktop (1440px), Tablet (768px), and Mobile (360px).
- [ ] Verify dual-theme support (Light and Dark).

---

## 5. Testing & Verification
- [ ] Write backend unit tests in `tests/test_model_registry.py`.
- [ ] Write integration tests in `tests/test_inference_history.py`.
- [ ] Test negative security cases (cross-tenant inference reading blocked).
- [ ] Run `npm run check:static` (lint, format, types).
- [ ] Run `npm run check` (offline test suite).
- [ ] Execute Playwright browser verification on `/ml/registry`.
- [ ] Update documentation and produce honest sprint completion report.
