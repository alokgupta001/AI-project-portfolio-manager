# AI-PPM Future Product Roadmap & Sprint Sequence

**Document ID:** `DOC-15`  
**Classification:** Product Roadmap & Sprint Planning Specification  
**Current Milestone:** Sprint 12.1 Merged / Sprint 13 In-Flight  
**Roadmap Horizon:** Sprint 13 through Sprint 23 (Production Release v1.0)  
**Authoritative Source Document:** [docs/09-planning/FUTURE_SPRINT_ROADMAP.md](09-planning/FUTURE_SPRINT_ROADMAP.md)  

---

## 1. Roadmap Architecture & Phased Delivery Strategy

The remaining development path is structured across four strategic delivery phases:

```mermaid
flowchart TD
    subgraph Phase1 ["Phase 1: Operational Foundation (Completed)"]
        S00["Sprint 00: Planning"] --> S01["Sprint 01: Foundation"]
        S01 --> S02["Sprint 02: Identity & RLS"]
        S02 --> S03["Sprint 03: UI Shell"]
        S03 --> S04["Sprint 04: Delivery Facts"]
        S04 --> S05["Sprint 05: Capacity & Calendars"]
        S05 --> S06["Sprint 06: Assessment Engine"]
        S06 --> S07["Sprint 07: Command Center"]
        S07 --> S08["Sprint 08: Durable Jobs"]
        S08 --> S81["Sprint 8.1: Core Polish & Mail"]
    end

    subgraph Phase2 ["Phase 2: Evidence, Intelligence & ML (Current / In-Flight)"]
        S09["Sprint 09: Documents & OCR"] --> S10["Sprint 10: AI Gateway"]
        S10 --> S11["Sprint 11: 9 Specialist Agents"]
        S11 --> S12["Sprint 12: ML Baselines"]
        S12 --> S121["Sprint 12.1: Selection Pilot & Refactor"]
        S121 --> S13["Sprint 13: Model Registry & Forecast Serving"]
        S13 --> S14["Sprint 14: Predictive Delivery Models & Copilot"]
    end

    subgraph Phase3 ["Phase 3: Workflows & Enterprise Decision Capabilities"]
        S14 --> S15["Sprint 15: Multi-Level Approvals"]
        S15 --> S16["Sprint 16: Transformation Plans & Decisions"]
        S16 --> S17["Sprint 17: Time Machine Scenario Simulations"]
        S17 --> S18["Sprint 18: Knowledge Graph & Impact Tracing"]
        S18 --> S19["Sprint 19: Comparable Internal Benchmarks"]
        S19 --> S20["Sprint 20: Meeting Intelligence & Action Items"]
    end

    subgraph Phase4 ["Phase 4: Communication, Access Hardening & Release"]
        S20 --> S21["Sprint 21: Executive Reports & Daily Briefings"]
        S21 --> S22["Sprint 22: Passkeys & WebAuthn Security"]
        S22 --> S23["Sprint 23: Production Hardening & DR"]
    end

    Phase1 --> Phase2
    Phase2 --> Phase3
    Phase3 --> Phase4
```

---

## 2. Multi-Sprint Sequence & Prerequisites

| Sprint | Phase | Main User Deliverable | Prerequisites | Estimated Complexity |
| --- | --- | --- | --- | --- |
| **Sprint 13** | Phase 2 | In-Database Model Registry, Feedback Store & Qualified Forecasts | Sprint 12 baselines, schema 0020 | High (P1) |
| **Sprint 14** | Phase 2 | Predictive Delivery Risk Models & Evidence-Grounded PMO Copilot | Sprint 13 model serving contract | High (P1) |
| **Sprint 15** | Phase 3 | Multi-Level Approval Workflows & Assessment Remediation Plans | Sprints 06, 08, 14 draft contract | Medium (P2) |
| **Sprint 16** | Phase 3 | Enterprise Transformation Roadmap & Milestone Dependency Graph | Sprints 04, 06, 15 | High (P2) |
| **Sprint 17** | Phase 3 | Scenario Simulation Engine ("Time Machine" Resource/Budget Modeling) | Sprints 05, 07, 13, 15 | High (P2) |
| **Sprint 18** | Phase 3 | Enterprise Portfolio Knowledge Graph & Cross-Project Impact Tracing | Sprints 04, 09, 11 | High (P3) |
| **Sprint 19** | Phase 3 | Comparable Internal Benchmarking & Cross-Department Maturity Analytics | Sprints 06, 07, 13 | Medium (P3) |
| **Sprint 20** | Phase 3 | Meeting Intelligence, Transcript Processing & Action Item Extraction | Sprints 09, 10, 15 | Medium (P3) |
| **Sprint 21** | Phase 4 | Executive Reporting Builder, Scheduled Alerts & Daily Briefing | Sprints 07, 08, 11, 15 | Medium (P2) |
| **Sprint 22** | Phase 4 | Advanced Authentication (Passkeys, WebAuthn, Device Authorization) | Sprint 02 identity foundations | High (P1) |
| **Sprint 23** | Phase 4 | Production Hardening, Disaster Recovery, Redis Pub/Sub SSE & Release v1.0 | Full acceptance across Sprints 00–22 | High (P1) |

---

## 3. Detailed Specifications for Immediate Upcoming Sprints

### Sprint 13: Model Registry & Forecast Serving with Uncertainty
- **Objective:** Establish formal model qualification, an in-database model registry, inference logging, and ground-truth feedback.
- **Why Necessary:** Prevents unvetted machine learning and LLM models from influencing executive delivery commitments without verifiable accuracy.
- **Work Packages:**
  - `PPM-13-001` (In Progress / Partially Verified): Model eligibility rules, disabled model registry, blocked promotion audit.
  - `PPM-13-002` (Pending): Inference history store, prediction logging, and ground-truth feedback capture.
  - `PPM-13-003` (Pending): Model registry UI, performance evaluation cards, drift tracking dashboards.
- **Database Changes:** Promote migration `0021_model_registry.py` (adds `ml_model_registry`, `ml_model_evidence`, `ml_model_audit`) and add inference history tables.
- **Exit Condition:** Models promoted only when meeting preregistered thresholds; otherwise fallback to deterministic CPU baselines.

---

### Sprint 14: Predictive Delivery Risk Models & PMO Copilot
- **Objective:** Combine qualified ML baselines with evidence-grounded AI copilot capabilities.
- **Features:**
  1. Milestone delay probability prediction using trained scikit-learn models.
  2. Evidence-grounded natural language PMO Copilot interface citing verified project documents.
  3. Interactive risk explanation cards displaying top feature contributions (SHAP/feature importances).
- **Backend Changes:** New `/api/v1/ml/forecasts` endpoint with uncertainty intervals; copilot query routing.
- **Frontend Changes:** Copilot conversational drawer and forecast confidence bands on project timelines.

---

### Sprint 15: Multi-Level Approval Workflows & Assessment Follow-Through
- **Objective:** Introduce formal stage-gate approvals and assessment remediation action tracking.
- **Features:**
  1. Configurable multi-step approval chains (PM -> PMO Director -> Finance -> Executive).
  2. Electronic signatures and immutable approval audit trails.
  3. Assessment finding remediation workflows converting maturity gaps into tracked delivery initiatives.
- **Database Changes:** `ppm_approvals`, `ppm_approval_steps`, `ppm_remediations`.

---

### Sprint 16: Transformation Roadmap & Dependency Graph
- **Objective:** Visualize and manage organizational transformation initiatives as an interconnected dependency network.
- **Features:**
  1. Interactive DAG visualization of cross-project and cross-program dependencies.
  2. Critical path calculation and delay cascade simulations.
  3. Strategic transformation milestone tracking against target maturity scores.

---

### Sprint 17: Scenario Simulation Engine ("Time Machine")
- **Objective:** Allow PMO leaders to simulate "what-if" scenarios (budget cuts, staffing churn, scope expansion) in sandbox copies without affecting live portfolio data.
- **Features:**
  1. Branching portfolio state into disposable simulation sandboxes.
  2. Monte Carlo schedule simulations based on historical velocity.
  3. Side-by-side scenario comparison views.

---

## 4. Prioritization & Dependency Invariants

1. **Bug & Concurrency Fixes Precede Features:** Concurrency locks, revision checks, and tenant isolation take precedence over visual additions.
2. **Deterministic Baselines Precede AI Serving:** No AI or ML model may serve forecasts until its deterministic fallback and eligibility contract are verified.
3. **Auditability Precedes Automation:** Every automated action must produce an immutable audit log record before background execution is enabled.
