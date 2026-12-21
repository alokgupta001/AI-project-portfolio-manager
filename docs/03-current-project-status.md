# Current Project Status & Technical Audit

## Sol 6.2 candidate — Presentation nine-step review mode

In the isolated Sol 6.2 candidate, `/present/[id]?step=1..9` adds the dark charcoal presentation stage, project pill, explicit `Review only` toggle (defaulting OFF on entry/re-entry in in-memory React state only, accurately labeled as a local UI mode), adapted presenter guide copy, and wrapped bottom progress bar with named `aria-current="step"` indicators. Optional default-false `reviewOnly` and `onStateChange` props on `Delivery`, `Documents`, and `ProjectChat` suppress rendering and execution of delivery/project writes, download tickets, document uploads/reprocessing/governance/deletion/attachment links/orphan cleanup, AI chat sends, and offline question POSTs while keeping read-only metadata, previews, deterministic briefings, dirty-edit discard confirmation, pending-save switch blocking, keyboard exemptions, and independent outside routes intact. Zero backend, API, contract, schema, or provider-policy changes were made. [Current candidate handoff](handoffs/LATEST.md#sol-62-candidate--presentation-nine-step-review-mode)

## Sol 6.2 candidate — Integrations & jobs error tracing

In the isolated Sol 6.2 candidate, `/integrations` adds `integrations.module.css` and updates `integrations.tsx` and `connector-controls.tsx` with four truthful summary cards (`Sources`, `Rows checked` `"Not reported"` since `JobView.position` resets per page, `Accepted` over final authorized imports only, `Needs review` deduplicated by `(job, page, row)` with unlocated errors separated and preview validation kept independent), an accessible `Sync history table` covering CSV/GitHub/Jira plus hidden/deleted/null/ML jobs, sanitized error rendering (stripping HTML and masking token patterns), strict SSE sequence deduplication/`Last-Event-ID`/reconnect/`resync_required`/`access_revoked` clearing (surfacing the revocation notice persistently), org-switch cleanup, and synchronous double-click guards. Zero backend, API, contract, schema, or provider-policy changes were made. [Current candidate handoff](handoffs/LATEST.md#sol-62-candidate--integrations--jobs-error-tracing)

## Sol 6.2 candidate — History and model registry evidence

History and Model registry remain separate authorized routes. The History model card compares explicit validation metrics and labels held-out evaluation separately. Registry detail requires matching run and project identities. Serving controls, private evaluation data, server governance and existing write contracts retain their current boundaries.


## Sol 6.2 candidate — ML forecast labels and limitations

In the isolated Sol 6.2 candidate, shared helper `forecast-labels.ts` (typed against the generated `MilestoneForecast` union) and `project-briefing.module.css` align milestone forecast wording, caveats, and status distinctions across `ProjectBriefing` (including the two-column `/projects/[id]/forecasts` route and Presentation step 7), `ProjectDiagnosisModal`, and `ProjectChat`. Available states display `"Accuracy on real projects is unmeasured."` visibly beside the percentage, timezone-qualified `generated_at`, `model_version`, and `Model evaluation` metrics; `insufficient` displays `"More project data needed."`; `unavailable` and out-of-range probabilities display `"Model unavailable."` with percentages suppressed; and `delivery.tsx` `forecastView` adds `History & models` (`/ml`) alongside preserved `Project overview`, `AI Chat`, and `Present project` links. Zero backend, API, contract, registry, or `delay-forecast.tsx` changes were made. [Current candidate handoff](handoffs/LATEST.md#sol-62-candidate--ml-forecast-labels-and-limitations)

## Sol 6.2 candidate — Agents & reviews evidence inspection

In the isolated Sol 6.2 candidate, `Agents` adds `agents.module.css` and a two-pane **Agents & reviews** workspace scoped to the opened `AnalysisView`, with `All`/`Pending`/`Accepted`/`Dismissed` counts from each item's highest review revision, keyed `(runId, itemKind, key)` selection, separated `detailLoading` vs mutation `busy` state with `AbortController` + generation cancellation across run/account/org changes, single 1500 ms polling stopping on terminal/revoked responses, strict Unicode code-point span resolution within the same run, explicit reason/score validation (`1–1000` chars; optional decimal `0–100` with `<= 4` fractional digits for accepted dimension suggestions), synchronous double-submit protection, and draft-preserving `412`/`428` conflict reload while preserving all existing tables, guided/pilot entry points, backend APIs, and contracts. [Current candidate handoff](handoffs/LATEST.md#sol-62-candidate--agents--reviews-evidence-inspection)

## Sol 6.2 candidate — AI Chat inspectable source trail

In the isolated Sol 6.2 candidate, `ProjectChat` renders each reply via keyed `AssistantTurn` with attribution and plain-text answer first, separated `"From current records"` claims carrying per-turn `List`/`Table` controls (`aria-pressed`), an expandable deduplicated `Sources` disclosure below each answer, strict `citation()` validation requiring UUIDs and `document_id` for `document_citation` (without disclosing invalid names), `<Badge>Synthetic training data</Badge>` on available forecasts with no percentage on unavailable reasons, and explicit no-linked-records fallback. An undefined `--bg` CSS variable in `project-chat.module.css` was replaced with `--surface` for accessible contrast in both themes. [Current candidate handoff](handoffs/LATEST.md#sol-62-candidate--ai-chat-inspectable-source-trail)

## Sol 6.2 candidate — AI Chat composer drafts and send controls

In the isolated Sol 6.2 candidate, `ProjectChat` adds scope-aware empty-state starters, auto-growing `Message` composer (`maxLength={1500}`, char count from `1200`), guarded `Ctrl+Enter`/`Cmd+Enter` sending, circular arrow `Send message` control, draft-revision protection across pending success/failure/retry/stop, local `AbortController` `Stop waiting` cancellation, explicit retry invalidated on scope/model/parent changes, ready-provider `model_id: null` support, 20-turn capping, and reduced-motion-safe `Jump to latest` scrolling without changing backend APIs, contracts, or operations controls. An owner-approved one-line `toBeEnabled()` wait was added in `tests/browser/assessment.spec.ts` (leaving `assessments.tsx` untouched) for a pre-existing autosave `await load()` focus race. [Current candidate handoff](handoffs/LATEST.md#sol-62-candidate--ai-chat-composer-drafts-and-send-controls)

## Sol 6.2 candidate — AI Chat conversational layout

In the isolated Sol 6.2 candidate, `/ai` adds locally scoped `project-chat.module.css` to reshape `ChatWorkspace`, `ProjectChat`, and `AI` into a conversational workspace with a slim header, disclosure-based `RecordSelect` picker (preserving query params, `key={project}` resets, and zero extra project fetches), centered welcome empty state, bordered-free user bubbles and assistant prose, keyboard-scrollable transcript, normal-flow composer footer with model selector + mode pill, offline lookup kept outside `<form>`, and an uncoupled operations section below linked both ways with focus targets. [Current candidate handoff](handoffs/LATEST.md#sol-62-candidate--ai-chat-conversational-layout)

## Sol 6.2 candidate — Document library cited source location

In the isolated Sol 6.2 candidate, `/documents` renders a compact **Cited source location** panel directly below the heading for direct citation URLs, validates UUIDs, project scope, returned IDs, and the exact ready cited version without assuming `versions[0]`, clears stale state across invalidation/deletion/org switch, surfaces mismatch warnings with `Return to cited version` and `Inspect cited version`, introduces a responsive list/detail split, and leaves download-ticket, upload, search, governance, and guided `scopedProject` isolation unchanged. [Current candidate handoff](handoffs/LATEST.md#sol-62-candidate--document-library-cited-source-location)

## Sol 6.2 candidate — Assessment answer navigation

The assessment answer area shows authorized required-answer progress and provides keyboard-accessible dimension and next-unanswered links. The existing controls stay mounted and navigation preserves autosave, review, scoring, attachments, and permissions.


## Sol 6.2 candidate — Daily capacity review

Resource planning shows full-interval allocated hours, available hours, confirmed overload and calendar coverage. The day inspector and review filters reuse the authorized daily response. Focus returns to the opening day, while weekly reconciliation, team privacy and staffing workflows keep their existing behavior.


## Sol 6.2 candidate — Work board views and opt-in lane browsing

In the isolated Sol 6.2 candidate, `/projects/[id]?kind=work_items` adds `project-board.tsx` with a zero-write **Board / List** toggle, preserves the default current-page board (zero extra requests), and introduces an opt-in **Browse by status** switch (hidden in `guided` mode) issuing bounded 20-row live reads per applicable lane with independent error/retry/empty/paging states, bounded last-page retry, stale-response cancellation across org switches, read-only Viewer details, and all edits retained on `RecordEditor` (`409` / `412` / `blocked`). [Current candidate handoff](handoffs/LATEST.md#sol-62-candidate--work-board-views-and-opt-in-lane-browsing)

## Sol 6.2 candidate — Project workspace seven-section navigation

In the isolated Sol 6.2 candidate, `/projects/[id]` adds `project-workspace.tsx` and optional `prefetched` briefing sharing in `project-briefing.tsx` to connect `Overview`, `Work items`, `Milestones`, `Risks`, `Finance`, `Staffing`, and `Evidence`, provide a keyboard-reachable `Jump to delivery sections` focus jump, surface four KPI drilldown cards plus latest update and milestone timeline table, lazy-load read-only project evidence, and preserve all 15/14 canonical `Delivery sections` buttons, deep links, guided mode, and role permissions. [Current candidate handoff](handoffs/LATEST.md#sol-62-candidate--project-workspace-seven-section-navigation)

## Sol 6.2 candidate — Projects directory table and grid views

In the isolated Sol 6.2 candidate, `/projects` adds `project-directory.tsx` with a **Portfolio** selector, page-scoped **Filter health (on this page)** control, local **Grid / Table** switch (**Table** default preserving `.data-table` semantics and exact row actions), bounded `command/snapshot`, portfolio, and owner joins, truthful overrun/partial/zero-budget/unavailable displays, `portfolioReady` initial-scope protection, and snapshot `503`/`401` resilience without modifying the project detail editor. [Current candidate handoff](handoffs/LATEST.md#sol-62-candidate--projects-directory-table-and-grid-views)

## Sol 6.2 candidate — Portfolios comparison and allocation

In the isolated Sol 6.2 candidate, `/portfolios` adds `PortfolioComparison` with the **Activity period** control, single-snapshot responsive 3→2→1-column card grid scoped to the current server page, exact-decimal **Portfolio allocation** table separating currencies and flagging overruns/partial ledgers/zero-budget unknowns, stale-request guards on both snapshots and on-demand `Budget totals` summaries, and preserved `Programs`, `Goal alignment`, `DataTable` actions, and Presentation `PortfolioDashboard`. [Current candidate handoff](handoffs/LATEST.md#sol-62-candidate--portfolios-comparison-and-allocation)

## Sol 6.2 candidate — Dashboard priority review overview

In the isolated Sol 6.2 candidate, `WorkspaceHome` replaces the duplicate hero project count with snapshot timestamp/timezone/scope context, deterministically prioritizes the charcoal **Projects to review** queue with **Show all N to review** focus transfer, adds a **Health** / **Spend** toggle separating currencies and withholding misleading ring shares for adjustments/partial/missing/nonpositive totals, and adds bounded owner lookup plus **Budget used** to **Projects in focus**. [Current candidate handoff](handoffs/LATEST.md#sol-62-candidate--dashboard-priority-review-overview)

## Sol 6.2 paged scope choices

Dashboard and Command center can find additional authorized portfolios and personal saved views from the existing scope selectors.


## Sol 6.2 candidate — Command center scoped views

In the isolated Sol 6.2 candidate, `/command-center` validates incoming `portfolio`, `start`, and `end` parameters before fetching, handles portfolios beyond option 100, isolates stale refreshes and delayed exports, preserves dashboard links from `WorkspaceHome` and `PortfolioDashboard`, and delivers four scoped views with KPI tiles and separate-currency totals. [Current candidate handoff](handoffs/LATEST.md#sol-62-candidate--command-center-scoped-views)

## Sol 6.2 candidate — diagnosis request isolation

In the isolated Sol 6.2 candidate, the Dashboard diagnosis drawer scopes AI requests by drawer, organization, project, and model with a request generation counter and `AbortController`, prevents stale paints and late overwrites, shows reported versus computed health and timestamps, and restores focus cleanly if the opener disappears. [Current candidate handoff](handoffs/LATEST.md#sol-62-candidate--diagnosis-request-isolation)

## Sol 6.2 candidate — exact record citations

In the isolated Sol 6.2 candidate, linking to a supported project record identifies the exact authorized record and retains the existing paginated list.

**Document ID:** `DOC-03`  
**Classification:** Operational Ground Truth Snapshot  
**Audit Timestamp:** 2026-11-11  
**Repository Branch / Checkpoint:** `codex/ai-ppm-structure-cleanup` at `db566b9` (Main merged at `81b08e8` via PR #8)  
**Normal Database Schema:** `0020_guided_cloud_timeout`  
**Optional Tested Schema:** `0021_model_registry` (isolated disposable `ppm_test` only)  
**Primary AI Accuracy Gate (AT17):** **BLOCKED**

---

## Isolated Sol 6.2 candidate

The shared workspace layout keeps the organization selector, scoped page search, notifications, guides and account actions while adapting its desktop rail to a modal drawer through 1030 px. [Current candidate handoff](handoffs/LATEST.md#sol-62-candidate--shared-workspace-navigation)

## 1. Overall System Health & Status Summary

The **AI-PPM Platform** is currently in an advanced development state with a verified operational foundation, rich multi-tenant business logic, deterministic governance, and extensive test coverage.

- **Backend Architecture:** Mature. All 129 feature HTTP handlers are thin adapters delegating to operations across 12 domain packages. 100% of static checks pass.
- **Frontend Architecture:** Modern and responsive. Next.js 16 / React 19 App Router with 17 active routes, accessible components, light/dark themes, and command palette.
- **Database Layer:** Stable at schema revision `0020_guided_cloud_timeout` across 86 SQLAlchemy metadata tables with composite foreign keys and PostgreSQL Row-Level Security (RLS).
- **Background Workers:** Healthy. Celery worker and beat scheduler running against Redis with durable outbox and generation-fenced leases.
- **AI & ML Runtime:** Controlled and gated. Deterministic baselines and fallback engines operate reliably. Live cloud model calls are bounded by $0 spending policies and strict quotas. Real-model semantic qualification (**Gate AT17**) remains strictly **BLOCKED**.

---

## 2. Status Categorization of Features

Every capability in the repository is audited and classified into one of six precise states:

```
[IMPLEMENTED]          Verified working code with passing automated tests and evidence.
[PARTIALLY IMPLEMENTED] Working slice exists, but dependent requirements remain incomplete.
[PLANNED]              Specified in roadmap/backlog but no verified implementation exists.
[BROKEN]               Confirmed defect in existing code or regression under known input.
[UNVERIFIED]           Code exists, but cannot be certified in live environments (e.g. lacks credentials).
[NOT APPLICABLE]       Out-of-scope requirement or deprecated architecture.
```

### A. Core Foundation & Security
- **Multi-Tenant Organization Isolation [IMPLEMENTED]:** PostgreSQL RLS with `set_config('ppm.organization_id', ..., true)`.
- **Identity & Session Management [IMPLEMENTED]:** Bcrypt hashing, HS256 JWT access cookies (10m), 7-day server sessions, constant-time dummy comparisons.
- **CSRF Protection & Security Headers [IMPLEMENTED]:** Double-submit `ppm_csrf` cookie matched against `x-csrf-token`, origin validation, `no-store`, `nosniff`, `no-referrer`.
- **Account Mail & Password Recovery [IMPLEMENTED]:** Real Gmail SMTP delivery with STARTTLS (587), templated notifications, rate limiting.
- **Passkey / WebAuthn Authentication [PLANNED]:** Scheduled for Sprint 22.

### B. Project Portfolio Management (Delivery)
- **Portfolio & Project Hierarchy [IMPLEMENTED]:** Full CRUD for portfolios, programs, projects, milestones, and deliverables. The local portfolio page includes an evidence-based project health chart and attention list.
- **Optimistic Concurrency & Revision Locking [IMPLEMENTED]:** Integer `revision` check on mutations; returns HTTP 412/428 on stale updates.
- **Append-Only Record Audit Trail [IMPLEMENTED]:** `ppm_record_audit` logs actor, timestamp, action, and correlation `request_id`.
- **Idempotency Safeguards [IMPLEMENTED]:** `ppm_idempotency_keys` prevents duplicate processing of retried mutations.
- **Multi-Level Approval Workflows [PLANNED]:** Scheduled for Sprint 15.

### C. Resource Planning & Capacity
- **Workforce Resource Profiles [IMPLEMENTED]:** Role, skills, availability percentage, and cost rates.
- **Capacity Calendars & Working-Day Math [IMPLEMENTED]:** Working-day calculation excluding weekends and declared leave periods.
- **Team Allocations & Overload Heatmaps [IMPLEMENTED]:** Daily/weekly allocation aggregation.
- **Sensitive Actual Effort Privacy [IMPLEMENTED]:** Explicit separate permission required to query `ppm_effort`.
- **Time Machine Simulation [PLANNED]:** Scenario resource simulations scheduled for Sprint 17.

### D. Assessment Engine
- **Framework Builder & Rubrics [IMPLEMENTED]:** Dynamic dimensions, questions, weightings, and rubric levels.
- **Immutable Published Versions [IMPLEMENTED]:** Published frameworks freeze into JSONB snapshots (`ppm_framework_versions`).
- **Autosave & Assignment Lifecycle [IMPLEMENTED]:** Draft autosaving, distinct respondent/reviewer assignments.
- **Weighted Deterministic Scoring [IMPLEMENTED]:** Pure Python scoring algorithms with separate coverage percentages.
- **Private Evidence Attachments [IMPLEMENTED]:** Scoped upload, quarantine, malware scan, and reviewer release.
- **Cross-Department Cohort Comparisons [IMPLEMENTED]:** Historical score comparisons across organizations.
- **AI Semantic Assessment Suggestions [UNVERIFIED / BLOCKED]:** Requires Gate AT17 qualification; currently falls back to deterministic suggestions.

### E. Document Evidence & OCR
- **Multi-Format Document Library [IMPLEMENTED]:** PDF, DOCX, TXT, images with versioning and retention holds.
- **Malware Scanning (ClamAV) [IMPLEMENTED]:** Private file upload scanned via ClamAV daemon (`:3310`).
- **Text Extraction & Tesseract OCR [IMPLEMENTED]:** `pypdf` extraction and Tesseract OCR for scanned PDFs and image files.
- **Keyword Retrieval & Citation Chunking [IMPLEMENTED]:** Exact character spans, paragraph/page locations, and signed 60s download tickets.

### F. Command Center & Metrics
- **Executive Portfolio Dashboards [IMPLEMENTED]:** Executive, Financial, Schedule, and Quality views.
- **Explainable Metric Calculations [IMPLEMENTED]:** Strict arithmetic differentiating missing inputs ("Unknown") from zero.
- **Source Fact Drawer [IMPLEMENTED]:** Interactive slide-over showing exact data lineage for every card.
- **Frozen Baseline Snapshots [IMPLEMENTED]:** Point-in-time portfolio freeze.

### G. Integrations & Background Workers
- **Celery / Redis Pipeline [IMPLEMENTED]:** Durable background tasks, periodic reconciliation beat (10s).
- **Transactional Outbox & Generation Leases [IMPLEMENTED]:** Durable jobs with worker lease fencing and auto-recovery.
- **External Connectors (Jira / GitHub) [UNVERIFIED]:** Verified against synthetic labeled fixtures; live sync requires real credentials.

### H. AI & Agent Architecture
- **9 Specialist Roles [IMPLEMENTED]:** Financial, Schedule, Sentiment, Risk, Resource, Governance, Agile Coach, PMO, Executive.
- **Deterministic Baseline Engine [IMPLEMENTED]:** Pure Python fallback baselines for all 9 roles.
- **Native AI Adapters [IMPLEMENTED]:** Direct `httpx` adapters to Gemini, Puter, Groq, Mistral, NVIDIA NIM, and Ollama with JSON schema enforcement.
- **Spend & Quota Guardrails [IMPLEMENTED]:** Default $0 spend cap, free-tier verification, request timeout caps (22s / 60s).
- **Guided Review Observation Selection [PARTIALLY IMPLEMENTED]:** Model selects observation IDs; Python generates all text.
- **Financial Selection Pilot (Sprint 12.1) [COMPLETED / STOPPED]:** Stopped due to timeouts and insufficient data (`human_reviewed=false`).
- **Semantic Model Accuracy (Gate AT17) [BLOCKED]:** Held-out benchmark dataset review pending.

### I. Machine Learning & Forecasting
- **Reproducible Historical Datasets [IMPLEMENTED]:** Point-in-time snapshots, leakage-free temporal splitting.
- **CPU Baseline Models [IMPLEMENTED]:** Scikit-learn pipelines with reproducible model cards.
- **In-Database Model Registry (Sprint 13 / PPM-13-001) [IMPLEMENTED]:** Disabled model registry tables, eligibility rules, and audit logs committed (`d65228b`); verified in disposable tests; models remain hard-disabled.
- **Inference History & Ground Truth (PPM-13-002) [IMPLEMENTED]:** Migration 0022, `ml_inferences`, `ml_ground_truth` tables, domain operations, drift metrics, and contracts committed (`02ee7e7`).
- **Model Evaluation Dashboards (PPM-13-003) [IMPLEMENTED]:** `/ml/registry` dashboard, `ModelRegistryTable`, `EvaluationCard`, `GroundTruthForm` committed (`e045d67`).
- **Local delay demo [IMPLEMENTED]:** Admins can open `/ml/delay` to inspect a held-out synthetic example and recalculate a practice scenario with the saved Ridge fit. This uses a fixed CC0 fixture and does not enable project scoring or promotion.
- **Predictive Risk & Schedule Models [PLANNED]:** Scheduled for Sprint 14.

---

## 3. Critical Technical Debt & Open Gates

1. **Gate AT17 (AI Semantic Evaluation) is BLOCKED:**
   - Corpus `tests/fixtures/agent_v2_cloud_quality.json` is separated into 54 calibration and 54 held-out cases.
   - Hold-out quarantine strictly forbids prompt tuning against test sets.
   - Requires independent human review before any cloud provider can be promoted for semantic assessment evaluation.
2. **Sprint 13 Completion & Schema Readiness:**
   - PPM-13-001, PPM-13-002, and PPM-13-003 implemented and committed.
   - Normal production/demo head remains `0020_guided_cloud_timeout`; migrations `0021_model_registry` and `0022_inference_feedback` verified in disposable `ppm_test`.
   - Models remain hard-disabled by policy; live serving remains gated on formal qualification.
3. **External Connector Production Credentials:**
   - Jira REST and GitHub Webhook integrations are verified using recorded fixtures. Full end-to-end customer acceptance requires enterprise OAuth credentials.
4. **SSE Scalability Consideration:**
   - Server-Sent Events poll database revisions every 1 second per connected browser tab. Suitable for local/pilot use, but requires Redis Pub/Sub for high-concurrency production deployments.

---

## 4. Immediate Development Priorities

1. **Maintain Sprint 12.1 & PPM-13-001 Integrity:** Keep normal database on 0020 and models disabled.
2. **Execute PPM-13-002:** Implement inference history and ground-truth feedback store.
3. **Execute PPM-13-003:** Implement model evaluation dashboards and private drift monitoring.
4. **Conduct AT17 Independent Review:** Follow the review packet in `docs/verification/at17-qualification/AT17_REVIEW_PACKET.md` to benchmark `risk_extraction` under bounded conditions.
5. **Prepare Sprint 14 Backlog:** Finalize technical designs for predictive delivery risk models.
