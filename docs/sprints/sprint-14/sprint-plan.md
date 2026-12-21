# Sprint 14 Plan — Predictive Delivery Risk Models & PMO Copilot

**Sprint ID:** `SPRINT-14`  
**Target Duration:** Standard 2-Week Engineering Sprint  
**Context:** Builds directly on Sprint 13's qualified model registry and Sprint 10's evidence-grounded AI gateway.  
**Entry Prerequisites:** Sprint 13 completed with promoted model serving contract and inference history tables.  

---

## 1. Business & Technical Objectives

### Business Objective
Empower Project Managers and PMO Directors with reliable, early-warning predictions of project delivery delays and budget variances, paired with an interactive, natural-language PMO Copilot that can answer complex delivery questions citing verified project documentation.

### Technical Objective
1. Implement a predictive delivery risk service utilizing qualified scikit-learn models from the Sprint 13 registry.
2. Build an evidence-grounded PMO Copilot conversational interface that routes questions to relevant specialist agents and cites exact document passages.
3. Provide interactive risk explanation visualizations (feature importances) explaining why a project is forecasted to slip.

---

## 2. Scope & Boundaries

### In Scope
- Predictive milestone delivery date inference endpoint (`POST /api/v1/ml/forecasts`).
- Milestone delay probability score with confidence intervals.
- Conversational PMO Copilot drawer in frontend App Shell (`apps/web/components/copilot.tsx`).
- Multi-specialist context synthesis routing user questions to Financial, Schedule, or Risk specialists.
- Citing exact paragraph and chunk locations in responses.

### Out of Scope
- Unbounded conversational chat without project grounding.
- Autonomous actions (Copilot cannot reschedule tasks or modify budgets).
- Uncalibrated cloud LLM predictions (only qualified models from Sprint 13 may serve forecasts).

---

## 3. Impact Analysis & File Changes

| Layer | Files | Description |
| --- | --- | --- |
| **Backend** | `services/api/ppm_api/modules/ml/forecast.py` | Inference serving logic, feature extraction from delivery records, model evaluation. |
| **Backend** | `services/api/ppm_api/modules/ai/copilot.py` | Query intent classification, context assembly, quote grounding. |
| **Backend** | `services/api/ppm_api/modules/ml/router.py`<br>`services/api/ppm_api/modules/ai/router.py` | Add `/ml/forecasts` and `/ai/copilot` endpoints. |
| **Contracts** | `packages/contracts/openapi.json`<br>`packages/contracts/src/schema.d.ts` | Expose forecast and copilot DTOs. |
| **Frontend** | `apps/web/components/copilot.tsx`<br>`apps/web/components/delivery.tsx` | Slide-over Copilot drawer + forecast confidence pill on project timelines. |
| **Tests** | `tests/test_predictive_forecast.py`<br>`tests/test_pmo_copilot.py` | Unit, integration, and security tests. |

---

## 4. Implementation Sequence

1. **Step 1: Feature Extraction Pipeline:** Extract point-in-time features (milestones completed, budget burn, team allocation ratio, risk count) from live project records.
2. **Step 2: Predictive Serving Endpoint:** Load the promoted model artifact from `storage_root` and generate predictions with prediction intervals.
3. **Step 3: PMO Copilot Service:** Connect query intent to retrieval quotes and specialist prompt builders.
4. **Step 4: Frontend Copilot Drawer:** Implement accessible slide-over chat interface with collapsible citations.
5. **Step 5: Testing & Acceptance:** Execute unit tests, negative prompt injection tests, and Playwright browser walkthroughs.
