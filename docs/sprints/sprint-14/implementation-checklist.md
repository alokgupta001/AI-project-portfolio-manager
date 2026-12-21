# Sprint 14 Implementation Checklist

**Document ID:** `CHECKLIST-14`  
**Classification:** Agile Engineering Task Checklist  
**Sprint:** Sprint 14  

---

## 1. Backend Engineering
- [ ] Create `services/api/ppm_api/modules/ml/forecast.py` for model inference execution.
- [ ] Create `services/api/ppm_api/modules/ai/copilot.py` for query intent and multi-specialist routing.
- [ ] Define Pydantic request/response schemas:
  - `ProjectForecastRequest`, `ProjectForecastResponse`
  - `CopilotQueryRequest`, `CopilotQueryResponse`
  - `CitationReference`
- [ ] Implement endpoint `POST /api/v1/ml/forecasts` in `modules/ml/router.py`.
- [ ] Implement endpoint `POST /api/v1/ai/copilot` in `modules/ai/router.py`.
- [ ] Ensure automatic logging of every forecast to `ml_inferences`.

---

## 2. Contracts & Generation
- [ ] Export OpenAPI schema via `python scripts/export_openapi.py`.
- [ ] Generate TypeScript contracts via `npm run contracts:generate`.
- [ ] Verify contract synchronization with `npm run contracts:check`.

---

## 3. Frontend Engineering
- [ ] Build `CopilotDrawer` component in `apps/web/components/copilot.tsx`.
- [ ] Attach Copilot trigger button to global App Shell header.
- [ ] Implement collapsible citation chips displaying source document and excerpt.
- [ ] Implement `ForecastPill` component displaying delay probability on `/projects/[id]`.
- [ ] Implement feature contribution chart (top 3 risk drivers) in project header.
- [ ] Verify keyboard accessibility (`Ctrl+/` to open Copilot, `Escape` to close).

---

## 4. Testing & Verification
- [ ] Unit tests for feature vector extraction in `tests/test_predictive_forecast.py`.
- [ ] Unit tests for Copilot citation parsing in `tests/test_pmo_copilot.py`.
- [ ] Negative prompt injection test (verify untrusted data prompts are not followed).
- [ ] Run `npm run check:static`.
- [ ] Run `npm run check`.
- [ ] Execute Playwright browser walkthrough for Copilot interaction.
