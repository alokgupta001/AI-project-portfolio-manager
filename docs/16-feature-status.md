# AI-PPM Comprehensive Feature Status Matrix

## Sol 6.2 candidate — Presentation nine-step review mode

`/present/[id]?step=1..9` renders a dark charcoal stage (`#232520` / `#1c1e19`, `#f7f6ef` ink, `#ffcf65` accent) with exact `{name} · Step X of 9` eyebrow, `Exit`, `Review only` local-mode toggle (OFF by default, never persisted, never a fake Viewer role), adapted step 4/6/7/8 presenter instructions, inline pending-action alerts, dirty-editor discard confirmation modal, and a wrapped bottom control bar (`Restart`, `Back`, nine named `aria-current="step"` progress buttons, `Next`). `Delivery`, `Documents`, and `ProjectChat` accept optional default-false `reviewOnly` and `onStateChange` props that guard both rendering and execution of writes, download-ticket POSTs, document mutations, AI composer sends, and offline records lookup POSTs (using underlined WCAG AA inline links in read-only notices), leaving `/projects/[id]`, `/documents`, and `/ai` unchanged.

## Sol 6.2 candidate — Integrations & jobs error tracing

`/integrations` keeps `Integrations & job activity`, connector creation, credential references, enable/disable, webhook renewal, conflict review, preview, explicit sync, refresh, and authorized cancellation intact while adding `Sync summaries` (`Sources` over supported CSV/GitHub/Jira only, `Rows checked` `"Not reported"` because `position` resets per page, `Accepted` summed only over final authorized imports with excluded counts and time range stated, and `Needs review` deduplicated by `(job, page, row)` with unlocated job-level errors separated from preview validation), a keyboard-scrollable `Sync history table` separating authorized imports from unavailable/deleted connectors, null-linked jobs, and unrelated ML jobs, sanitized expandable row issues and unlocated errors, and hardened SSE/concurrency handling (`Last-Event-ID`, `seenSeq` dedupe, `resync_required` reconciliation, `access_revoked` clearing protected detail and surfacing a persistent status notice while stopping reconnect, delayed-snapshot abort on job/org change, and `submittingRef` duplicate-click locks in both `integrations.tsx` and `connector-controls.tsx`).

## Sol 6.2 candidate — History and model registry evidence

History and Model registry remain separate authorized routes. The History model card compares explicit validation metrics and labels held-out evaluation separately. Registry detail requires matching run and project identities. Serving controls, private evaluation data, server governance and existing write contracts retain their current boundaries.


## Sol 6.2 candidate — ML forecast labels and limitations

`apps/web/components/forecast-labels.ts` centralizes `MilestoneForecast` validation and copy for `ProjectBriefing`, `ProjectDiagnosisModal`, and `ProjectChat`. `ProjectBriefing` renders a responsive two-column forecast layout (`project-briefing.module.css`, collapsing at `<= 840px`) pairing named milestone, ISO due date, rounded probability bar (`0` valid), `<Badge>Synthetic training data</Badge>`, and visible `"Accuracy on real projects is unmeasured."` with a separate `Forecast inputs` panel showing timezone-qualified `generated_at`, `model_version`, readable feature units (omitting `critical` when absent), underlined links (`link-in-text-block` AA compliant), and expandable `Model evaluation` (`model_brier`, `baseline_brier`, `train_size`, `test_size`). `ProjectDiagnosisModal` now distinguishes `insufficient` (`"More project data needed."`, `role="status"`) from `unavailable` / invalid (`"Model unavailable."`, `role="alert"`, no `%`) and keeps transport errors separate. `ProjectChat` applies the same caveat, status prefixes, timezone timestamp, and evaluation summary while keeping turn attribution and links intact. `delivery.tsx` `forecastView` adds `History & models` (`/ml`) while preserving `AI Chat` and `Present project`.

## Sol 6.2 candidate — Agents & reviews evidence inspection

`Agents` retains the `Agents & recommendation center` entry, analysis setup, pagination, cancellation, guided checklist, and `SelectionPilot`, and adds the **Agents & reviews** two-pane queue (`apps/web/components/agents.module.css`, collapsing to reading order at `<= 840px`) scoped strictly to the authorized `AnalysisView`. `All`, `Pending`, `Accepted`, and `Dismissed` (`rejected` label) filters count once per item from `latestReview` (max `revision`) and announce fallback selection changes via `role="status"`. Selection keys `(runId, itemKind, key)` and resets drafts on change; `detailLoading` stays separate from `busy` so users can abort stalled detail GETs by opening another run; 1500 ms polling stops on terminal status or `401`/`403`/`404`; and `scopeKey` (`organization_id:id`) clears prior details and cancels in-flight requests. `resolveSpan` enforces same-run uniqueness, integer bounds, and exclusive `Array.from(source.text)` Unicode code-point slicing with literal text and no synthesized Documents links. Review submission guards double activation synchronously via `submittingRef`, validates `1–1000` char reasons and optional `0–100` (4-decimal) suggestion scores without silent truncation, preserves `If-Match` / `idempotency-key` / encoded `item.key` payloads, and handles `412`/`428` by preserving draft text and reloading the authoritative revision with no auto-retry.

## Sol 6.2 candidate — AI Chat inspectable source trail

Each `/ai` reply now orders provider/model attribution (retained when switching selector) and plain-text `answer.answer` before `"From current records"`; empty answers lead directly with claims, and answers with neither claims nor forecasts state `"No linked records were returned for this reply."` without a verified badge. Per-turn `List` / `Table` buttons (`aria-pressed`, keyed by `answer.turn` inside `AssistantTurn`) toggle only that turn with zero requests while preserving the `table`/`tabular` default and `Record evidence table` region. Individual claims retain full original source mappings, while the expandable `Sources` disclosure below each reply deduplicates by `(kind, project_id, id, document_id)` with counting unit and duplicate-name project disambiguation. `citation()` validates allowed kinds, UUIDs, and required `document_id` for `document_citation`, rendering missing/invalid targets as generic unavailable text without leaking names or untrusted links. Available forecasts display `<Badge>Synthetic training data</Badge>`; unavailable/insufficient forecasts display only the server reason without `%`.

## Sol 6.2 candidate — AI Chat composer drafts and send controls

`/ai` offers three scope-aware starter buttons only when the thread is empty (project: health, next milestone, budget; workspace: visible-project prompts) that fill a blank draft and focus `Message` with zero implicit POSTs. The textarea grows from ~2 to ~6 lines before scrolling internally (`maxLength={1500}`, quiet count from `1200`), keeps `Enter` for newlines, submits on guarded `Ctrl+Enter`/`Cmd+Enter` (ignoring IME, repeat, `Alt`, and `Shift`), and renders a circular `Send message` arrow right-aligned at all widths (`320px`–`1440px`). Single active request identity (`requestSeqRef`, `activeReqRef`) and `draftRevisionRef` preserve newer typing and deliberate clearing across late success, `503` failure, explicit `Retry message` (invalidated on scope/model/parent change), and local `Stop waiting` abort (never claiming server cancellation), retaining the last `20` completed turns with non-live transcript history and reduced-motion-aware `Jump to latest`. Source disclosures remain deferred to Prompt `03`. One owner-approved `toBeEnabled()` wait was added in `tests/browser/assessment.spec.ts` (preserving every assertion and leaving `assessments.tsx` untouched) for the pre-existing `await load()` focus race.

## Sol 6.2 candidate — AI Chat conversational layout

`/ai` renders a single slim chat header with **AI Chat**, authorized project scope badge, **Change project** `<details>` disclosure wrapping the unchanged `RecordSelect`, **Operations & evidence** anchor targeting `#ai-operations-heading`, and **New chat**. A centered `760px` column hosts the `"What would you like to review?"` empty state (using the existing `ai` icon; interactive quick starters and source disclosures remain deferred to Prompts `02` and `03`), right-aligned user bubbles (`<= 78%`), unboxed assistant turns with provider/model attribution, and preserved tables, claims, forecasts, links, and `.chat-answer`. The normal-flow composer footer pairs **AI model** + `Local`/`Cloud` mode badge with **Send message**, keeping **Offline records lookup** outside `<form>`, all operations controls mounted below with **Back to AI Chat**, and guided step 8 embedded cleanly.

## Sol 6.2 candidate — Document library cited source location

`/documents` places the **Cited source location** panel directly below the heading for direct `?project=&citation=&document=` links (hidden without citation parameters and in guided `scopedProject` mode), validates exact UUIDs, returned chunk/document IDs, project scope, and ready version identity, clears stale citations across invalidation/deletion/org switch, displays literal pre-wrapped excerpts with expandable **Version metadata** checksums, highlights version mismatches with **Return to cited version** and **Inspect cited version** (keeping later-page excerpts visible and issuing zero download tickets), and arranges **Find sources** and **Selected source details** in a responsive split layout while preserving existing table cells, upload, search, preview pagination, governance, and verified download flows.

## Sol 6.2 candidate — Assessment answer navigation

The assessment answer area shows authorized required-answer progress and provides keyboard-accessible dimension and next-unanswered links. The existing controls stay mounted and navigation preserves autosave, review, scoring, attachments, and permissions.


## Sol 6.2 candidate — Daily capacity review

Resource planning shows full-interval allocated hours, available hours, confirmed overload and calendar coverage. The day inspector and review filters reuse the authorized daily response. Focus returns to the opening day, while weekly reconciliation, team privacy and staffing workflows keep their existing behavior.


## Sol 6.2 candidate — Work board views and opt-in lane browsing

`/projects/[id]?kind=work_items` provides a zero-write **Board / List** switch, preserves the default current-page board with card metadata (optional due date, priority, authorized owner fallback, textual `Blocked` badge), and adds opt-in **Browse by status** per-lane 20-row server paging (`backlog`, `ready`, `in_progress`, `done`, honoring active status filter, hidden in `guided` mode) with independent loading, error+Retry, empty, contextual paging, bounded last-page retry, manual refresh, org-switch cancellation, read-only `Work item details` modal for Viewers, and all writes routed through the existing `RecordEditor` with live transition and revision enforcement.

## Sol 6.2 candidate — Project workspace seven-section navigation

`/projects/[id]` connects all seven primary sections (`Overview`, `Work items`, `Milestones`, `Risks`, `Finance`, `Staffing`, `Evidence`) alongside a scoped project header, bounded switcher, `Jump to delivery sections` focus jump, single shared briefing request, four drilldown KPI cards (using `briefing.project` rather than nullable `summary.computed_health`), bounded latest status update and milestone timeline table, exact-decimal per-currency Finance summary, project-only Staffing warning with Resource planning link, Risk factors summary, and lazy-loaded read-only Evidence (`GET /api/v1/documents?project_id=&limit=20`). All 15/14 canonical `Delivery sections` buttons, order, `aria-pressed`, deep links, guided mode, and edit/history/archive controls remain intact.

## Sol 6.2 candidate — Projects directory table and grid views

`/projects` defaults to the accessible **Table** (`.data-table`) layout and offers an opt-in responsive 3→2→1 **Grid** view sharing the same server page, IDs, filters, and actions with zero refetch on toggle. Bounded joins display portfolio names, owner names (or `Unassigned` / `Unavailable`), computed and reported health independently (with discrepancy flags), separate-currency spend/approved amounts, and **Budget used** bars preserving overrun text, partial ledgers, and zero-budget unknowns. Health refinement stays explicitly labeled **On this page** without sending unsupported delivery parameters or disabling pagination.

## Sol 6.2 candidate — Portfolios comparison and allocation

`/portfolios` delivers organization-scoped **Activity period** selection (`30` / `90` / `365` days), single bounded `command/snapshot` partitioning by `portfolio_id`, responsive 3→2→1-column cards keyed by record ID (distinguishing duplicate names and hiding unauthorized portfolios), exact-decimal **Portfolio allocation** with separate currencies, negative remaining overruns, explicit partial-ledger and zero-budget unknowns, stale period and summary cancellation, preserved `View projects` and scoped `Command center` links, and intact `Programs`, `Goal alignment`, and directory CRUD/audit flows.

## Sol 6.2 candidate — Dashboard priority review overview

Dashboard overview (`/`) provides a compact header with snapshot/timezone/scope context, four summary controls with active shape/text state, **Health** / **Spend** chart switching with multi-currency signed-text fallback, deterministic priority review sorting (`Red → Amber → other flagged`, overdue critical descending with missing last, discrepancy, name/id) with **Show all N to review** focus move, bounded `O(1)` owner display, and **Budget used** preserving over-budget percentages above 100%.

## Sol 6.2 paged scope choices

Find more searches and pages through authorized scope choices when the existing first page is incomplete.


## Sol 6.2 candidate — Command center scoped views

Command center adds four scoped views (`Executive`, `Delivery`, `Risk`, `Resource`), four KPI summary tiles, URL boundary validation with reset, authorized >100 portfolio lookup, separate-currency financial summary, exact milestone links, risk-category filtering, and stale-refresh/export cancellation while keeping live hooks and APIs unchanged.

## Sol 6.2 candidate — diagnosis request isolation

The isolated Dashboard diagnosis drawer isolates AI diagnosis responses per open drawer, organization, project, and selected model, aborts superseded runs, handles aborts silently, displays reported versus computed state and evidence timestamps, and preserves deterministic health and ML evidence plus the separate Command center read-only evidence drawer.

## Sol 6.2 candidate — exact record citations

The isolated project citation flow shows the authorized record and revision. Project scope and archival status are checked before rendering linked content. The list stays usable if the link is stale or unavailable.

**Document ID:** `DOC-16`  
**Classification:** Feature Audit & Traceability Matrix  
**Status Standard:** Evidence-Driven Repository Audit  
**Audited Date:** 2026-11-11  

---

## 1. Feature Status Classification Definitions

Every functional area is evaluated against the local repository and assigned one of six precise states:

| Status Code | Meaning |
| --- | --- |
| **`IMPLEMENTED`** | Functionality exists, is connected end-to-end, and has passing tests. |
| **`PARTIALLY IMPLEMENTED`** | Core components exist, but critical flows or dependent gates remain open. |
| **`PLANNED`** | Defined in roadmap/specifications, but no verified implementation exists in repository. |
| **`UNVERIFIED`** | Code exists, but cannot be validated without external credentials or human review. |
| **`BROKEN`** | Existing code has a confirmed defect or failing regression test. |
| **`NOT APPLICABLE`** | Out-of-scope requirement or deprecated architecture. |

---

### Shared navigation candidate

The Sol 6.2 shell updates the workspace rail and mobile navigation drawer for the existing routes. Current role visibility, nested route labels, theme preference and keyboard access are part of the shell acceptance check. [Candidate handoff](handoffs/LATEST.md#sol-62-candidate--shared-workspace-navigation)

## 2. Comprehensive 22-Category Feature Audit

| Category # | Feature Area | Business Purpose | User Roles | Backend Module | Frontend Component | Database Tables | AI / ML Usage | Status | Testing Status | Known Limitations / Remaining Work |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **01** | Authentication & User Management | Secure user signup, login, session lifecycle, password recovery. | All Roles | `modules/identity` | `app/login/`, `app/account/` | `users`, `sessions`, `identity_challenges` | None | **IMPLEMENTED** | `test_identity.py`, `test_account_mail.py` | Requires SMTP setup for email; local mode uses console link. |
| **02** | Organization & Multi-Tenancy | Isolate organizational data and manage multi-tenant switching. | Admin | `modules/identity` | `app/organization/`, `shell.tsx` | `organizations`, `memberships` | None | **IMPLEMENTED** | `test_identity.py`, `identity.spec.ts` | Complete. RLS enforced at PostgreSQL level. |
| **03** | Role-Based Access Control (RBAC) | Enforce role permissions (Admin, PM, RM, PMO, Viewer, Auditor). | All Roles | `modules/identity` | `shell.tsx`, `ui.tsx` | `memberships.role` | None | **IMPLEMENTED** | `test_identity.py`, `permissions.md` | Complete. Explicit project grants take precedence over role. |
| **04** | Enterprise Assessment Engine | Execute structured organizational maturity assessments. | PM, Admin | `modules/assessments` | `app/assessments/`, `assessments.tsx` | `ppm_assessments`, `ppm_assessment_answers` | None | **IMPLEMENTED** | `test_assessment.py`, `assessment.spec.ts` | Complete. Respondent cannot review own assessment. |
| **05** | Assessment Framework Builder | Create and edit custom organizational maturity frameworks. | Admin | `modules/assessments` | `assessments.tsx` | `ppm_frameworks`, `ppm_framework_questions` | None | **IMPLEMENTED** | `test_assessment.py` | Complete. Supports custom dimensions, weights, rubrics. |
| **06** | Dynamic Assessment Questions | Multi-type question rendering (Numeric, Rubric, Multi-choice, Text).| PM | `modules/assessments` | `assessments.tsx` | `ppm_framework_questions` | None | **IMPLEMENTED** | `assessment.spec.ts` | Complete. Auto-calculates coverage vs. answer completeness. |
| **07** | Department-Level Assessment | Conduct department-specific assessment instances and comparisons. | Admin, PM | `modules/assessments` | `assessments.tsx`, `app/workspace/` | `ppm_assessments` | None | **IMPLEMENTED** | `test_assessment.py` | Complete. Historical cohort comparison across departments. |
| **08** | Maturity Scoring & Analytics | Weighted score calculations, dimension averages, radar charts. | Admin, PMO | `modules/assessments` | `assessments.tsx` | `ppm_assessment_scores` | None | **IMPLEMENTED** | `scoring.py` unit tests | Complete. Scores freeze permanently into immutable JSONB. |
| **09** | AI Semantic Assessment Evaluation | Evaluate narrative answers against rubrics using LLMs. | PMO, PM | `modules/agents`, `modules/ai` | `agents.tsx` | `agent_analyses` | Gemini / Puter | **UNVERIFIED / BLOCKED** | Labeled fixtures pass | **Gate AT17 BLOCKED**. Cloud quality held-out review pending. |
| **10** | AI PMO Intelligence Assistant | Natural language query interface over project evidence. | All Roles | `modules/ai` | `app/ai/`, `ai.tsx` | `ai_runs`, `ai_answers` | Gemini Free-Tier | **PARTIALLY IMPLEMENTED**| `test_ai.py`, `test_gemini.py` | Gemini smoke test verified; broad copilot scheduled Sprint 14. |
| **11** | Multi-Agent Intelligence System | 9 read-only specialist roles analyzing delivery health. | All Roles | `modules/agents` | `app/agents/`, `agents.tsx` | `agent_tasks`, `agent_sections` | 9 Specialist roles | **IMPLEMENTED** | `test_agents.py`, `test_agent_planner.py` | Baseline engine verified; cloud models governed by Gate AT17. |
| **12** | Enterprise Project Management | Manage project hierarchy, milestones, work packages, deliverables.| PM, Admin | `modules/delivery` | `app/projects/`, `delivery.tsx` | `ppm_projects`, `ppm_milestones` | None | **IMPLEMENTED** | `test_delivery.py`, `delivery.spec.ts` | Complete. Optimistic locking with revision tokens (412/428). |
| **13** | Project Portfolio Management | Group projects into strategic portfolios and programs. | PMO, Admin | `modules/delivery` | `app/portfolios/`, `delivery.tsx` | `ppm_portfolios`, `ppm_programs` | None | **IMPLEMENTED** | `test_delivery.py` | Complete. Hierarchical rollups and budget allocations. |
| **14** | Project Dashboards & Views | Executive, Financial, Schedule, and Quality portfolio views. | All Roles | `modules/command` | `app/command-center/`, `app/portfolios/` | `ppm_command_snapshots`, `ppm_saved_views`| None | **IMPLEMENTED** | `test_command.py`, `command.spec.ts` | The portfolio health chart and attention list link to the authorized Command Center facts. |
| **15** | Resource Planning & Allocation | Plan staffing, workload balancing, and working-day calendars. | Resource Mgr | `modules/capacity` | `app/resources/`, `capacity.tsx` | `ppm_resources`, `ppm_allocations` | None | **IMPLEMENTED** | `test_capacity.py`, `capacity.spec.ts` | Complete. Actual effort (`ppm_effort`) gated by privacy policy. |
| **16** | Risk & Issue Management | Track delivery risks, blockers, mitigations, and issue severity. | PM, PMO | `modules/delivery`, `modules/command` | `delivery.tsx`, `command-center.tsx` | `ppm_risks`, `ppm_issues` | Risk agent | **IMPLEMENTED** | `test_delivery.py`, `test_command.py` | Complete. Quantitative risk scoring and mitigation tracking. |
| **17** | Delivery Performance Monitoring | Budget burn rate, schedule variance, milestone slippage tracking. | PMO, PM | `modules/delivery`, `modules/command` | `command-center.tsx` | `ppm_records` | None | **IMPLEMENTED** | `test_delivery.py` | Complete. Strict math differentiating "Unknown" from zero. |
| **18** | Reports & Analytics | Export portfolio snapshots, CSV/JSON downloads, audit reports. | PMO, Auditor | `modules/command` | `command-center.tsx` | `ppm_command_snapshots` | None | **IMPLEMENTED** | `test_command.py` | Complete. Scheduled PDF reports planned for Sprint 21. |
| **19** | Notifications & Reminders | Real-time workspace notifications, pending tasks, inbox drawer. | All Roles | `modules/workspace` | `pilot.tsx` (PersonalFeed) | `notification_receipts` | None | **IMPLEMENTED** | `pilot.spec.ts` | Complete. SSE updates feed; scheduled emails planned Sprint 21. |
| **20** | Administration & Configuration | Configure currency, timezone, custom fields, member roles. | Admin | `modules/identity`, `modules/workspace` | `app/organization/` | `organizations` | None | **IMPLEMENTED** | `test_identity.py` | Complete. Global config stored in organization metadata. |
| **21** | External Integrations | Connectors for Jira, GitHub, CSV imports, durable outbox. | Admin | `modules/integrations` | `app/integrations/`, `integrations.tsx` | `ppm_integrations`, `ppm_durable_jobs` | None | **PARTIALLY IMPLEMENTED**| `test_jobs.py`, `test_integration.py` | Verified against synthetic fixtures; live cloud credentials open. |
| **22** | Infrastructure & Deployment | Docker Compose containerization, health probes, CI/CD workflows. | Operator | `infra/`, root | `compose.yaml`, `app/system/` | `foundation_state` | ClamAV scanner | **IMPLEMENTED** | `npm run check:static`, GitHub Actions | Complete. Pinned image digests; automated migration checks. |
| **23** | Model Registry & Feedback Store | In-database registry, qualification state machine, inference audit logging, actuals feedback, drift calculation. | Admin | `modules/ml` | `app/ml/registry/`, `ml-registry.tsx` | `ml_registry`, `ml_registry_heads`, `ml_registry_events`, `ml_inferences`, `ml_ground_truth` | Scikit-Learn baselines | **IMPLEMENTED** | `test_model_registry.py`, `test_inference_history.py` | Complete for Sprint 13. Models remain hard-disabled until formal Gate AT17 qualification. |
