# Sprint 15 Testing & Verification Plan

**Document ID:** `TEST-PLAN-15`  
**Classification:** Quality Assurance & Verification Protocol  
**Sprint:** Sprint 15  

---

## 1. Test Strategy Overview

Sprint 15 tests verify that:
1. Approval step routing correctly enforces role constraints.
2. An approval decision cannot be submitted by an unauthorized user or tenant.
3. Rejections halt the workflow and notify the submitter.
4. Remediation tasks link correctly to low-scoring assessment questions.

---

## 2. Test Cases Specification

### Suite A: Approval Workflows (`tests/test_approvals.py`)
| Test ID | Scenario | Expected Outcome |
| --- | --- | --- |
| `TC-15-01` | Submit project budget increase for approval | Approval record created in `PENDING` state at step 1. |
| `TC-15-02` | Submitter attempts to approve step 1 | Rejected with HTTP 403 (self-approval prohibited). |
| `TC-15-03` | Step 1 approver accepts with comment | Step 1 marked `APPROVED`; step 2 becomes active. |
| `TC-15-04` | Step 2 approver rejects request | Workflow status becomes `REJECTED`; remaining steps skipped. |
| `TC-15-05` | Attempt to decide approval belonging to another tenant | Fails with HTTP 404 (RLS isolation). |

### Suite B: Assessment Remediation (`tests/test_remediation.py`)
| Test ID | Scenario | Expected Outcome |
| --- | --- | --- |
| `TC-15-06` | Generate remediation from question scoring Level 1 | Remediation initiative created and linked to target project. |
| `TC-15-07` | Update remediation progress to 100% | Remediation marked `COMPLETED`; audit event recorded. |

### Suite C: Browser UI Acceptance (`tests/browser/approvals.spec.ts`)
| Test ID | Scenario | Expected Outcome |
| --- | --- | --- |
| `TC-15-08` | Navigate to `/approvals` as PMO Admin | Shows pending approvals table with badge counts. |
| `TC-15-09` | Approve item via decision modal | Table refreshes; success banner displays; item moves to history. |
