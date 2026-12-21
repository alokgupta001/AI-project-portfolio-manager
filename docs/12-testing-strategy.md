# AI-PPM Testing Strategy & Quality Assurance

**Document ID:** `DOC-12`  
**Classification:** Testing & Quality Assurance Reference  
**Test Frameworks:** Pytest 9.1.1, Playwright 1.63.0, Node Test Runner, Axe-Core 4.13.0  
**Test Suites:** 44 Backend Python Specs, 24 Playwright Browser Specs, 7 Tooling Tests  

---

## 1. Testing Philosophy & Boundaries

AI-PPM enforces a rigorous, multi-tiered testing strategy designed to verify functionality without incurring cloud API costs or risking production data:

1. **Guarded Disposable Database:** Integration tests run exclusively against an isolated, disposable PostgreSQL database named `ppm_test`. Lifecycle downgrades (`alembic downgrade -1`) are strictly prohibited against normal or demo databases.
2. **Deterministic Doubles & Labeled Fixtures:** AI and external connector tests use recorded, labeled fixtures by default (`tests/fixtures/`). Tests never make uncontrolled live network calls.
3. **No Flaky Sleep Timers:** Asynchronous testing relies on explicit condition awaiting and Celery event polling, never arbitrary sleep calls.
4. **Honest Reporting:** Tests must be executed and succeed before being reported as passed. Unrun or skipped tests are distinguished from passing checks.

---

## 2. Multi-Tier Testing Pyramid

```mermaid
graph TD
    subgraph E2E ["E2E Browser Layer (Playwright 1.63)"]
        BrowserSmoke["Smoke Tests (identity, shell, delivery, assessment)"]
        BrowserFull["24 Full Feature Scenarios (real click, focus, keyboard)"]
        AxeCore["Accessibility Checks (Axe-Core contrast, labels)"]
    end

    subgraph IntegrationLayer ["Integration Layer (Pytest / Isolated Docker)"]
        RLSTests["PostgreSQL RLS & Tenant Boundary Tests"]
        MigrationTests["Alembic Upgrade/Downgrade Lifecycle Drift"]
        WorkerRecovery["Celery Crash, Lease Fencing & Worker Recovery"]
        ClamAVTests["Live ClamAV Scanner & File Quarantining"]
        OCRTests["Real Tesseract & Poppler Scanned PDF OCR"]
    end

    subgraph ContractTooling ["Contracts & Tooling Layer (Node.js)"]
        ContractsCheck["OpenAPI Schema vs TypeScript Contract Check"]
        ToolingTests["Node.js Clean/Restore Harness Tests"]
        DocCheck["470+ Markdown File Link & Anchor Validation"]
        SourceHashCheck["SHA-256 Preserved Prompt Integrity Check"]
    end

    subgraph UnitLayer ["Unit & Deterministic Baselines (Pytest)"]
        ScoringMath["Assessment Weighted Score Arithmetic"]
        CapacityMath["Working-Day Calendar & Daily Overload Math"]
        MetricFormulas["Command Center Health & Variance Calculations"]
        SpecialistEngine["Pure Python Specialist Baseline Engine"]
    end

    E2E --> IntegrationLayer
    IntegrationLayer --> ContractTooling
    ContractTooling --> UnitLayer
```

---

## 3. Test Suite Inventory

### A. Backend Python Test Suites (`tests/`)
The repository contains 44 test modules covering all business rules:
- `test_identity.py` — Authentication, bcrypt rounds, CSRF tokens, session expiration, organization switching.
- `test_account_mail.py` — SMTP delivery, STARTTLS negotiation, challenge token expiry.
- `test_delivery.py` — Project CRUD, polymorphic records, revisions, optimistic locking (412/428).
- `test_capacity.py` — Working-day calculations, holiday exclusions, overload heatmaps, sensitive effort privacy.
- `test_assessment.py` — Framework builder, immutable published snapshots, scoring, reviewer separation.
- `test_command.py` — Portfolio metrics, formula explainability, unknown handling, saved views.
- `test_documents.py` — Versioned document uploads, ClamAV quarantine, signed download tickets.
- `test_document_parser.py` — Tesseract OCR, Poppler extraction, chunk boundary detection.
- `test_jobs.py` — Durable jobs, generation leases, outbox dispatching, worker recovery.
- `test_ai.py` / `test_ai_contracts.py` — Model gateway, spend ceilings, prompt injection guards.
- `test_agents.py` / `test_agent_planner.py` — 9 specialist roles, DAG planning, independent review.
- `test_sprint12.py` — Temporal data splits, leakage prevention, CPU baseline models.
- `test_model_registry.py` — In-DB model registry, eligibility rules, blocked promotion audit (Sprint 13).

### B. Browser E2E Test Suites (`tests/browser/`)
24 Playwright specifications exercising user workflows:
- `identity.spec.ts` — User registration, login, logout, password recovery.
- `shell.spec.ts` — Navigation groups, theme toggle (light/dark), command palette (`Ctrl+K`).
- `delivery.spec.ts` — Project creation, milestone updates, conflict warnings.
- `capacity.spec.ts` — Resource calendar editing, allocation adjustments.
- `assessment.spec.ts` — Dynamic question answering, autosave, submission, independent review.
- `command.spec.ts` — View switching, source drawer expansion, metric downloads.
- `documents.spec.ts` — File upload, OCR chunk inspection, download tickets.
- `agents.spec.ts` / `agents-v2.spec.ts` — Specialist findings inspection, observation review.
- `tutorial.spec.ts` — 8-step interactive guided tutorial.

### C. Tooling & Documentation Verification (`tests/tooling/`, `scripts/`)
- `tests/tooling/*.test.mjs` — 7 tests validating browser evidence preservation, cleanup, and error propagation.
- `scripts/check_documentation.py` — Verifies 470+ Markdown files and 6,600+ relative links/anchors.
- `scripts/check_sources.py` — Verifies preserved source prompts against cryptographic hashes.
- `scripts/contracts.mjs --check` — Verifies that generated TypeScript types match committed OpenAPI JSON.

---

## 4. Test Execution Guide

```bash
# 1. Run all static code checks (fast: ~15s)
npm run check:static

# 2. Run backend offline tests with pytest
.venv/Scripts/pytest tests/test_identity.py tests/test_delivery.py -v

# 3. Run full static and backend offline checks
npm run check

# 4. Run browser smoke tests (isolated Docker Compose runner)
npm run test:e2e:smoke

# 5. Run tooling tests
npm run test:tooling

# 6. Verify documentation links
.venv/Scripts/python.exe scripts/check_documentation.py
```

---

## 5. Coverage Limitations & Open Quality Gates

1. **Gate AT17 (AI Semantic Evaluation):**
   - Automated tests verify formatting and JSON schema compliance.
   - Genuine semantic accuracy is **unverified** and requires independent human review of held-out benchmark sets.
2. **Live Cloud Connectors:**
   - Jira and GitHub sync tests run against synthetic recorded payloads. Live cloud connector verification requires customer OAuth credentials.
3. **Accessibility Certification:**
   - Axe-Core Playwright scans confirm baseline contrast, labeling, and keyboard focus. Formal WCAG 2.1 AA audit is pending.
