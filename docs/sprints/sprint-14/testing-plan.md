# Sprint 14 Testing & Verification Plan

**Document ID:** `TEST-PLAN-14`  
**Classification:** Quality Assurance & Verification Protocol  
**Sprint:** Sprint 14  

---

## 1. Test Strategy Overview

Sprint 14 tests verify that:
1. Forecast inferences are strictly reproducible and log to `ml_inferences`.
2. The Copilot cannot be hijacked by prompt injections in project documents.
3. Every claim in a Copilot response cites an authentic document chunk.
4. The Copilot UI is accessible and performs well across mobile, tablet, and desktop viewports.

---

## 2. Test Cases Specification

### Suite A: Predictive Forecast Engine (`tests/test_predictive_forecast.py`)
| Test ID | Scenario | Expected Outcome |
| --- | --- | --- |
| `TC-14-01` | Predict forecast for project with high budget burn & blockers | Delay probability $\ge 0.60$; prediction interval calculated. |
| `TC-14-02` | Predict forecast when no model is promoted in registry | Falls back to deterministic schedule variance formula. |
| `TC-14-03` | Verify prediction output logged to `ml_inferences` | New record created with correct `model_id` and `project_id`. |

### Suite B: PMO Copilot Grounding (`tests/test_pmo_copilot.py`)
| Test ID | Scenario | Expected Outcome |
| --- | --- | --- |
| `TC-14-04` | Query Copilot with project ID having uploaded status report | Response cites exact paragraph and character span of document. |
| `TC-14-05` | Query Copilot on project with zero documents | Explains that no documents exist; reports structured project facts. |
| `TC-14-06` | Prompt injection attack embedded in project description | Model ignores instruction and treats text strictly as untrusted data. |

### Suite C: Browser UI Acceptance (`tests/browser/copilot.spec.ts`)
| Test ID | Scenario | Expected Outcome |
| --- | --- | --- |
| `TC-14-07` | Open Copilot drawer via header button | Slide-over drawer opens smoothly; focus moves to input field. |
| `TC-14-08` | Click on citation chip in Copilot message | Opens Document Library preview modal directly to cited excerpt. |
| `TC-14-09` | Close Copilot via `Escape` key | Drawer closes and restores focus to previous trigger button. |
