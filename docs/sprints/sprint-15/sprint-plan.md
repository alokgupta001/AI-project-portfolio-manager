# Sprint 15 Plan — Multi-Level Stage-Gate Approvals & Assessment Follow-Through

**Sprint ID:** `SPRINT-15`  
**Target Duration:** Standard 2-Week Engineering Sprint  
**Context:** Builds on Sprint 04 delivery records, Sprint 06 assessment scoring, and Sprint 08 durable outbox workflows.  
**Entry Prerequisites:** Sprints 04, 06, 08 completed.  

---

## 1. Business & Technical Objectives

### Business Objective
Enable enterprise organizations to govern major capital investments, budget increases, scope changes, and project phase transitions through formal, multi-tier approval chains with immutable audit trails. In addition, turn maturity assessment gaps into actionable, tracked remediation initiatives.

### Technical Objective
1. Implement configurable stage-gate approval workflows (e.g., PM Submission -> PMO Director Review -> Finance Director Approval -> Executive Sign-off).
2. Store electronic approval records with cryptographic timestamps and immutable status changes.
3. Build an assessment follow-through remediation module that links low maturity rubric scores to delivery initiatives.

---

## 2. Scope & Boundaries

### In Scope
- Database schema for approval chains, steps, decisions, and remediation initiatives.
- State machine for approvals (`DRAFT`, `PENDING`, `APPROVED`, `REJECTED`, `CANCELLED`).
- Multi-step approval routing with timeout notifications via the durable outbox.
- Remediation task linkage: converting assessment dimension gaps into project deliverables.
- Frontend Approval Inbox (`apps/web/app/approvals/`) and project stage-gate controls.

### Out of Scope
- External cryptographic smart cards or hardware security modules (HSMs).
- Automated AI approvals (approvals must be executed by authenticated human principals).

---

## 3. Impact Analysis & File Changes

| Layer | Files | Description |
| --- | --- | --- |
| **Database** | `services/api/migrations/versions/0023_approvals_remediation.py` | New tables `ppm_approval_policies`, `ppm_approvals`, `ppm_approval_steps`, `ppm_remediations`. |
| **Backend** | `services/api/ppm_api/modules/delivery/approvals.py` | State machine, step transitions, electronic signature recording. |
| **Backend** | `services/api/ppm_api/modules/assessments/remediation.py` | Converting assessment gaps into tracked delivery initiatives. |
| **Backend** | `services/api/ppm_api/modules/delivery/router.py` | Endpoints for approval submission, approval decisions, and inbox queries. |
| **Frontend** | `apps/web/app/approvals/page.tsx`<br>`apps/web/components/approvals.tsx` | Approval inbox view, decision dialog, stage-gate visualizer. |
| **Tests** | `tests/test_approvals.py`<br>`tests/test_remediation.py` | State machine, permission boundaries, and notification tests. |

---

## 4. Implementation Sequence

1. **Step 1: Schema Migration:** Create migration 0023 with RLS and composite tenant foreign keys.
2. **Step 2: State Machine Logic:** Implement sequential and parallel approval step evaluation in `delivery/approvals.py`.
3. **Step 3: Remediation Service:** Implement gap extraction from published assessments in `assessments/remediation.py`.
4. **Step 4: Approval Inbox UI:** Build accessible table displaying pending requests, step progress, and decision forms.
5. **Step 5: Testing & Acceptance:** Test multi-role approval transitions, rejection termination, and audit immutability.
