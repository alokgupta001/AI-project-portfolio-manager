# Sprint 15 Implementation Checklist

**Document ID:** `CHECKLIST-15`  
**Classification:** Agile Engineering Task Checklist  
**Sprint:** Sprint 15  

---

## 1. Database & Migrations
- [ ] Create migration `services/api/migrations/versions/0023_approvals_remediation.py`.
- [ ] Add tables: `ppm_approval_policies`, `ppm_approvals`, `ppm_approval_steps`, `ppm_remediations`.
- [ ] Apply to disposable test database (`ppm_test`) and test downgrade.
- [ ] Enable PostgreSQL RLS on all 4 tables with tenant isolation policies.

---

## 2. Backend Engineering
- [ ] Implement approval state machine in `modules/delivery/approvals.py`.
- [ ] Implement remediation generator in `modules/assessments/remediation.py`.
- [ ] Add schemas in `modules/delivery/schemas.py`:
  - `ApprovalSubmitRequest`, `ApprovalDecisionRequest`, `ApprovalResponse`
  - `RemediationInitiativeRequest`, `RemediationResponse`
- [ ] Add routes in `modules/delivery/router.py`:
  - `POST /api/v1/approvals`
  - `GET /api/v1/approvals/inbox`
  - `POST /api/v1/approvals/{id}/decide`
- [ ] Enqueue notification events in `ppm_outbox` upon step transitions.

---

## 3. Frontend Engineering
- [ ] Create Approval Inbox view at `apps/web/app/approvals/page.tsx`.
- [ ] Build `ApprovalDecisionModal` with justification comment input.
- [ ] Build `StageGateVisualizer` showing step progress chips (Green/Yellow/Red).
- [ ] Add "Create Remediation Initiative" button on completed assessment result pages.
- [ ] Verify light and dark theme contrast.

---

## 4. Testing & Verification
- [ ] Unit tests for multi-step approval state progression in `tests/test_approvals.py`.
- [ ] Negative test: Submitter cannot approve their own submission unless permitted by policy.
- [ ] Negative test: Users without required role cannot submit approval decision.
- [ ] Integration test: Rejection immediately terminates subsequent steps.
- [ ] Run `npm run check:static`.
- [ ] Run `npm run check`.
