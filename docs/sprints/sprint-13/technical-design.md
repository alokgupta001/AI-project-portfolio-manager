# Sprint 13 Technical Design — Model Registry & Feedback Store Architecture

**Document ID:** `TECH-DESIGN-13`  
**Classification:** Deep Technical Specification  
**Sprint:** Sprint 13  
**Status:** Ready for Implementation  

---

## 1. System Topology & Data Flow

```mermaid
flowchart TD
    subgraph Client ["Frontend View (/ml/registry)"]
        RegUI["Model Registry Dashboard"]
        EvalCard["Evaluation & Eligibility Card"]
        FeedbackForm["Ground-Truth Feedback Form"]
    end

    subgraph API ["FastAPI Backend (modules/ml)"]
        Router["ml/router.py (Thin HTTP Adapter)"]
        Service["ml/service.py (Domain Operations)"]
        EligibilityEngine["ml/eligibility.py (Policy & Gate Check)"]
        RegistryManager["ml/registry.py (Lineage & Audit)"]
    end

    subgraph DB ["PostgreSQL 18 (RLS Enabled)"]
        RegTable["ml_model_registry"]
        EvidenceTable["ml_model_evidence"]
        AuditTable["ml_model_audit"]
        InferenceTable["ml_inferences (PPM-13-002)"]
        FeedbackTable["ml_ground_truth (PPM-13-002)"]
    end

    RegUI --> Router
    FeedbackForm --> Router
    Router --> Service
    Service --> EligibilityEngine
    Service --> RegistryManager
    RegistryManager --> RegTable
    RegistryManager --> EvidenceTable
    RegistryManager --> AuditTable
    Service --> InferenceTable
    Service --> FeedbackTable
```

---

## 2. Database Schema Design (PPM-13-002 & PPM-13-003)

### Table: `ml_inferences` (Prediction Audit & Logging)
Tracks every prediction issued by a promoted model:
```sql
CREATE TABLE ml_inferences (
    id UUID PRIMARY KEY,
    organization_id UUID NOT NULL,
    model_id UUID NOT NULL,
    project_id UUID NOT NULL,
    actor_id UUID NOT NULL,
    input_features JSONB NOT NULL,
    predicted_value NUMERIC(12, 4) NOT NULL,
    prediction_interval_lower NUMERIC(12, 4),
    prediction_interval_upper NUMERIC(12, 4),
    confidence_score NUMERIC(5, 4),
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT clock_timestamp(),
    FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
    FOREIGN KEY (organization_id, model_id) REFERENCES ml_model_registry(organization_id, id),
    FOREIGN KEY (organization_id, project_id) REFERENCES ppm_projects(organization_id, id)
);
ALTER TABLE ml_inferences ENABLE ROW LEVEL SECURITY;
CREATE POLICY ppm_tenant_inferences ON ml_inferences
    USING (organization_id = NULLIF(current_setting('ppm.organization_id', true), '')::uuid);
```

### Table: `ml_ground_truth` (Actual Outcomes)
Tracks actual recorded delivery metrics to measure error:
```sql
CREATE TABLE ml_ground_truth (
    id UUID PRIMARY KEY,
    organization_id UUID NOT NULL,
    project_id UUID NOT NULL,
    inference_id UUID NULL,
    metric_name VARCHAR(64) NOT NULL,
    actual_value NUMERIC(12, 4) NOT NULL,
    recorded_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT clock_timestamp(),
    FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
    FOREIGN KEY (organization_id, project_id) REFERENCES ppm_projects(organization_id, id),
    FOREIGN KEY (organization_id, inference_id) REFERENCES ml_inferences(organization_id, id)
);
ALTER TABLE ml_ground_truth ENABLE ROW LEVEL SECURITY;
CREATE POLICY ppm_tenant_ground_truth ON ml_ground_truth
    USING (organization_id = NULLIF(current_setting('ppm.organization_id', true), '')::uuid);
```

---

## 3. API Contract Specifications

### `POST /api/v1/ml/registry/models/{id}/evaluate`
- **Purpose:** Evaluate whether a candidate model meets published eligibility criteria.
- **Request Body:** `{ "evaluation_dataset_id": "UUID", "required_metrics": { "mae_max": 5.0, "r2_min": 0.70 } }`
- **Response:**
  ```json
  {
    "model_id": "3fa85f64-5717-4562-b3fc-2c963f66afa6",
    "status": "BLOCKED",
    "eligibility_reasons": ["Test set MAE (6.2) exceeds threshold (5.0)"],
    "metrics": { "mae": 6.2, "r2": 0.68 }
  }
  ```

### `POST /api/v1/ml/feedback`
- **Purpose:** Record actual delivery milestone date or budget spend to close the feedback loop.
- **Request Body:**
  ```json
  {
    "project_id": "3fa85f64-5717-4562-b3fc-2c963f66afa6",
    "inference_id": "4fa85f64-5717-4562-b3fc-2c963f66afa7",
    "metric_name": "actual_delivery_variance_days",
    "actual_value": 4.0
  }
  ```
- **Response:** HTTP 201 Created with persisted record UUID.

---

## 4. Concurrency, Security & Failure Modes

1. **Transaction Fencing:** Model promotions use an organization-level advisory lock (`pg_advisory_xact_lock`) to serialize concurrent promotion attempts.
2. **Hard-Disabled Serving State:** By default, `model.serving_enabled = False`. Unless explicitly changed and audited, any forecast API call returns:
   ```json
   { "error": { "code": "MODEL_SERVING_DISABLED", "message": "Model serving is currently disabled by policy." } }
   ```
3. **Audit Immutability:** `ml_model_audit` has no `UPDATE` or `DELETE` endpoints. It is strictly append-only.
