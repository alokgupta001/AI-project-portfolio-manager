# Sprint 14 Technical Design — Predictive Delivery Risk Models & PMO Copilot

**Document ID:** `TECH-DESIGN-14`  
**Classification:** Deep Technical Specification  
**Sprint:** Sprint 14  
**Status:** Planned  

---

## 1. System Topology & Information Flow

```mermaid
sequenceDiagram
    autonumber
    actor PM as Project Manager
    participant UI as Next.js Copilot Drawer
    participant CopilotAPI as /api/v1/ai/copilot
    participant Retrieval as Document Retrieval Engine
    participant ForecastAPI as /api/v1/ml/forecasts
    participant PromotedModel as Scikit-Learn Model Artifact
    participant LLM as Qualified Native Adapter (Gemini / Puter)
    participant DB as PostgreSQL (Inference Log)

    PM->>UI: "What are the primary delivery risks for the Cloud Migration project?"
    UI->>CopilotAPI: POST /api/v1/ai/copilot (query, project_id)
    
    CopilotAPI->>ForecastAPI: Request current delay probability
    ForecastAPI->>PromotedModel: Predict from current project feature vector
    PromotedModel-->>ForecastAPI: Delay Probability: 68%, Expected Slippage: +14 days
    ForecastAPI->>DB: Log to ml_inferences
    ForecastAPI-->>CopilotAPI: Forecast summary + feature importances
    
    CopilotAPI->>Retrieval: Retrieve project documents & risks citing project_id
    Retrieval-->>CopilotAPI: Document chunks with exact character spans
    
    CopilotAPI->>LLM: Bounded prompt citing exact excerpts + forecast facts
    LLM-->>CopilotAPI: Structured answer JSON citing excerpt spans
    CopilotAPI-->>UI: Verified answer + citation chips + forecast risk pill
```

---

## 2. Feature Extraction & Prediction Pipeline

The forecast engine (`ppm_api/modules/ml/forecast.py`) constructs a feature vector from normalized delivery facts:
1. `budget_burn_rate`: Current actual spend / allocated budget.
2. `schedule_slippage_days`: Total slippage across completed milestones.
3. `unresolved_blocker_count`: Count of open delivery blockers.
4. `team_overload_ratio`: Allocated hours / available working capacity.
5. `assessment_maturity_score`: Latest published governance maturity score.

The model returns:
- `predicted_completion_date`: ISO 8601 Date.
- `slippage_days`: Numeric difference from baseline date.
- `delay_probability`: 0.0 to 1.0.
- `prediction_interval`: 90% confidence lower and upper bounds.
- `top_contributing_factors`: Top 3 features driving the risk prediction.

---

## 3. Security, Safety & Grounding Controls

1. **Anti-Hallucination Guardrails:** If the retrieval engine returns zero matching document chunks, Copilot responds:
   > *"No verified project documents match your question. Available facts indicate..."*
2. **Strict Output Validation:** Copilot responses must validate against `CopilotResponse` schema containing an array of `citations` with document ID, version, paragraph, and character offsets.
3. **Resource Isolation:** Model inferences run in a thread pool (`asyncio.to_thread`) to avoid blocking the FastAPI event loop during scikit-learn matrix operations.
