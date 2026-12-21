# Sprint 15 Technical Design — Stage-Gate Approvals & Remediation Workflows

**Document ID:** `TECH-DESIGN-15`  
**Classification:** Deep Technical Specification  
**Sprint:** Sprint 15  
**Status:** Planned  

---

## 1. Approval State Machine & Topology

```mermaid
stateDiagram-v2
    [*] --> DRAFT : Create Request
    DRAFT --> PENDING : Submit for Approval
    
    state PENDING {
        [*] --> Step1 : Routing
        Step1 --> Step2 : Approved Step 1
        Step2 --> AllApproved : Approved Step 2
    }

    PENDING --> REJECTED : Any Approver Rejects
    PENDING --> CANCELLED : Submitter Cancels
    PENDING --> APPROVED : All Steps Complete
    
    APPROVED --> [*] : Entity State Promoted (e.g., Gate Passed)
    REJECTED --> [*] : Returned to Submitter
    CANCELLED --> [*]
```

---

## 2. Database Schema (`0023_approvals_remediation.py`)

### Table: `ppm_approvals`
Tracks the master approval instance:
```sql
CREATE TABLE ppm_approvals (
    id UUID PRIMARY KEY,
    organization_id UUID NOT NULL,
    entity_kind VARCHAR(48) NOT NULL, -- e.g., 'project_gate', 'budget_change'
    entity_id UUID NOT NULL,
    submitter_id UUID NOT NULL,
    current_step INTEGER NOT NULL DEFAULT 1,
    status VARCHAR(20) NOT NULL DEFAULT 'DRAFT',
    justification TEXT NOT NULL,
    revision INTEGER NOT NULL DEFAULT 1,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT clock_timestamp(),
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT clock_timestamp(),
    FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
    FOREIGN KEY (organization_id, submitter_id) REFERENCES memberships(organization_id, user_id)
);
ALTER TABLE ppm_approvals ENABLE ROW LEVEL SECURITY;
CREATE POLICY ppm_tenant_approvals ON ppm_approvals
    USING (organization_id = NULLIF(current_setting('ppm.organization_id', true), '')::uuid);
```

### Table: `ppm_approval_steps`
Tracks each individual approver's assigned action:
```sql
CREATE TABLE ppm_approval_steps (
    id UUID PRIMARY KEY,
    organization_id UUID NOT NULL,
    approval_id UUID NOT NULL,
    step_number INTEGER NOT NULL,
    required_role VARCHAR(32) NOT NULL, -- e.g., 'PMO_Admin', 'Admin'
    assignee_id UUID NULL,
    decision VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    decided_by UUID NULL,
    decision_reason TEXT NULL,
    decided_at TIMESTAMP WITH TIME ZONE NULL,
    FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
    FOREIGN KEY (organization_id, approval_id) REFERENCES ppm_approvals(organization_id, id)
);
ALTER TABLE ppm_approval_steps ENABLE ROW LEVEL SECURITY;
CREATE POLICY ppm_tenant_approval_steps ON ppm_approval_steps
    USING (organization_id = NULLIF(current_setting('ppm.organization_id', true), '')::uuid);
```

---

## 3. Assessment Remediation Tracking (`ppm_remediations`)

When an assessment finishes, questions scoring below rubric level 3 can generate a remediation initiative:
- `assessment_id` + `question_id` -> `target_project_id` or `deliverable_id`.
- The remediation progress is tracked directly on portfolio dashboards until the next maturity assessment cycle.
