# AI-PPM Technical Debt, Known Limitations & Open Risks

**Document ID:** `DOC-14`  
**Classification:** Technical Risk Register & Debt Audit  
**Status:** Ground Truth Audit as of 2026-11-11  

---

## 1. Executive Summary

This register records verified defects, architectural boundaries, incomplete implementations, and open release gates across the AI-PPM codebase. Following repository rules, defects must be documented honestly without prematurely marking unverified functionality as complete.

---

## 2. Open Release Gates & Blocked Quality Gates

### Gate AT17: Semantic AI Accuracy Evaluation (BLOCKED)
- **Problem:** AI models can hallucinate risks, misinterpret compliance rubrics, or invent project metrics.
- **Current State:** **BLOCKED**. The benchmark corpus `tests/fixtures/agent_v2_cloud_quality.json` is split into 54 calibration and 54 held-out cases. The held-out quarantine policy strictly forbids exposing held-out examples to prompt tuning.
- **Required Exit Criteria:**
  - Precision $\ge 90\%$, Recall $\ge 80\%$, Accuracy $\ge 90\%$.
  - 100% canonical format compliance.
  - Zero citation hallucinations or privacy leakage.
  - $P_{95}$ latency $\le 20\text{ seconds}$.
  - Independent human review sign-off.
- **Impact:** Live cloud models cannot be used for authoritative scoring or unreviewed executive reporting. Deterministic Python baselines remain authoritative.

---

## 3. Sprint 12.1 Financial Selection Pilot Findings

- **Experiment Status:** Stopped with status `insufficient_data` and `human_reviewed=false`.
- **Finding:** Test case `f01` completed in 21.437 seconds. Test case `f02` resulted in a **TIMEOUT**, causing the pilot to halt under its safety stop condition.
- **Remediation Implemented:** Sprint 12.1 timeout follow-up increased ordinary cloud review timeouts to **60 seconds** (recorded per run in `0020_guided_cloud_timeout`), while retaining the 20-second gate on fixture pilots.
- **Operational Rule:** Research pilot results are preserved separately; results cannot be combined with production data.

---

## 4. Sprint 13 Status & Uncommitted Changes

- **PPM-13-001 State:** The disabled model registry implementation (`modules/ml/registry.py`, `eligibility.py`) and optional migration `0021_model_registry.py` are verified in disposable tests, but are currently uncommitted in the local branch `codex/ai-ppm-structure-cleanup`.
- **Normal Schema Compatibility:** Normal database schema remains frozen at `0020_guided_cloud_timeout`. Migration 0021 is optional and has NOT been applied to normal or demo databases.
- **Incomplete Packages:**
  - `PPM-13-002` (Inference History & Ground-Truth Feedback Store) is **PLANNED / NOT STARTED**.
  - `PPM-13-003` (Model Evaluation Dashboards & Drift Tracking) is **PLANNED / NOT STARTED**.
  - Models remain **hard-disabled** with no serving switch exposed.

---

## 5. Architectural & Scalability Debt

### 1. Server-Sent Events (SSE) Database Polling
- **Current Mechanism:** `/api/v1/workspace/stream` queries the database every 1 second to detect revision changes for the active organization.
- **Limitation:** In high-concurrency enterprise deployments with hundreds of active browser tabs, periodic 1-second polling places unnecessary query load on PostgreSQL.
- **Recommended Solution:** Replace per-connection database polling with **Redis Pub/Sub** broadcasting revision increment events (scheduled for Sprint 23).

### 2. External Connector Live Credentials
- **Current Mechanism:** Jira and GitHub adapters process synthetic recorded payloads and fixtures.
- **Limitation:** Live cloud synchronization cannot be certified without genuine enterprise customer OAuth credentials and rate-limit negotiation.
- **Status:** Marked **UNVERIFIED** for live environments.

### 3. Asynchronous Task Worker Concurrency
- **Current Mechanism:** Single Celery worker running on Linux with solo/prefork pool.
- **Limitation:** Long-running OCR parsing of massive PDF documents (500+ pages) can saturate worker processing if multiple users upload simultaneously.
- **Recommended Solution:** Dedicated Celery queues separating fast I/O tasks (`mail`, `reconcile`) from compute-heavy tasks (`ocr`, `parser`, `ml`).

---

## 6. Technical Debt Register

| Item ID | Category | Severity | Description | Current Workaround / Status |
| --- | --- | --- | --- | --- |
| `DEBT-01` | AI / Accuracy | **High** | Gate AT17 is BLOCKED; genuine semantic accuracy unverified. | Deterministic Python baselines handle all scoring. |
| `DEBT-02` | ML Serving | **Medium** | Sprint 13 is incomplete; models remain hard-disabled. | Complete PPM-13-002 and PPM-13-003 before promotion. |
| `DEBT-03` | Scalability | **Medium** | SSE stream polls database every 1 second per client. | Acceptable for local/pilot; adopt Redis Pub/Sub for scale. |
| `DEBT-04` | Integrations| **Medium** | Connectors tested on fixtures, not live customer clouds. | Documented as unverified; requires enterprise credentials. |
| `DEBT-05` | Testing | **Low** | Scanned PDF OCR tests require Linux Poppler; skipped on Windows host. | Automated runner runs tests in Docker Linux container. |
