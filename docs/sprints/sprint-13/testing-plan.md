# Sprint 13 Testing & Verification Plan

**Document ID:** `TEST-PLAN-13`  
**Classification:** Quality Assurance & Verification Protocol  
**Sprint:** Sprint 13  

---

## 1. Test Strategy Overview

Verification for Sprint 13 spans five distinct dimensions:
1. **Database Migration & RLS:** Forward and backward migration integrity and tenant isolation in `ppm_test`.
2. **Eligibility & Policy Gate:** Verifying that unpromoted or under-performing models are rejected with explicit reason codes.
3. **Inference & Feedback Round-Trip:** Logging predictions, recording actual outcomes, and computing error deltas.
4. **Audit Trail Immutability:** Verifying that every model state transition produces an append-only audit record.
5. **UI & Accessibility:** Validating the model registry dashboard, dark/light themes, and keyboard navigation.

---

## 2. Test Cases Specification

### Suite A: Model Registry & Eligibility Enforcement (`tests/test_model_registry.py`)
| Test ID | Scenario | Expected Outcome |
| --- | --- | --- |
| `TC-13-01` | Register valid research model with complete lineage | Status: `REGISTERED`, `serving_enabled = False`. |
| `TC-13-02` | Attempt to evaluate model with missing test metrics | Status: `BLOCKED` with explicit missing metric reason. |
| `TC-13-03` | Attempt promotion of blocked model | Fails with HTTP 403 / DomainError; writes audit log entry. |
| `TC-13-04` | Retire active model | Status becomes `RETIRED`; serving immediately disabled. |
| `TC-13-05` | Attempt cross-tenant model access | Returns HTTP 404 (Row-Level Security isolation). |

### Suite B: Inference Logging & Feedback (`tests/test_inference_history.py`)
| Test ID | Scenario | Expected Outcome |
| --- | --- | --- |
| `TC-13-06` | Log prediction with confidence interval | Row created in `ml_inferences` with tenant and project binding. |
| `TC-13-07` | Record actual milestone completion date | Row created in `ml_ground_truth` referencing inference UUID. |
| `TC-13-08` | Calculate model drift over 20 recorded outcomes | Returns computed MAE and variance against baseline expectation. |
| `TC-13-09` | Submit feedback with mismatched project ID | Fails with HTTP 422 (foreign key validation error). |

### Suite C: Browser UI Acceptance (`tests/browser/ml-registry.spec.ts`)
| Test ID | Scenario | Expected Outcome |
| --- | --- | --- |
| `TC-13-10` | Navigate to `/ml/registry` as Admin | Model table renders with version chips, status badges, and evaluation cards. |
| `TC-13-11` | Navigate to `/ml/registry` as Viewer | Model table renders read-only; promotion controls are hidden. |
| `TC-13-12` | Toggle dark theme on registry view | Contrast passes Axe-Core scan; zero CSS regressions. |

---

## 3. Regression Scope

Running the following test commands is mandatory prior to sprint closeout:
```bash
# 1. Static validation
npm run check:static

# 2. Targeted Sprint 13 test execution
.venv/Scripts/pytest tests/test_model_registry.py tests/test_inference_history.py -v

# 3. Full offline suite regression
npm run check

# 4. Check OpenAPI drift
npm run contracts:check

# 5. Check documentation link integrity
.venv/Scripts/python.exe scripts/check_documentation.py
```
