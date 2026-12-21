# Latest technical handoff

## Sol 6.2 candidate — Presentation nine-step review mode

`apps/web/components/presentation.tsx`, `apps/web/components/delivery.tsx`, `apps/web/components/documents.tsx`, `apps/web/components/project-chat.tsx`, `apps/web/app/presentation.css`, and new `tests/browser/presentation-mode.spec.ts` (`+2` tests) implement Prompt 15 without modifying backend APIs, generated contracts, schemas, migrations, auth/RLS/CSRF, provider policies, AT17, `project-board.tsx`, or `project-question.tsx`. The dark charcoal stage (`#232520` light / `#1c1e19` dark with `#ffcf65` amber accents) keeps `Exit`, `{name} · Step X of 9`, `Restart`, `Back`, `Next`, `?step=1..9` URL/popstate history, `#presentation-title` focus return, and arrow-key exemptions while adding the wrapped nine-step progress bar (`aria-current="step"`), explicit `Review only` toggle (defaulting OFF on entry/re-entry in React state only), accurate local-UI notice, and adapted presenter copy. Optional default-false `reviewOnly` and `onStateChange` props guard rendering and execution of all embedded write/download/AI submission paths (showing a truthful read-only work-item modal in `Delivery`, underlined WCAG AA notices in `Documents` and `ProjectChat`, and unmounting mutation-capable forms and `<Question>` in Review only mode) while blocking switches/toggles/exits during pending mutations and confirming before discarding dirty editors.

## Sol 6.2 candidate — Integrations & jobs error tracing

`apps/web/components/integrations.module.css` (new), `apps/web/components/integrations.tsx`, `apps/web/components/connector-controls.tsx`, and `tests/browser/integrations.spec.ts` (`+2` tests) implement Prompt 21 without modifying backend APIs, generated contracts, schemas, migrations, auth/RLS/CSRF, provider policies, AT17, or existing accessible labels/Tab order. Added `Sync summaries` (`Sources` strictly over CSV/GitHub/Jira with no Azure DevOps, `Rows checked` `"Not reported"` because `JobView.position` resets per page, `Accepted` summed only over final authorized imports with exact job-set/exclusion counts and time range, and `Needs review` deduplicated by `(job, page, row)` separately from unlocated job-level errors and preview validation), a keyboard-scrollable `Sync history table` handling CSV/GitHub/Jira, hidden/deleted connectors, null-linked jobs, and unrelated `ml_run_id` jobs, textual status pills preserving `partially_succeeded` and unknown statuses, expandable sanitized row issues and unlocated errors (HTML-stripped, token-masked), and hardened SSE progress (`Last-Event-ID`, `Map` sequence deduplication, `resync_required` snapshot reconciliation, `access_revoked` clearing `active`/`stages` while posting a persistent top `role="status"` notice and stopping reconnects, `AbortController` + generation guards across job/org changes, and synchronous `submittingRef` double-click guards in both `integrations.tsx` and `connector-controls.tsx`).

## Sol 6.2 candidate — History and model registry evidence

History and Model registry remain separate authorized routes. The History model card compares explicit validation metrics and labels held-out evaluation separately. Registry detail requires matching run and project identities. Serving controls, private evaluation data, server governance and existing write contracts retain their current boundaries.


## Sol 6.2 candidate — ML forecast labels and limitations

`apps/web/components/forecast-labels.ts` (new), `apps/web/components/project-briefing.module.css` (new), `apps/web/components/project-briefing.tsx`, `apps/web/components/project-diagnosis.tsx`, `apps/web/components/project-chat.tsx`, the `forecastView` branch of `apps/web/components/delivery.tsx`, `tests/browser/redesign.spec.ts`, and `tests/browser/ai.spec.ts` unify `MilestoneForecast` presentation across `/projects/[id]/forecasts`, Presentation step 7, Dashboard `ProjectDiagnosisModal`, and `/ai` chat summaries without altering backend APIs, contracts, `delay-forecast.tsx`, registry endpoints, or model outputs. `describeForecastState` validates finite probabilities in `[0, 1]` (suppressing percentages on invalid values), separates `insufficient` (`"More project data needed."`, `role="status"`) from `unavailable` / invalid (`"Model unavailable."`, `role="alert"`), and keeps transport failures (`briefingError` / `Project evidence unavailable`) distinct. Available states display `<Badge>Synthetic training data</Badge>` (never on unavailable/insufficient states), visible `"Accuracy on real projects is unmeasured."` adjacent to the percentage across desktop and mobile, ISO calendar `due_date`, timezone-qualified `generated_at`, readable feature units, `model_version`, and expandable `Model evaluation` (`model_brier`, `baseline_brier`, `train_size`, `test_size`). Added `text-decoration: underline` on `.metaText a` and `.forecastMainPanel a` after Axe caught `link-in-text-block` contrast on the inline work-items link. `delivery.tsx` `forecastView` adds `History & models` (`/ml`) while keeping `Project overview`, `AI Chat` (preserving `ppm-guard.spec.ts`), and `Present project`. Updated `briefingB.forecast.status` in `redesign.spec.ts` from `"unavailable"` to `"insufficient"` to match its `"Add an unfinished milestone due within 30 days."` reason and existing `P04` assertion.

## Sol 6.2 candidate — Agents & reviews evidence inspection

`apps/web/components/agents.module.css` (new CSS module), `apps/web/components/agents.tsx`, and `tests/browser/agents.spec.ts` add the **Agents & reviews** two-pane evidence and human-review queue inside `Agents` without altering backend APIs, contracts, caller props, permissions, `RecordSelect`, `SelectionPilot`, guided checklists, or the preserved `Run details` tables. `All`, `Pending`, `Accepted`, and `Dismissed` (visual label for `rejected`) filter buttons count each finding and dimension suggestion once from its highest `review.revision`, preserve selection when still visible, or move to the first visible item with a `role="status"` announcement (or empty state). Selection is keyed by `(runId, itemKind, key)` and resets `reason`, `approved`, and review notices on change. `detailLoading` is separated from mutation `busy` so `Open run` remains interactive to cancel stalled reads via `AbortController` and `detailSeqRef`; organization or account switches (`scopeKey`) clear detail, runs, and pending requests; and the 1500 ms polling subscription stops on terminal status or `401`/`403`/`404` without reissuing writes. `resolveSpan` validates unique same-run `EvidenceView.source` matches and checked integer exclusive bounds using `Array.from(source.text)` Unicode code-point slicing, rendering literal text, version, location, and SHA-256 while flagging missing, ambiguous, or invalid spans as unavailable without synthesizing Documents links. Type guard `isSuggestion` separates dimension suggestions (distinct `original_score`, `suggested_score`, `approved_score`, and separate `confidence` `0–1`) from findings while preserving `0` vs `null`. Review submission keeps `selected.can_review`, `item.available`, and `suggested_score !== null` gates, validates `1–1000` character reasons (no `maxLength` truncation) and optional `0–100` scores with at most four decimals (`type="text" inputMode="decimal"`), suppresses duplicate submission via `submittingRef`, keeps encoded `item.key`, `If-Match`, and `idempotency-key` headers on `/agents/runs/{run.id}/reviews/{key}` (sending `approved_score: null` for rejections and findings), and reloads the authoritative revision on `412`/`428` while preserving the draft and requiring a fresh deliberate decision.

## Sol 6.2 candidate — AI Chat inspectable source trail

`apps/web/components/project-chat.tsx`, `apps/web/components/project-chat.module.css`, and `tests/browser/ai.spec.ts` add an inspectable source trail for each chat turn without altering backend APIs, contracts, `RecordSelect`, `Modal`, global `.chat-answer`, `shell.tsx`, `page-guide.tsx`, `presentation.tsx`, or operations controls. Replies render through a keyed child `AssistantTurn` component (`key={answer.turn}`) ordering turn attribution (`provider` / `model` unaffected by selector changes) and plain-text `answer.answer` first (preserving line breaks), followed by separated `"From current records"` claims with independent per-turn `List` / `Table` buttons (`aria-pressed`, preserving the `table`/`tabular` default and keyboard-scrollable `Record evidence table` region with `Finding` and `Source records` headers). Individual claims keep their full un-deduplicated source mapping, while a compact `<details>` `Sources` disclosure below the reply deduplicates strictly by `(kind, project_id, id, document_id)` with counting unit and short project disambiguation for duplicate names. `citation()` enforces an explicit `ALLOWED_SOURCE_KINDS` set (36 contract kinds), UUID validation, required `document_id` for `document_citation`, and same-origin `/` paths, rendering missing/malformed references as generic unavailable text with zero name disclosure or HTML execution and preserving `target="_blank" rel="noopener"` in guided mode. Available forecasts show `<Badge>Synthetic training data</Badge>` and `"estimate trained on synthetic data"`; unavailable/insufficient forecasts omit percentages; replies with neither claims nor forecasts explicitly state `"No linked records were returned for this reply."`. Replaced undefined `var(--bg)` with `var(--surface)` on `.viewToggleBtn[aria-pressed="true"]` and `.sendCircle`, added native disclosure triangles on `.sourcesSummary`, and restored disc bullets on `.claimsList`.

## Sol 6.2 candidate — AI Chat composer drafts and send controls

`apps/web/components/project-chat.tsx`, `apps/web/components/project-chat.module.css`, and `tests/browser/ai.spec.ts` harden draft safety and predictable sending inside `ProjectChat` without altering backend APIs, `ChatInput`, `ChatAnswer`, `RecordSelect`, `Modal`, global `.chat-answer`, `shell.tsx`, `page-guide.tsx`, `presentation.tsx`, or operations controls. Empty threads display three scope-aware starter buttons (`Explain this project's health`, `What is the next milestone?`, `Summarize the budget` for projects; visible-project prompts for workspace) that populate only blank drafts and focus `Message` with zero POSTs. The `Message` textarea auto-grows from `56px` to `160px`, enforces `maxLength={1500}`, shows a quiet counter at `>= 1200`, keeps `Enter` for newlines, adds guarded `Ctrl+Enter`/`Cmd+Enter` submit (ignoring `isComposing`/`keyCode === 229`, `repeat`, `altKey`, and `shiftKey`), shows a short hint below the card, and right-aligns the circular arrow `Send message` control across `320px`–`1440px` (`margin-inline-start: auto`). Ready providers with `models: []` send `model_id: null`; unresolved projects and unavailable providers disable submission in both button and handler. `requestSeqRef`, `activeReqRef`, and `draftRevisionRef` isolate one active attempt so newer typing or deliberate clearing survives late responses, failures, retries, and `Stop waiting` local aborts (notice explicitly states the server may still finish). Failed turns render inline `role="alert"` copy with `Retry message` (targeting the captured `question`/`projectId`/`modelId`/`previousTurn`, invalidated on scope/model/parent changes) and `Dismiss`. Successful replies retain the last `20` completed turns; scrolling stays near-bottom or intentional, otherwise surfacing `Jump to latest` honoring `prefers-reduced-motion` with no `aria-live` on the transcript history. New chat, project switches, and unmount abort pending callbacks cleanly. Source disclosures remain deferred to Prompt `03`. Separately, an owner-approved one-line `await expect(scale).toBeEnabled()` wait was added in `tests/browser/assessment.spec.ts` before pressing `Enter` on `Next dimension` (leaving `assessments.tsx` unchanged and preserving all assertions) because `assessments.tsx:356` displays `Draft saved.` while `await load()` still holds `<fieldset disabled={busy}>`.

## Sol 6.2 candidate — AI Chat conversational layout

`apps/web/components/project-chat.module.css` (new CSS module), `apps/web/components/project-chat.tsx`, and `apps/web/components/ai.tsx` restructure `/ai` into a conversational layout without modifying `record-select.tsx`, `Modal`, global `.chat-answer`, `shell.tsx`, `page-guide.tsx`, `presentation.tsx`, backend APIs, or send/storage behavior. `ChatWorkspace` mounts the single existing `RecordSelect` inside a `<details>` (`Change project`) in a compact scope bar directly above `ProjectChat` (keeping `ProjectChat`'s existing props unchanged and keeping `<option>Workspace</option>` outside the `AI Chat` region), while `ProjectChat`'s slim header presents the `AI Chat` heading, `Scope <name>` badge, `Operations & evidence` anchor (`href="#ai-operations-heading"`), and `New chat`. The keyboard-scrollable transcript (`role="region"`, `aria-label="Chat transcript"`, `tabIndex={0}`) uses a centered `760px` reading column (`16px` / `1.55`), displays the empty welcome (`"What would you like to review?"` with existing `ai` icon), renders right-aligned user bubbles (`<= 78%`) and unboxed left-aligned assistant turns with provider/model attribution, and keeps `AI model`, mode pill, `Send message`, provider status, and `Check provider again` in a normal-flow composer footer (with `Offline records lookup` kept outside `<form>`). `ai.tsx` assigns `id="ai-operations-heading" tabIndex={-1}` and adds `Back to AI Chat` while keeping every operations control mounted and uncoupled from chat scope. Guided step 8 retains its embedded layout. Interactive starters and source disclosures remain deferred to Prompts `02` and `03`.

## Sol 6.2 candidate — Document library cited source location

`apps/web/components/documents.tsx` and scoped `.document-workspace` rules in `apps/web/app/analytics.css` now render the compact **Cited source location** panel directly below `<header>` for direct `?project=&citation=&document=` URLs (`scopedProject` guided mode ignores URL citation state, and URLs without citation parameters make zero citation requests). Lookups validate UUID syntax and returned `chunk.id`, `source.id`, `source.project_id`, and exact ready version (`v.id === chunk.version_id && v.document_id === source.id`, never assuming `versions[0]`), abort/guard stale completions, clear prior content on invalidation, deletion, access loss, retention view switch, and org change, disclose zero metadata on invalid/mismatched/denied/non-ready responses, focus `#cited-source-heading` once if the reader has not interacted, display literal pre-wrapped text with expandable **Version metadata**, expose **Inspect cited version** (preserving later-page excerpts and search hits without issuing download tickets), and surface version-mismatch notices with **Return to cited version**. The library uses a responsive list/detail split (`>= 1181px` side-by-side, stacking below) while keeping table cell semantics, isolated preview errors, upload, keyword search, governance, purge, orphan cleanup, assessment links, and explicit download-ticket flows intact.

## Sol 6.2 candidate — Assessment answer navigation

The assessment answer area shows authorized required-answer progress and provides keyboard-accessible dimension and next-unanswered links. The existing controls stay mounted and navigation preserves autosave, review, scoring, attachments, and permissions.


## Sol 6.2 candidate — Daily capacity review

Resource planning shows full-interval allocated hours, available hours, confirmed overload and calendar coverage. The day inspector and review filters reuse the authorized daily response. Focus returns to the opening day, while weekly reconciliation, team privacy and staffing workflows keep their existing behavior.


## Sol 6.2 candidate — Work board views and opt-in lane browsing

`delivery.tsx` now mounts `ProjectBoard` (`apps/web/components/project-board.tsx`) for project `work_items`. Default mode remains current-page-only with zero extra lane requests and keeps each card `<button>` accessible name strictly equal to `row.data.name` (metadata and textual `Blocked` badge live beside it inside `.work-card-shell`). A zero-write **Board / List** toggle lets users focus the accessible `Work items` register (`List`) or restore the lane region (`Board`). An opt-in **Browse by status** switch (OFF by default and hidden in `guided` mode) issues at most one 20-row `GET /api/v1/delivery/work_items?project_id=&q=&sort=&archived=&status=<lane>&offset=&limit=20` per applicable lane (`backlog`, `ready`, `in_progress`, `done`, honoring `Filter status`), labeled as separate live reads, with manual **Refresh lanes**, independent lane `loading`, `error` + `Retry` (errored lanes never appear empty), `empty`, contextual pagination (`Previous/Next <lane> page`), one bounded last-page retry, offset resets on filter changes, abort/generation guards against stale responses across org/project switches, and responsive 4→2→1-column layout. Writable rows open the existing `RecordEditor` (`409` transition map, `412` stale revision, independent `blocked`, archive/restore, zero optimistic phantom moves); non-writable Viewers open the read-only `WorkItemDetailsModal`.

## Sol 6.2 candidate — Project workspace seven-section navigation

The `/projects/[id]` detail branch of `delivery.tsx` now pairs `project-workspace.tsx` with `ProjectBriefing` (accepting optional `prefetched` state so the detail route issues only one `GET /api/v1/command/projects/{id}/briefing` request while standalone callers keep self-fetching). `ProjectWorkspaceHeader` adds an `All projects` return link, a bounded `Switch project` selector (`delivery/projects?limit=100`, keeping the active ID), portfolio/owner/reported-health context, a keyboard-reachable `Jump to delivery sections` link focusing `#delivery-sections`, and ID-based `ML Forecasts`, `AI Chat`, and `Present project` actions. `ProjectPrimaryNav` connects all seven primary sections (`Overview`, `Work items`, `Milestones`, `Risks`, `Finance`, `Staffing`, `Evidence`) without duplicating buttons inside `<nav aria-label="Delivery sections">`, preserving all 15 (Admin) or 14 (non-Admin) canonical buttons, exact DOM order, `aria-pressed`, deep links (`?kind`/`?record`), guided mode, `Project overview`, and edit/archive/history flows. Overview surfaces four KPI drilldown cards (`Evidence health` from `briefing.project`, `Work completed` from `summary.work_counts`, per-currency `Approved budget` with ledger flags, and `Critical overdue` from the typed `critical` metric), the latest authorized status update labeled with sort/subset scope, and a bounded milestone timeline with an accessible table. Secondary context panels cover exact-decimal Finance totals (noting unavailable line-level spend attribution), project-only Staffing with a `/resources` link, Risk factors from the shared briefing, and lazy-loaded read-only Evidence (`GET /api/v1/documents?project_id=&limit=20` with `/documents?project=<id>`).

## Sol 6.2 candidate — Projects directory table and grid views

The `/projects` directory branch (`top === "projects" && !projectId`) in `delivery.tsx` now pairs `ProjectsHeader` and `ProjectGrid` (`apps/web/components/project-directory.tsx`) with the preserved default `.data-table` layout. Switching between **Table** (default) and **Grid** (responsive 3→2→1 columns) stays purely local, reusing one typed `PageView` and selection model without refetching or resetting pagination. **Filter health (on this page)** filters `discrepancy || Red || Amber` and individual health categories from a single bounded `command/snapshot` (never passed as a delivery query parameter) with explicit `"X of Y on this page · Z total in directory"` counts and preserved paging even when zero rows on the current page match. Bounded `delivery/portfolios?limit=100` (plus single lookup when `?portfolio=<id>` is outside the first 100) and `delivery/people?limit=100` joins surface authorized portfolio/owner names or truthful `Unassigned` / `Unavailable` labels. A `portfolioReady` guard prevents broad unscoped fetches on initial `?portfolio=<id>` loads, reset preserves the active portfolio scope, snapshot failures keep directory operations usable with **Retry health**, and the project detail editor remains untouched.

## Sol 6.2 candidate — Portfolios comparison and allocation

The `/portfolios` delivery branch now renders `PortfolioComparison` (`apps/web/components/portfolio-comparison.tsx`) when the active tab is `portfolios`. It presents the **Portfolios** header with current organization context and **Activity period** selector (`30`, `90`, `365` days), a compact **Portfolio dashboard** section heading (preserving existing heading compatibility without duplicating the `command/snapshot` request), a responsive 3→2→1-column card grid scoped to the current server page keyed by `row.id`, and the **Portfolio allocation** table below. Exact `BigInt` scaled decimal helpers aggregate approved budgets, lifetime recorded spend, period spend, remaining balance (preserving negative overruns), and `ROUND_HALF_EVEN` usage percentages per currency while keeping partial ledgers and zero-budget unknowns explicit and counting `discrepancy || Red || Amber` once per project. Snapshot requests abort and guard against stale period responses, clear prior data on `401` expiry, and leave directory search, paging, editing, history, and on-demand `GET /api/v1/delivery/portfolio-summary/{id}` usable on failure. `delivery.tsx` guards on-demand `Budget totals` summaries against stale responses and displays `as_of`, `remaining`, and `usage_percent`. `PortfolioDashboard` remains untouched for `presentation.tsx`.

## Sol 6.2 candidate — Dashboard priority review overview

`WorkspaceHome` (`/`) now replaces the duplicate hero project count with a shallow header carrying snapshot timestamp, organization timezone, and active scope/window context. The four summary KPI controls (`Visible projects`, `Need attention`, `Healthy projects`, `Health coverage`) display an active pill beside `aria-pressed`. **Portfolio health** adds percentages and a **Health** / **Spend** switch that groups `period_spend` by authorized portfolio (or by project within one portfolio) per currency, falling back to signed text and a table when any adjustment is negative, missing, partial, or nonpositive. The charcoal **Projects to review** card sorts a copy deterministically (`Red`, `Amber`, other flagged; positive overdue critical descending; known 0 before missing; discrepancy first; name/id), never displays `"0 overdue"` when unknown, and provides **Show all N to review** moving focus to `#focus-title`. **Projects in focus** adds bounded `O(1)` owner lookup (`delivery/projects?limit=100` and `delivery/people?limit=100`) and **Budget used** preserving over-budget values above 100% and unknown denominators while keeping `key={portfolio}` so search persists across health bands. All Prompt 08 `ScopedPicker` controls, Prompt 05 `commandHref` links, Prompt 04 diagnosis isolation, tutorial anchors, and existing test selectors are preserved.

## Sol 6.2 candidate — paged scope choices

Dashboard portfolio scope and Command center portfolio and personal view controls retain their initial choices. Find more searches the authorized list with bounded pages. The selected personal view keeps its revision for removal and its own dates, dashboard and portfolio scope. Searches cancel on scope changes and leave the snapshot alone until selection.


## Sol 6.2 candidate — Command center scoped views

`WorkspaceHome` and `PortfolioDashboard` now pass `start`, `end` (excluded), and optional `portfolio` (last for link compatibility) from the current successful `CommandSnapshot` into `/command-center`. `CommandCenter` validates URL filters strictly at mount (UUID, non-repeated keys, valid calendar pair spanning 1–366 days) with an explicit `Reset filters` action and zero broad fallback fetch on bad URLs, looks up valid portfolios outside the first 100 choices, cancels/guards delayed refreshes and exports across scope or organization switches, and adds four KPI summary tiles (`Health score`, clickable `Overdue critical`, separate-currency `Budget`, and `Period spend`) above the `Executive`, `Delivery`, `Risk`, and `Resource` views without altering backend APIs or live hooks.

## Sol 6.2 candidate — diagnosis request isolation

The Dashboard diagnosis drawer (`ProjectDiagnosisModal`) now keys its body to the active organization and project, displays reported versus computed state alongside evidence and source timestamps, clears prior AI output and errors when starting a new run, and guards every AI diagnosis await (`fetch`, JSON parsing, `catch`, and `finally`) with a request generation counter and `AbortController` signal. Closing, switching projects or organizations, or changing models while pending invalidates and aborts the prior request, handling aborts silently. `WorkspaceHome` passes the active organization ID and returns focus to the `Projects in focus` heading if the originating `Diagnose` button disappears while open. Command center retains its separate read-only evidence drawer.

## Sol 6.2 candidate — exact record citations

Project citations open a read-only Linked record section sourced by record ID and validated against the authorized project. Search prefill, server pagination and immutable plan history remain available. Clearing the citation restores the first unfiltered page and preserves the remaining URL context. The isolated stage contains the verification and rollback evidence.

## Sol 6.2 candidate — shared workspace navigation

The shared Shell groups the current workspace, planning, evidence and account destinations. The desktop header keeps the live organization selector and reflects the current page. The compact navigation drawer closes on Escape, outside action, navigation or a resize to desktop. The existing sign-in and presentation entry points continue through their existing identity paths.

The acceptance checks cover registered destinations by role, shell dimensions, modal focus, keyboard search, theme preference, guide anchors and the existing browser regression. Candidate-specific proof and sequence receipts are kept beside the isolated source.

## 9 December 2026 — NVIDIA Build / NIM Nemotron chat provider support

Added `"nvidia"` (`https://integrate.api.nvidia.com/v1`) across `CLOUD_CHAT_ORIGINS`, `compatible_chat_payload` (handling both `"detailed thinking off"` system directive for Llama-Nemotron reasoning models and `"chat_template_kwargs": {"enable_thinking": False}` for Nemotron 3 / Nano models), `ModelProfile`, `ChatProvider`, `chat_provider.py` (both `model-policy-v1` profiles and opt-in `PPM_CHAT_NVIDIA_ENABLED` / `PPM_CHAT_NVIDIA_MODEL` / `PPM_AI_NVIDIA_API_KEY` settings), and `scripts/check_provider_setup.py`. All test and demo Compose overlays force `PPM_CHAT_NVIDIA_ENABLED="false"` and `PPM_AI_NVIDIA_API_KEY=""`. Real keys belong only in ignored `artifacts/local/ai-provider.env`; no live NVIDIA API calls were executed during offline verification and Gate AT17 / `$0` spend bounds remain unchanged.

## 6 December 2026 — main Docker project presentation, forecasts and chat

The [main application](http://localhost:3000) now exposes **ML Forecasts**,
**AI Chat**, and **Present project** in the project workspace. It uses the main
workspace's authorized records. The milestone forecast describes missing
evidence when the project has no unfinished milestone due within 30 days.

The main `compose.yaml` supports the `local-chat` profile. The running stack
uses Qwen3 1.7B in its own internal Ollama service and named model volume.
The ignored local configuration pins the installed weights. The deployment
replaced the main web and API containers using the API's existing overlays.
The PostgreSQL schema remains `0020_guided_cloud_timeout`. Existing database
and object volumes, worker services, and the separate port-3107 instance
continue to run.

Production image builds and three focused provider/forecast tests passed.
An authenticated Chromium run on port 3000 verified the project forecast
view, guide navigation and a real local-model reply. The existing training
project correctly showed the missing upcoming milestone message.
[Main Docker setup](../07-setup-and-deployment/LOCAL-DEVELOPMENT.md#project-forecasts-presentation-and-ai-chat)
records the repeatable setup. The pre-change web and API images are tagged
`before-project-briefing`.

## 6 December 2026 — shared SaaS analytics theme

The original checkout now shows the new [workspace dashboard](http://localhost:3000/)
on port 3000. The screenshot reference informed the cream and amber color
palette, rounded panels, prominent metrics, chart treatment and charcoal review
panel. The app keeps its project navigation and uses live authorized project
metrics throughout. The attention count, filter and review panel now include
both risk categories and reported-health discrepancies.

Shared styling covers the signed-in modules, sign-in and account recovery,
the portfolio dashboard, the model registry and the delay demo. Disposable
Chromium checked 22 screens, layouts at 360, 768 and desktop widths, keyboard
navigation, targeted light and dark accessibility scans, and the project-to-
delay scenario. The Docker build and `npm run check` passed with 446 backend
tests passing, one skipped and 179 integration tests deselected.

Only the web container was replaced. Its main routes and API readiness
returned HTTP 200. The previous image is
`enterprise-ppm-web:before-analytics-theme-20261206-042334`.

## 6 December 2026 — local port-3000 presentation

The original Sprint 13 checkout at `1ab69ed` serves the updated portfolio
dashboard on [port 3000](http://localhost:3000/portfolios). Sign in as Ashu Admin
and select **Try delay prediction** from any visible project, or open the
[delay demo](http://localhost:3000/ml/delay). The Admin demo uses the fitted
Ridge model from the CC0 synthetic capstone experiment. Five open bugs gives
3.10 days and 15 gives 4.92 days with other inputs fixed. The historical case
finished 11 days late. The standardized comparison uses the mean absolute
error in days. The training average scored 3.17 and Ridge scored 3.44.

The health chart, attention list and project links come from a fresh
authorized command snapshot. The delay demo uses only its bundled synthetic
artifact. Neither feature needs database migrations or a model-serving API.
The Sprint 13 registry remains disabled.

`npm run check:static` and `npm run check` passed. The offline backend suite
passed 446 tests, skipped one and deselected 179. The built image passed
disposable Admin and Viewer browser checks. After replacing only the original
web container, login, portfolio, delay and readiness routes returned HTTP 200.
Other service container IDs were unchanged. The local rollback image is
`enterprise-ppm-web:before-local-presentation-20261206-040931`.

## 18 November 2026 — Sprint 13 PPM-13-001, PPM-13-002, and PPM-13-003 completed

**Current task checkpoint:** Sprint 13 core packages PPM-13-001, PPM-13-002, and PPM-13-003 are complete and committed:
- **PPM-13-001 (`d65228b`):** Disabled model registry, immutable evidence digests, append-only transition audit, and state machine (`ml_registry`, `ml_registry_heads`, `ml_registry_events`).
- **PPM-13-002 (`02ee7e7`):** Migration `0022_inference_feedback.py`, `ml_inferences` and `ml_ground_truth` tables with PostgreSQL RLS and composite foreign keys, domain operations (`log_inference`, `record_feedback`, `get_model_drift_metrics`), thin FastAPI router adapters, and synchronized contracts (`openapi.json`, `schema.d.ts`).
- **PPM-13-003 (`e045d67`):** Model Registry dashboard at `/ml/registry`, `ModelRegistryTable`, `EvaluationCard` (status badges, eligibility reasons), `GroundTruthForm` (closed-loop actuals capture), and responsive navigation integration.
- **Test Suite (`9a425a5`):** `tests/test_inference_history.py` covering schema validation, multi-sample drift calculation, cross-tenant RLS isolation, and migration 0022 lifecycle.
- **Verification:** 10/10 static checks passed cleanly (`npm run check:static`). 444 offline passes (1 OCR skip, 179 integration deselected, 2 compiled scikit-learn DLLs blocked by Windows App Control). 512 Markdown files and 6,765 local links/anchors pass with 0 errors (`check_documentation.py`).
- **Safety Invariant:** All models remain hard-disabled (`models_disabled`); no live serving. Gate AT17 remains strictly **BLOCKED**. Normal database schema remains `0020_guided_cloud_timeout` until production rollout; migrations 0021 and 0022 verified on disposable `ppm_test`.
- **Next recommended task:** Sprint 14 (Predictive Delivery Risk Models & PMO Copilot).


**Current task checkpoint (quarantined offline):** AT17 qualification review
packet prepared only. Corpus `tests/fixtures/agent_v2_cloud_quality.json` verified (`c13f5ad5…`), internal status
`draft_requires_independent_review`. Strategy hash recomputed from 9 active source modules: `212d142d…`
(prior `f9c761cd…` and `f5616c25…` bindings are stale). 54 calibration cases separated from 54 held-out cases;
hold-out quarantine policy strictly forbids exposing held-out examples to prompt tuning. Unresolved label
items identified; `risk_extraction` (role: `risk`, provider: `puter`) proposed to qualify first. Codified rubric
(P>=90%, R>=80%, A>=90%, 100% canonical, zero citations/numbers/privacy errors, P95<=20s), independent reviewer
checklist, and bounded 12-call benchmark plan defined. No model calls, reviewer contact, pilot restart, or database
changes made; AT17 remains BLOCKED. PPM-13-001 disabled implementation remains verified and uncommitted;
PPM-13-002/003 not started.


## 11 November 2026 — PPM-13-001 authorized disabled implementation

**Current task checkpoint (Sprint 13 handoff maintained in uncommitted planning documentation):** only PPM-13-001 application changes and isolated
tests are authorized. Disabled eligibility/registry/evidence/audit controls are
verified: 97 Linux cases, 444 offline passes (one OCR skip), contracts and disposable
migration/RLS checks pass. Genuine model qualification and
promotion remain BLOCKED. PPM-13-002/003 are not started. Schema 0021 is optional and
tested only in disposable ppm_test; unchanged 0020 remains compatible. No normal/demo
database or provider setting changed. No pilot restart, commit, push or deployment.
Both stopped experiments stay separate; human_reviewed=false; AT17 remains BLOCKED.
The documentation-only authorization statements below describe the earlier closeout.


## 11 November 2026 — merged checkpoint and Sprint 13 readiness

**Verified closeout (Sprint 12.1 closeout maintained in uncommitted local planning/reference documentation):** PR #8 merged into main at
`81b08e8` on 11 November (08:03 IST), from reviewed head `db566b9`.
Both final hosted CI jobs and CodeRabbit passed; all seven inline threads are
resolved. Reviews are comments, not human approval. The final hosted run records
587 backend passes and 30 browser passes with five gated browser skips.

Sprint 12.1 software is complete and merged. Both authorized experiments are
stopped separately with `insufficient_data`, zero reserved cases measured and
`human_reviewed=false`; **S12.1-A4 is unmet and AT17 remains BLOCKED**.
Recorded normal schema is 0020; no database or runtime state was rechecked here.
The Sprint 13 readiness plan (maintained in uncommitted planning documentation) orders eligibility/promotion,
inference history/feedback, then dashboards. Sprint 13 is **planned, not started**;
disabled-model implementation and genuine qualification are separate gates.
Current authorization is documentation/planning only. No pilot restart, provider
call/settings change, database change, commit, push or deployment.

Earlier entries below are historical checkpoints; their pending/open/uncommitted
statements describe their dates and are superseded by this verified closeout.

Read the [current Sprint 12.1 handoff](../03-sprints/active/sprint-12.1/HANDOFF.md)
and the closeout for exact GitHub evidence and documentation-check results.
Next action is owner selection of implementation scope and resolution of the
plan's target/evaluation/approval decisions; do not execute Sprint 13 from this plan.
Local checkout stays at db566b9; the pre-existing untracked `.agents/` is preserved.

## 11 November 2026 — completed full reviews and final publication follow-up

All three full CodeRabbit batches completed: 100 paths at eeeb56a, 100 at 3cef66f,
and 72 at cfd3327. The final batch reported two test-only issues. The agent test
now waits for definitions before choosing its runtime branch, requires the goal
control when PPM_TEST_AI_V2=1, and keeps visibility detection for other explicit
configurations. Redesign screenshots now use ignored artifacts/local/frontend-redesign
rather than a personal Windows path. Earlier review fixes remain unchanged.

Verification: all **three focused v2 browser cases passed** (1.1 minutes), and the
agent flow also passed under the **legacy profile** (23.2 seconds; 24.7-second run).
Resolved non-overlay Compose flags are absent and use the false application
defaults, so this actually covers both branches. Browser typing/lint/format pass;
source inventories and **462 Markdown / 6,512 local-link** checks pass.

Both hosted workflows on cfd3327 are green. The recorded run passed **all 587
backend cases**, zero skipped, in **648.96 seconds**, **30 standard browser cases**
in 6.1 minutes, and persistence across service restart. Five standard-profile
browser cases are gated on the opt-in overlay and were verified separately with
model/cloud access disabled. The earlier focused counts overlap those suites.
Python dependency audit: zero known vulnerabilities. The npm high-severity gate
passes; ten moderate development-dependency advisories remain.

The original broad CodeRabbit path filters have been restored byte-for-byte from
the pre-batch configuration. The only later changes are the two browser test fixes,
filter restoration, and current status prose. Those are a small incremental review
scope; the one-run scope override does not narrow the committed configuration.
The owner explicitly requested continuing through all reviews; use included
allowance only. Record publication-head CI/review completion on PR 8 without
creating another source change solely to update a running-check status. Verify
final file blobs against the completed full batches and the incremental follow-up.

All local structure/browser services and networks are stopped; named volumes,
normal/demo data, applied migrations, private configuration, source prompts,
provider limits, stopped pilots and sprint boundaries remain. PR 8 stays open;
publication and review are authorized, but merge/deployment/new live runs are not.

## 11 November 2026 — CodeRabbit batch 2 findings fixed; final review prepared

The owner requested continuing until all review batches finish. Batches 1 and 2
completed at eeeb56a and 3cef66f. Batch 2 raised four actionable findings, now fixed:

- Pilot pacing initializes from Date.now; an expired deadline is immediately
  available, while a future deadline still waits for the existing interval.
- Evidence references use UUID-ordered batches of at most 100 database rows and
  apply the response cap after the authoritative evidence_access check. The new
  regression places 105 inaccessible links before 105 accessible ones and verifies
  exactly the first 100 permitted links, in order, without private assessment data.
- Explicit owner-only policy synchronization accepts applied revisions 0019/0020;
  unknown revisions still fail before any write. This task never applies operator
  policy to a normal database or makes a provider call.
- The repeated architecture sentence is removed from README.

Two ancillary review notes are addressed: benchmark approvals remain bound to
current source hashes and need fresh independent review for newly authorized runs;
browser cleanup attempts every action, keeps the original test/restore error,
and still fails an otherwise successful run when shutdown fails. Port 3001 remains
intentional for isolated acceptance. The artifact upload retains its warning when
all evidence is missing; a missing optional fresh/ directory does not require
suppressing that warning. Historical artifacts and stopped pilot results remain.

Verification after these fixes: **42 focused Linux cases passed**, zero skips,
in **87.32 seconds**, including the new private-reference regression, policy
revision guards, real OCR and live ClamAV. Exact runtime packages and migration
drift checks pass. **Seven tooling tests**, all static/contracts/typing checks,
three regenerated source inventories, and **462 Markdown / 6,512 local links** pass.
The opt-in browser run passed four cases; its fifth initially failed because the
new paused-clock test also paused project-picker setup. The corrected regression
advances setup timers only before mounting the pilot, then verifies first-render
availability and subsequent expiry with the pilot interval paused/controlled.
That fifth case passed in **10.5 seconds** (13.6-second focused run). All five
unique opt-in cases are covered across these runs; counts are not added to the
standard browser suite. Desktop/mobile evidence was inspected.

Both hosted workflows on the earlier 3cef66f are green: 583 backend cases and
30 standard browser cases, plus persistence across service restart. The five
standard-profile skips were exercised with the disabled-model/cloud overlay.
Those full runs precede the review fixes; fresh hosted CI is required after push.
The final review batch contains **72 paths**, including the changed source/tests
from batch 2 and the remaining original files. Broad filters must be restored
only after the final review; compare final file blobs with the completed batches.
The included allowance is one review per hour; no paid add-on is enabled.

Isolated structure/browser services and networks are stopped, named volumes
retained. Normal/demo data, applied migrations, private configuration, source
prompts, provider limits, stopped pilots and sprint boundaries remain. The user
has authorized publication/review, not a merge, deployment or new live experiment.

## 10 November 2026 — PR 8 publication and security verification

The user explicitly approved publishing all verified application/tooling changes
with the refactor. [PR 8](https://github.com/alokgupta001/AI-project-portfolio-manager/pull/8)
is open from codex/ai-ppm-structure-cleanup to main. Commit 6b7c9b9 preserves the
previously unpublished selection/timeout, UI and quality tooling snapshot;
cd4922c contains the structural pass. Relative to main the PR includes forward
migrations 0019/0020; the refactor itself preserves the already-local 0020 model.
Local skills, private files and unrelated output remain unpublished.

The initial hosted dependency audit found eight advisories in dnspython/pypdf.
Commit 8e8faf4 changes only dnspython 2.8.0 to 2.9.0 and pypdf 6.21.2 to 6.21.4.
A new frozen-requirements pip-audit 2.9.0 run reports **zero known vulnerabilities**.
All **69 focused Linux cases passed, zero skips**, in 68.01 seconds, covering
identity, account mail/repair, delivery and real PDF/image OCR. Exact document
runtime packages, migration upgrade/drift, all static/contracts checks and the
three source inventories pass. Local links still pass (462 Markdown files,
6,511 links). These results follow the historical 583-case run below; that run
does not certify the later dependency versions. A separate hosted Linux run on
eeeb56a passed **all 583 backend cases** with those patched dependencies in
**798.97 seconds**, before the workflow failed during browser acceptance.

Hosted browser evidence showed two ML tests using the fixture's Viewer tenant,
a walkthrough excluding today's assessment with a fixed November 7 cutoff, and
an intermittent tutorial Escape pressed immediately after a route commit.
Commit e2d4087 fixes those three test setups without changing application behavior:
select the fixture's Admin organization, use UTC dates spanning the current run,
and wait for the destination tutorial's focus before Escape. All **six Sprint 12/
walkthrough** cases and **four tutorial** regressions passed locally, zero skips.
Browser typing, ESLint and Prettier pass; desktop/mobile screenshots were inspected.
The Browser plugin is not available, so the existing Playwright runner was used.
Original tutorial screenshots are restored; fresh evidence remains outside Git.
All **five opt-in browser cases passed**, zero skips, in 2.0 minutes using the
model/cloud-disabled overlay: hybrid goal coverage, granted Project Manager access,
persisted guided checklists, independent fixture labels and explicit mocked audit
provenance. Standard CI gates those five cases on the overlay. A fresh hosted
workflow is in progress for the browser fixes.

CodeRabbit completed batch 1 at eeeb56a: 100 selected paths, two deleted paths with
no reviewable changes, and one actionable configuration comment requiring broad
review filters to be restored before merging. No application issue was posted in
that batch. The second 100-path batch is prepared; two reviews remain pending
the included allowance of one review per hour.
The owner explicitly asked to keep checking until all batches finish. Temporary
review path filters must be restored afterward; no paid add-on is enabled.

The 69-case check reused the existing isolated structure-test PostgreSQL/Redis.
The browser cases used a new enterprise-ppm-browser-pr8-20261110 project with
synthetic accounts and disabled providers. Both projects' services/network are
removed, with named volumes retained. Normal/demo data, applied migrations,
credentials and provider/pilot/sprint boundaries remain.
No paid review add-on, model call, merge or deployment is authorized.

## 10 November 2026 — remaining structural cleanup completed

The user explicitly requested completing the work left at step 29. Steps 30–32
finish it: all 129 feature HTTP handlers across 13 routing modules delegate to
operations; no SQL imports remain in those modules, and domain modules no longer
import HTTP routers. Workforce tables belong to capacity, connector authority/
conflicts to integrations, mail deliveries to identity. Shared record primitives
and explicit table registration are in ppm_api/shared. Inline DTOs have schema
owners. Current guides/inventories explain every file.

Start with the [project map](../01-architecture/PROJECT_MAP.md) and
[complete verification](../04-testing/BACKEND_STRUCTURE_STEP_32.md).
**583 backend cases passed in one full Linux run; zero skipped/deselected.**
Live ClamAV, real OCR and actual Celery crash/lease recovery passed. Static,
contracts, source/DDL/API preservation, typing and documentation checks pass.
OpenAPI (113 paths/all components) and all 83 table/index DDL definitions are
identical to the pre-follow-through snapshot; no new contract rename/regeneration.

Normal schema **0020**, applied migrations, .env, normal/demo data, source prompts,
unrelated work, provider settings, stopped pilots and sprint boundaries remain.
Temporary PostgreSQL/Redis/ClamAV containers/network are removed, volumes retained.
No live model call, new pilot, successor sprint, commit, push or deployment occurred.
The remaining structural tasks called out in the previous handoff are complete.

## 10 November 2026 — backend organization pass complete

User-authorized automatic continuation completed steps 19–29. The API root has
seven shared Python files; twelve feature packages each explain their owners.
Start with the [project map](../01-architecture/PROJECT_MAP.md) and
[final verification](../04-testing/BACKEND_STRUCTURE_STEP_29.md).

Full offline checks passed (416 backend cases; one Windows OCR skip); final static
checks and 65 cross-feature Linux cases passed with zero skips and real OCR.
One live-ClamAV case was explicitly deselected. Focused checks, including the
225-case agent/guided selection and real Celery crash recovery, are recorded in
the linked report. Counts overlap. A retained old test database's RLS policy drift
was reproduced before the move; verification used a separate fresh test project.

All 113 API paths/wire schemas remain, with one generated ReviewInput namespace
rename and corresponding generated types. All 83 table/index DDL definitions,
applied migrations, .env, source prompts and unrelated work are preserved.
Temporary test containers/networks are removed and named volumes retained.
Normal schema **0020**, data, stopped pilots, provider configuration and sprint
boundaries remain. No new model call, commit, push, deployment or successor sprint.

The current feature-folder/navigability pass is complete. Remaining shared table
and large-router seams are documented in the map; do not infer independent
microservices or full live-model acceptance from the folder layout.

## 10 November 2026 — structure cleanup, step 28; automatic continuation

The selection files are grouped under modules/selection; callers use the new owners.
Existing statements, API/table definitions and schema **0020** are preserved.
Read the [feature map](../../services/api/ppm_api/modules/README.md) and
[verification](../04-testing/BACKEND_STRUCTURE_STEP_28.md). Full offline checks
passed (416 backend cases, Windows OCR skip); 51 Linux cases passed
with zero skips, including real OCR. API/table snapshots, migration drift and
source/unrelated-file preservation passed. Existing fixtures/providers remain
restricted; no normal/demo data reset, publication or sprint advancement.
Finish the current architecture/file map, audit stale imports and run the final documentation and compatibility checks. The user authorized proceeding
without another “next”. Isolated PostgreSQL/Redis remain running for continuation;
remove temporary containers/network at the end, retaining named volumes.

## 10 November 2026 — structure cleanup, step 27; automatic continuation

The workspace files are grouped under modules/workspace; callers use the new owners.
Existing statements, API/table definitions and schema **0020** are preserved.
Read the [feature map](../../services/api/ppm_api/modules/README.md) and
[verification](../04-testing/BACKEND_STRUCTURE_STEP_27.md). Full offline checks
passed (416 backend cases, Windows OCR skip); 49 Linux cases passed
with zero skips, including real OCR. API/table snapshots, migration drift and
source/unrelated-file preservation passed. Existing fixtures/providers remain
restricted; no normal/demo data reset, publication or sprint advancement.
Group the bounded financial-selection research workflow, then finish the repository map and verify all current links/imports. The user authorized proceeding
without another “next”. Isolated PostgreSQL/Redis remain running for continuation;
remove temporary containers/network at the end, retaining named volumes.

## 10 November 2026 — structure cleanup, step 26; automatic continuation

The agents files are grouped under modules/agents; callers use the new owners.
Existing statements, API/table definitions and schema **0020** are preserved.
Read the [feature map](../../services/api/ppm_api/modules/README.md) and
[verification](../04-testing/BACKEND_STRUCTURE_STEP_26.md). Full offline checks
passed (416 backend cases, Windows OCR skip); 225 Linux cases passed
with zero skips, including real OCR. API/table snapshots, migration drift and
source/unrelated-file preservation passed. Existing fixtures/providers remain
restricted; no normal/demo data reset, publication or sprint advancement.
Group personal workspace/discovery and guided-review support, then isolate financial-selection research files and finish the architecture map. The user authorized proceeding
without another “next”. Isolated PostgreSQL/Redis remain running for continuation;
remove temporary containers/network at the end, retaining named volumes.

## 10 November 2026 — structure cleanup, step 25; automatic continuation

The ai files are grouped under modules/ai; callers use the new owners.
Existing statements, API/table definitions and schema **0020** are preserved.
Read the [feature map](../../services/api/ppm_api/modules/README.md) and
[verification](../04-testing/BACKEND_STRUCTURE_STEP_25.md). Full offline checks
passed (416 backend cases, Windows OCR skip); 103 Linux cases passed
with zero skips, including real OCR. API/table snapshots, migration drift and
source/unrelated-file preservation passed. Existing fixtures/providers remain
restricted; no normal/demo data reset, publication or sprint advancement.
Group agent planning, execution, validation, reviews and task-table definitions with a clear local file guide. The user authorized proceeding
without another “next”. Isolated PostgreSQL/Redis remain running for continuation;
remove temporary containers/network at the end, retaining named volumes.

## 10 November 2026 — structure cleanup, step 24; automatic continuation

The ml files are grouped under modules/ml; callers use the new owners.
Existing statements, API/table definitions and schema **0020** are preserved.
Read the [feature map](../../services/api/ppm_api/modules/README.md) and
[verification](../04-testing/BACKEND_STRUCTURE_STEP_24.md). Full offline checks
passed (416 backend cases, Windows OCR skip); 50 Linux cases passed
with zero skips, including real OCR. API/table snapshots, migration drift and
source/unrelated-file preservation passed. Existing fixtures/providers remain
restricted; no normal/demo data reset, publication or sprint advancement.
Group AI assistance and the operator-owned model runtime while preserving adjacent evaluation data and public contracts. The user authorized proceeding
without another “next”. Isolated PostgreSQL/Redis remain running for continuation;
remove temporary containers/network at the end, retaining named volumes.

## 10 November 2026 — structure cleanup, step 23; automatic continuation

The integrations files are grouped under modules/integrations; callers use the new owners.
Existing statements, API/table definitions and schema **0020** are preserved.
Read the [feature map](../../services/api/ppm_api/modules/README.md) and
[verification](../04-testing/BACKEND_STRUCTURE_STEP_23.md). Full offline checks
passed (416 backend cases, Windows OCR skip); 60 Linux cases passed
with zero skips, including real OCR. API/table snapshots, migration drift and
source/unrelated-file preservation passed. Existing fixtures/providers remain
restricted; no normal/demo data reset, publication or sprint advancement.
Group ML dataset/history and evaluation code, then group AI/model routing, agent execution and pilot workflows. The user authorized proceeding
without another “next”. Isolated PostgreSQL/Redis remain running for continuation;
remove temporary containers/network at the end, retaining named volumes.

## 10 November 2026 — structure cleanup, step 22; automatic continuation

The identity files are grouped under modules/identity; callers use the new owners.
Existing statements, API/table definitions and schema **0020** are preserved.
Read the [feature map](../../services/api/ppm_api/modules/README.md) and
[verification](../04-testing/BACKEND_STRUCTURE_STEP_22.md). Full offline checks
passed (416 backend cases, Windows OCR skip); 69 Linux cases passed
with zero skips, including real OCR. API/table snapshots, migration drift and
source/unrelated-file preservation passed. Existing fixtures/providers remain
restricted; no normal/demo data reset, publication or sprint advancement.
Group durable jobs, connector intake and ingestion under integrations, then organize the ML/AI runtime and agents. The user authorized proceeding
without another “next”. Isolated PostgreSQL/Redis remain running for continuation;
remove temporary containers/network at the end, retaining named volumes.

## 10 November 2026 — structure cleanup, step 21; automatic continuation

The delivery files are grouped under modules/delivery; callers use the new owners.
Existing statements, API/table definitions and schema **0020** are preserved.
Read the [feature map](../../services/api/ppm_api/modules/README.md) and
[verification](../04-testing/BACKEND_STRUCTURE_STEP_21.md). Full offline checks
passed (416 backend cases, Windows OCR skip); 45 Linux cases passed
with zero skips, including real OCR. API/table snapshots, migration drift and
source/unrelated-file preservation passed. Existing fixtures/providers remain
restricted; no normal/demo data reset, publication or sprint advancement.
Group identity/session authority and mail, then proceed through integration jobs and the remaining AI features. The user authorized proceeding
without another “next”. Isolated PostgreSQL/Redis remain running for continuation;
remove temporary containers/network at the end, retaining named volumes.

## 10 November 2026 — structure cleanup, step 20; automatic continuation

The command files are grouped under modules/command; callers use the new owners.
Existing statements, API/table definitions and schema **0020** are preserved.
Read the [feature map](../../services/api/ppm_api/modules/README.md) and
[verification](../04-testing/BACKEND_STRUCTURE_STEP_20.md). Full offline checks
passed (416 backend cases, Windows OCR skip); 35 Linux cases passed
with zero skips, including real OCR. API/table snapshots, migration drift and
source/unrelated-file preservation passed. Existing fixtures/providers remain
restricted; no normal/demo data reset, publication or sprint advancement.
Group delivery records, their schemas and shared table registry, then continue through the remaining cohesive backend features. The user authorized proceeding
without another “next”. Isolated PostgreSQL/Redis remain running for continuation;
remove temporary containers/network at the end, retaining named volumes.

## 10 November 2026 — structure cleanup, step 19; automatic continuation

The capacity files are grouped under modules/capacity; callers use the new owners.
Existing statements, API/table definitions and schema **0020** are preserved.
Read the [feature map](../../services/api/ppm_api/modules/README.md) and
[verification](../04-testing/BACKEND_STRUCTURE_STEP_19.md). Full offline checks
passed (416 backend cases, Windows OCR skip); 35 Linux cases passed
with zero skips, including real OCR. API/table snapshots, migration drift and
source/unrelated-file preservation passed. Existing fixtures/providers remain
restricted; no normal/demo data reset, publication or sprint advancement.
Group the command-center router, schemas and metric tables, checking caller imports before moving them. The user authorized proceeding
without another “next”. Isolated PostgreSQL/Redis remain running for continuation;
remove temporary containers/network at the end, retaining named volumes.

## 10 November 2026 — structure cleanup, step 18; automatic continuation

Seven lifecycle/retention handlers delegate to operations; the orphan-candidate helper moves with its callers. Authorization, revision, retention/hold, evidence-link and filesystem eligibility statements are preserved.
Router: 301 → 140 lines.
Read the [file map](../../services/api/ppm_api/modules/documents/README.md) and [verification](../04-testing/BACKEND_STRUCTURE_STEP_18.md).
Full offline checks passed (416 backend, Windows OCR skip), as did all 43 Linux
cases with zero skips and real OCR. One live ClamAV case is explicitly deselected;
scanner/provider fixtures are used. Migration drift, API/table snapshots and source
preservation passed. Isolated PostgreSQL/Redis remain running for continuation;
remove temporary containers/network at the end, preserving named volumes.
Use the completed feature layout as the template for the next backend feature, checking its callers before moving files. The user authorized proceeding without another “next”. Existing schema
**0020**, pilot/provider/sprint and no-publication/deployment boundaries remain.

## 10 November 2026 — structure cleanup, step 17; automatic continuation

Four file handlers delegate to operations for upload, download tickets, private downloads and reprocessing. Existing statement bodies, storage/hash checks and transport responses are preserved.
Router: 484 → 301 lines.
Read the [file map](../../services/api/ppm_api/modules/documents/README.md) and [verification](../04-testing/BACKEND_STRUCTURE_STEP_17.md).
Full offline checks passed (416 backend, Windows OCR skip), as did all 43 Linux
cases with zero skips and real OCR. One live ClamAV case is explicitly deselected;
scanner/provider fixtures are used. Migration drift, API/table snapshots and source
preservation passed. Isolated PostgreSQL/Redis remain running for continuation;
remove temporary containers/network at the end, preserving named volumes.
Separate governance, cancellation, deletion/purge, evidence linking and orphan retention operations. The user authorized proceeding without another “next”. Existing schema
**0020**, pilot/provider/sprint and no-publication/deployment boundaries remain.

## 10 November 2026 — structure cleanup, step 16; automatic continuation

Seven read handlers delegate to query operations with identical statement bodies. HTTP defaults/Query validation stay on the routes; operations receive Principal and explicit arguments. AI retrieval and agent citations use the query owner directly.
Router: 607 → 484 lines.
Read the [file map](../../services/api/ppm_api/modules/documents/README.md) and [verification](../04-testing/BACKEND_STRUCTURE_STEP_16.md).
Full offline checks passed (416 backend, Windows OCR skip), as did all 43 Linux
cases with zero skips and real OCR. One live ClamAV case is explicitly deselected;
scanner/provider fixtures are used. Migration drift, API/table snapshots and source
preservation passed. Isolated PostgreSQL/Redis remain running for continuation;
remove temporary containers/network at the end, preserving named volumes.
Separate upload, download-ticket/download and reprocessing operations behind thin HTTP adapters. The user authorized proceeding without another “next”. Existing schema
**0020**, pilot/provider/sprint and no-publication/deployment boundaries remain.

## 10 November 2026 — structure cleanup, step 15; automatic continuation

Response loading, processing-job/outbox enqueueing and authorized replay now have a shared service owner. All three complete definitions move unchanged, reusing the existing scoped transaction.
Router: 713 → 607 lines.
Read the [file map](../../services/api/ppm_api/modules/documents/README.md) and [verification](../04-testing/BACKEND_STRUCTURE_STEP_15.md).
Full offline checks passed (416 backend, Windows OCR skip), as did all 43 Linux
cases with zero skips and real OCR. One live ClamAV case is explicitly deselected;
scanner/provider fixtures are used. Migration drift, API/table snapshots and source
preservation passed. Isolated PostgreSQL/Redis remain running for continuation;
remove temporary containers/network at the end, preserving named volumes.
Separate library/search/detail/preview/citation/job/evidence reads behind thin HTTP adapters. The user authorized proceeding without another “next”. Existing schema
**0020**, pilot/provider/sprint and no-publication/deployment boundaries remain.

## 10 November 2026 — structure cleanup, step 14; sequential continuation authorized

Document revision and shared request fingerprints now live unchanged in
`mutations.py`. Document routes, AI submissions and agent reviews use the new
owner directly; AI no longer imports document routes. Caller canonical body
selection, header errors, hash inputs and lock/authorization/replay order remain.
Read the [file map](../../services/api/ppm_api/modules/documents/README.md) and
[step 14 verification](../04-testing/BACKEND_STRUCTURE_STEP_14.md).
Full offline checks passed (416 backend tests, one Windows OCR skip); all 43 focused
Linux cases passed with zero skips, including real OCR. One live ClamAV case was
explicitly deselected; scanner/provider calls use fixtures. Migration drift,
API/table snapshots and source/caller/unrelated-file preservation passed.
The user explicitly requested: keep doing the next cleanup steps automatically.
Proceed sequentially to shared document service helpers and remaining operations;
do not wait for another "next". Earlier checkpoint requests to wait are historical.
Existing sprint/provider/pilot boundaries and schema **0020** still apply; no commit,
publication, deployment, paid calls or normal/demo database reset is authorized.
Isolated PostgreSQL/Redis remain running for this continuation; remove the temporary
test containers/network at the end and retain named volumes.

## 10 November 2026 — structure cleanup, step 13

User-authorized work moves `document_worker`, including its nested authority
resolver, unchanged into `modules/documents/worker.py`. Dispatcher and recovery
imports plus scanner/parser test patch targets follow the new owner. The handler
does not import document HTTP routes; dispatch order, lease fencing, cancellation,
storage, scanner/parser and atomic publication statements are preserved. The
router falls from 859 to 730 lines. Read the
[file map](../../services/api/ppm_api/modules/documents/README.md) and
[step 13 verification](../04-testing/BACKEND_STRUCTURE_STEP_13.md).
The full offline workflow passed (416 backend tests, one Windows OCR skip), as did
43 focused Linux cases with zero skips, including worker processing/failure and
in-flight authority paths, real OCR and AI/agent/assessment callers. One live ClamAV
acceptance case was explicitly deselected; scanner transport uses fixtures.
Migration drift, full API/table snapshots, exact function/nested-helper/router/caller
comparisons and unrelated-file preservation passed. Existing test assertions and
fixtures remain. Temporary containers/network were removed with named volumes
retained. No generated contract or applied-migration changes; no restore procedure ran.
This does not advance a sprint or alter schema **0020**, provider authorization,
quotas, stopped pilots or unrelated work. Next is separating revision and request-
fingerprint helpers; do not perform that next extraction automatically.

## 10 November 2026 — structure cleanup, step 12

User-authorized work puts three unchanged document access helpers in `access.py`:
`document`, `version` and `writable`. HTTP/worker callers use those imports; agents
and AI retrieval read versions directly from the access owner. Remaining router
logic, endpoint metadata, tenant/project rules and deleted-source handling are
preserved. The router falls from 897 to 859 lines. Read the
[file map](../../services/api/ppm_api/modules/documents/README.md) and
[step 12 verification](../04-testing/BACKEND_STRUCTURE_STEP_12.md).
The full offline workflow passed (416 backend tests, one Windows OCR skip), as did
42 focused Linux cases plus one distinct agent document/review case, with zero
skips. Real OCR executed; one live ClamAV acceptance case was explicitly deselected
and scanner transport uses fixtures. Migration drift, full API/table snapshots,
exact function/router/caller comparisons and unrelated-file preservation passed.
Tests were reused unchanged. Temporary containers/network were removed with named
volumes retained. No generated contract or applied-migration changes.
This does not advance a sprint or alter schema **0020**, provider authorization,
quotas, stopped pilots or unrelated work. Next is separating `document_worker`
from HTTP routes and updating dispatch/recovery/test callers; do not perform that
next extraction automatically.

## 10 November 2026 — structure cleanup, step 11

User-authorized work groups the document-source feature in `modules/documents`:
router/worker, schemas, tables, parser and retrieval types. Five files moved and
22 Python callers follow their new imports/module targets. The parser child uses
the new module path and still resolves its Python root to `services/api` through
the adjusted relative depth. Schema/table bytes and workflow statements are
preserved. Read the [file map](../../services/api/ppm_api/modules/documents/README.md)
and [step 11 verification](../04-testing/BACKEND_STRUCTURE_STEP_11.md).
The full offline workflow passed (416 backend tests, one Windows OCR skip), as did
42 focused Linux cases with zero skips, including document workers/storage/access,
retention, real OCR and selected AI/assessment/private callers. One live ClamAV
acceptance case was explicitly deselected; scanner transport uses fixtures.
Migration drift, full API/table snapshots, source comparisons and unrelated-file
preservation passed. No generated contract changes. Temporary test containers and
network were removed with named volumes retained. Earlier evidence remains intact.
This does not advance a sprint or alter schema **0020**, provider authorization,
quotas, stopped pilots or unrelated work. Next is extracting scoped document/version
lookup and write-access helpers; do not perform that next extraction automatically.

## 10 November 2026 — structure cleanup, step 10

User-authorized refactoring moves six framework operations, their `fw_view`
response helper and example loader into `frameworks.py`. All seven functions and
the loader are unchanged; the example resource remains adjacent. Six HTTP handlers
delegate to the new owner with original metadata; all 21 endpoint bodies stay thin.
The assessment service falls from 591 to 423 lines and retains 15 unchanged
functions. Neither service imports the other or the router; no forwarding aliases.
Read the [feature map](../../services/api/ppm_api/modules/assessments/README.md)
and [step 10 verification report](../04-testing/ASSESSMENT_STRUCTURE_STEP_10.md).
The full offline workflow passed (416 backend tests, one Windows OCR skip), as did
33 focused Linux cases with zero skips, including framework/version workflows,
assessment/private callers and real OCR. Migration drift, API/table snapshots,
function/loader/router comparisons and unrelated-file preservation passed. Existing
tests were reused unchanged. Temporary test containers/network were removed with
named volumes retained.
This does not advance a sprint or alter schema **0020**, provider authorization,
quotas, stopped pilots or unrelated work. The assessment file map now separates
frameworks, workflows, evidence, access, safeguards and pure rules. Next is applying
this feature-folder pattern to another backend feature after checking its folder
and callers; do not start another feature automatically in this step.

## 10 November 2026 — structure cleanup, step 9

User-authorized refactoring moves grant writes/listing and private event-history
reads into the assessment service with unchanged operation statements. All 21
assessment endpoint bodies now delegate to operations; the router falls from 282
to 219 lines and no longer imports SQLAlchemy or tables. Original HTTP signatures,
decorators, response metadata, tenant/role/result-grant checks and event ordering
are preserved. Read the [feature map](../../services/api/ppm_api/modules/assessments/README.md)
and [step 9 verification report](../04-testing/ASSESSMENT_STRUCTURE_STEP_9.md).
Existing workflow assertions now cover grant listing/target validation, tenant
denial, result-reader history/grant denial and chronological event responses.
The full offline workflow passed (416 backend tests, one Windows OCR skip), as did
33 focused Linux cases with zero skips, including the extended assertions and real
OCR. Migration drift, API/table snapshots, exact operation/route/prior-service
comparisons and unrelated-file preservation passed. Temporary test containers and
network were removed with named volumes retained.
This does not advance a sprint or alter schema **0020**, provider authorization,
quotas, stopped pilots or unrelated work. The router extraction is complete. Next
is separating framework authoring/version operations from the shared service;
do not perform that next extraction automatically.

## 10 November 2026 — structure cleanup, step 8

User-authorized refactoring puts six attachment operations in `evidence.py`;
their HTTP adapters retain signatures, decorators and response metadata. Operation
bodies, private access, revisions, bounds, storage, hashes, quarantine/release and
lifecycle effects are preserved. The router falls from 418 to 282 lines.
Read the [feature map](../../services/api/ppm_api/modules/assessments/README.md)
and [step 8 verification report](../04-testing/ASSESSMENT_STRUCTURE_STEP_8.md).
The full offline workflow passed (416 backend tests, one Windows OCR skip), as did
33 focused Linux cases with zero skips, including all 24 parser tests and real OCR.
Migration drift, complete API/table snapshots, exact operation/route comparisons
and preservation of unrelated files passed. Temporary test containers/network
were removed with named volumes retained. Existing tests were reused unchanged.
This does not advance a sprint or alter schema **0020**, provider authorization,
quotas, stopped pilots or unrelated work. Next is grant management and event-history
operations behind thin adapters; do not perform that next extraction automatically.

## 10 November 2026 — real OCR verification follow-up

The Windows-skipped real OCR test was executed in the existing Linux application
test image: **24 parser tests passed, zero skipped**, including scanned PDF, PNG
and JPEG OCR, in 6.02 seconds. Tesseract 5.3.0, Poppler 22.12.0 and English data
were present and matched the locked parser packages; relevant source/lock hashes
matched the checkout. See the [verification follow-up](../04-testing/ASSESSMENT_STRUCTURE_STEP_7.md#10-november-2026--real-ocr-verification-follow-up).
The temporary container had networking disabled, no host mounts and no database
or application services; it was automatically removed. No Windows installation,
code or dependency change was needed. Earlier Windows skip counts remain historical.
The next structural step remains evidence/file handling, separately authorized.

## 10 November 2026 — structure cleanup, step 7

User-authorized refactoring puts six assessment lifecycle operations in the service:
assignment, list/detail, answer saving, submission and review. The HTTP adapters
retain their existing signatures, Query validation, response models and decorators.
Answer saving reads refreshed detail through the service, not the HTTP adapter.
Existing state transitions, SQL, events, notifications and scoped transactions are
preserved. Read the [feature map](../../services/api/ppm_api/modules/assessments/README.md)
and [step 7 verification report](../04-testing/ASSESSMENT_STRUCTURE_STEP_7.md).
The full offline workflow passed (416 backend tests, one skip), as did nine focused
Linux assessment/private-caller/cohort-paging cases and migration drift. API/table
snapshots, operation statements and unrelated files are preserved. Temporary test
containers/network were removed with named volumes retained.
This does not advance a sprint or alter schema **0020**, provider authorization,
quotas, stopped pilots or unrelated work. Next is separate evidence/file handling;
do not perform that next extraction automatically.

## 10 November 2026 — structure cleanup, step 6

User-authorized refactoring puts six framework operations in the assessment service:
list, create, edit, publish, version history and example seeding. Their HTTP handlers
now delegate, retaining their existing signatures, Query validation, response models
and mutation decorators. Operation statements and existing service helpers are
preserved; `examples.json` is loaded by its owning service in the same package.
Read the [feature map](../../services/api/ppm_api/modules/assessments/README.md)
and [step 6 verification report](../04-testing/ASSESSMENT_STRUCTURE_STEP_6.md).
The full offline workflow passed (416 backend tests, one skip), as did all eight
focused Linux cases, including new public pagination/version-history assertions,
and migration drift. API/table snapshots, operation statements and unrelated files
are preserved; temporary test containers/network were removed with volumes retained.
This does not advance a sprint or alter schema **0020**, provider authorization,
quotas, stopped pilots or unrelated work. Next is the assessment lifecycle routes;
do not perform that next extraction automatically.

## 10 November 2026 — structure cleanup, step 5

User-authorized refactoring moves seven unchanged shared workflow/data helpers
into `modules/assessments/service.py`. The router uses those helpers; agents load
assessment answers from the service and no longer import assessment HTTP routes.
Read the [feature map](../../services/api/ppm_api/modules/assessments/README.md)
and [step 5 verification report](../04-testing/ASSESSMENT_STRUCTURE_STEP_5.md).
The full offline workflow passed (416 backend tests, one skip), as did all eight
focused Linux assessment/agent-review/document-privacy tests and migration drift.
API/table snapshots, helper bodies and unrelated files are preserved; temporary
test containers/network were removed with named volumes retained.
Endpoint-specific operations and state transitions still remain in the router.
This does not advance a sprint or alter schema **0020**, provider authorization,
quotas, stopped pilots or unrelated local work. Next is extracting framework
operations behind thin route handlers; do not perform that next step automatically.

## 10 November 2026 — structure cleanup, step 4

User-authorized refactoring moves the unchanged `mutation` decorator (including
its nested wrapper) and `revision` helper into `modules/assessments/mutations.py`.
The router imports them and retains HTTP endpoints, workflow/data helpers and
lifecycle events. Locking, live authorization before replay, request fingerprinting,
revision errors, response caching and audit recording keep their existing order.
Read the [feature map](../../services/api/ppm_api/modules/assessments/README.md)
and [step 4 verification report](../04-testing/ASSESSMENT_STRUCTURE_STEP_4.md).
The full offline check workflow passed (416 backend tests, one skip), as did all
eight focused Linux assessment/agent-review/document-privacy tests and migration
drift. Source, decorator metadata/API and table comparisons match; test containers
and network were removed with named volumes retained.
This does not advance a sprint or change schema **0020**, provider authorization,
quotas, stopped pilots or unrelated local work. Next is extracting workflow/data
helpers into a service module; do not perform that next step automatically.

## 10 November 2026 — structure cleanup, step 3

User-authorized refactoring moves nine existing access helpers into
`modules/assessments/access.py`. Assessment routes, document evidence links and
private agent assessment reads use that module directly. HTTP registration,
workflow transitions and write/idempotency safeguards remain in the router.
Read the [feature map](../../services/api/ppm_api/modules/assessments/README.md)
and [step 3 verification report](../04-testing/ASSESSMENT_STRUCTURE_STEP_3.md).
The full offline check workflow passed (416 backend tests, one skip). All eight
focused Linux assessment/agent-review/document-privacy tests and migration drift
passed. API/table snapshots, helper bodies and unrelated files are preserved;
temporary test containers/network were removed with named volumes retained.
Schema **0020**, provider authorization, quotas, stopped pilots and unrelated work
remain protected. This cleanup does not advance a sprint. Next is extracting
write safeguards; do not perform that next step automatically. Earlier reports
retain their historical verification scope.

## 10 November 2026 — structure cleanup, step 2

User-authorized incremental refactoring extracts five existing assessment rule
functions into `modules/assessments/scoring.py` and `validation.py`. Agent engine,
planner, context builder and tests import the rules directly. The router retains
HTTP registration, authorization, database operations and workflow. Read the
[feature map](../../services/api/ppm_api/modules/assessments/README.md) and
[step 2 verification report](../04-testing/ASSESSMENT_STRUCTURE_STEP_2.md).
The full offline check workflow passed (416 backend tests, one skip), as did the
isolated five-case assessment suite, including three database workflows, and
migration drift. API/table snapshots and protected files match; test containers
were removed with named volumes retained. No ordinary stack was started or reset.
This is not a new sprint: schema **0020**, provider authorization, stopped pilots,
quotas, data and existing unrelated work remain protected. The next cleanup step
is assessment access checks; do not start it automatically. The earlier checkpoints
below retain their original verification scope.

## 5 November 2026 — structure cleanup, step 1

User-authorized organization work groups the assessment backend into
`services/api/ppm_api/modules/assessments`. Read the [feature map](../../services/api/ppm_api/modules/assessments/README.md)
and [verification report](../04-testing/ASSESSMENT_STRUCTURE_STEP_1.md) before
continuing the cleanup. This is a structural refactor, not a successor sprint.
Existing local changes are preserved. Normal schema remains **0020**; provider,
pilot and quota checkpoints below remain in force. Normal services are not rebuilt
by this step. Docker verification is blocked in this chat; offline checks and
preservation results are recorded in the report. The next step is extracting
assessment scoring/validation, not reorganizing another feature automatically.

## 31 October 2026 — frontend redesign follow-up

The [frontend redesign report](../04-testing/FRONTEND_REDESIGN.md) records the
user-authorized visual refresh, live overview calculations, eight-step tutorial,
shared table/editor fixes, feature coverage and exact verification results.
Normal preview is **http://localhost:3000/**; **3001** is the disposable browser
test environment and shuts down after verification. Backend authority remains the
[ordinary timeout follow-up](../03-sprints/active/sprint-12.1/TIMEOUT_FOLLOWUP.md)
below. Preserve schema **0020**, stopped pilot results, quotas and **AT17 BLOCKED**.

## 30 October 2026 — ordinary guided cloud timeout

[Approved timeout follow-up](../03-sprints/active/sprint-12.1/TIMEOUT_FOLLOWUP.md): new ordinary cloud guided reviews can wait up to **60 seconds**, recorded per run. Normal schema is **0020** after a forward-only migration; all 83 table hashes matched. Existing fixture pilots retain **22 seconds**, the **20-second gate**, and their stopped results. Legacy runs retain their original limit. Shared quotas, $0 policy and access remain unchanged; **AT17 stays BLOCKED**. No new model call, PR, push, deployment or Sprint 13 work.

Validation: 580 full-suite passes plus two corrected test assertions verified in a **28-pass focused rerun** (overlapping); one skip. Migration lifecycle/drift, static/contracts and **two browser journeys** passed. See the linked report for exact evidence and limitations. Earlier dated sections below are historical.

## 28 October 2026 — Sprint 12.1 timing repair

[Current repair report](../03-sprints/active/sprint-12.1/REPAIR_FOLLOWUP.md) supersedes the operational checkpoint below. Failed calls retain elapsed timing; UI/downloads distinguish unavailable time from accepted-response p95. Separate repair pilot `3f0f3a7f`: **insufficient_data**, 5/12 measured, 5 exact matches, 1 unavailable, 0/6 reserved measured; accepted-case p95 7936 ms. Original ce874a14 history remains unchanged; experiments are not combined. Automated audit records **human_reviewed=false**. Broad **AT17 remains BLOCKED**.

Fresh validation: **566 backend passed, 1 skipped**, one inherited warning; disposable migration lifecycle/drift, two browser journeys, static/contracts and tooling checks passed. Normal schema remains frozen **0019**. Provider configuration, explicit grants, shared limits and $0 policy are preserved. No commit, PR, push, deployment or Sprint 13 work. The single repair experiment is complete under its gate/stop rule; do not start another without authorization.

## Earlier dated checkpoint (historical)

**26 October 2026 — Sprint 12.1 final local checkpoint.**
[Canonical handoff](../03-sprints/active/sprint-12.1/HANDOFF.md) ·
[report](../03-sprints/active/sprint-12.1/SPRINT_REPORT.md) ·
[actual run](../03-sprints/active/sprint-12.1/RUN_RECORD.md).

The owner approved the local single-pilot automated arithmetic path and up to
twelve paced Gemini cases, stopping on unavailable/unknown. The audit was saved
through the app for ce874a14: 12/12 labels checked, **human_reviewed=false**.
f01 matched o1 in 21.437 seconds. f02 TIMEOUT/unknown stopped the pilot. Actual
state **insufficient_data**, one measured/match, one unavailable, ten unattempted,
zero reserved measured. Fixture gate unmet; broad AT17 remains BLOCKED. No
retry/reset, retuning, alternate provider, qualification or Sprint 13 serving.
[Downloaded report](../verification/sprint12_1/live-pilot-report.json) ·
[call/usage evidence](../verification/sprint12_1/live-evidence.json).

**562 backend passed, one skipped, one inherited warning (852.16 seconds)**;
disposable lifecycle/drift and two pilot browser journeys passed. Static/contracts/
documentation checks are recorded in the named test report. Normal runtime is
healthy at frozen **0019**; no new migration. Memberships/project/guided grants
and provider configuration are unchanged since the approved grants. Only Gemini's
normal failure counter changed to 1 on timeout; preserve it. Calls/reservations
grew from four to six. All 40 protected files including 21 older artifact edits
remain unchanged.

The explicit guided-grant check is intact. Its earlier removal proposal was
rejected by automatic approval review and did not apply. The owner instead
approved four demo-only grants, then separately approved this one-pilot local
audit. Default allowlist remains empty; other pilots retain personal review by
a different authorized Admin. No impersonation or direct DB review write.

Branch financial-api-qualification-pilot, base merged main 5d5ce87. All current
implementation/docs remain uncommitted; no new PR/push/deployment authorization.
The approved run is finished under its stop rule. Preserve history and wait for
a separately authorized future experiment. Stop before Sprint 13.

## Historical implementation checkpoint before the approved automated run

**26 October 2026 — financial selection pilot implemented locally:** PR 7 is merged into
main (`5d5ce87`). The owner authorized the one-task pilot using existing APIs.
Branch `financial-api-qualification-pilot` preserves the 21 original artifact edits.
Forward 0019 adds one pilot table; normal 0018 → **0019** is verified. All 82
established table hashes matched after migration, before the new authorized
connectivity run. Protected inputs and 21 original artifact edits remain intact.
UI/API, frozen numeric fixtures, second-person label review and shared-ledger
execution are implemented. **552 backend tests pass, one skipped, one inherited
warning (793.48 seconds)**; lifecycle/drift and three browser journeys pass.
Focused 59 cases overlap. Static/contracts/doc checks pass. [Checkpoint](../verification/financial-selection-pilot/README.md),
[guide](../limitations/FINANCIAL_SELECTION_PILOT.md), [contract](../contracts/selection-pilot.md).
One ordinary live Gemini financial guided call succeeded: one attempt, two IDs,
18.477 seconds, app charge $0; this is connectivity, not qualification. Local
API/web/worker/dispatcher are healthy. No real human label review or live pilot
measurements occurred. Existing demo login lacks an explicit pilot grant; do not
add one. The four granted users can use their existing demo Admin roles to prepare
and independently review a pilot. No new keys, policy/grant changes, publication
or Sprint 13. Applied 0001–0019 are frozen. Broad **AT17 remains BLOCKED**.

The Sprint 12 closeout below is historical; its no-merge statement predates the
owner's merge. The hourly review follow-up remains paused.

**26 October 2026 — Sprint 12 local sample and review closed:** normal schema is
**0018_csv_source_namespaces**. Application commit `f93a596` is pushed to
[PR 7](https://github.com/alokgupta001/AI-project-portfolio-manager/pull/7) on
`sprint-12-local-foundations`. Both hosted CI runs passed for that commit; CodeRabbit
reviewed `faf1668..f93a596` and completed with **no actionable comments** at
03:58:46 IST. Nine findings plus the test nitpick are corrected; seven original
inline threads are resolved. [Closeout](../10-reference/SPRINT-12-LOCAL-CLOSEOUT.md),
[handoff](../03-sprints/completed/sprint-12/HANDOFF.md) and
[actual checks](../04-testing/sprint-based/sprint-12/TESTING_REPORT.md) are current.

Final affected checks: **36 backend cases**, one strengthened keyed/legacy case and
**six browser journeys** pass. The preceding full local gate passed **535 tests,
one skipped**, plus lifecycle/drift; sets overlap. Current-head hosted CI covers the
two final source fixes. All 77 established table hashes/counts, 26 frozen original
inputs and 21 original artifact edits are preserved; applied 0001–0018 are frozen.

The owner approved the hourly follow-up after its initial approval rejection. It
was created, then **paused when review and CI were clean**. The first immediate
request was rate-limited; only the subsequent completed review is acceptance evidence.
The owner now authorized updating maintained documents and pushing to the same PR.
This documentation refresh follows the reviewed application checkpoint; its newly
triggered CI must be verified separately. Do not claim that it already passed.

Gemini/Puter/Groq, 50/day shared ceilings, one/minute pacing, $0 policy, approved
project scopes and four-user access remain unchanged; Ollama stays off. Live connector
acceptance and genuine model quality remain unavailable; **AT17 stays BLOCKED**.
No merge, deployment or Sprint 13 execution. Preserve historical sources/prompts,
Word archives and dated results. New requested runtime work needs its own scope.

## Historical checkpoints

**Earlier checkpoint before Sprint 12 (25 October 2026; superseded):** Sprint 11/11.1 is complete for the
local guided-sample scope; Sprint 12 local foundations are ready to start, not yet
implemented. Broad AI accuracy **AT17 remains BLOCKED**. Normal schema is 0016;
Gemini/Puter/Groq guided access covers the two approved projects with shared
50/day provider ceilings. See [the closeout](../10-reference/SPRINT-11-LOCAL-CLOSEOUT.md) and
[reconciled plan](../09-planning/LOCAL_SAMPLE_PLAN_UPDATE.md) for evidence, current scope and the Sprint 12 prompt.
This supersedes older runtime/rollout/stop statements below; dated test results
and original full-product acceptance requirements remain unchanged.

**Current owner direction — local sample first, 25 October 2026:** continue with
the active 50/day provider ceilings and existing guided access. Deployment-specific
work is deferred to [Future deployment points](../limitations/FUTURE_DEPLOYMENT_POINTS.md).
The checklist records future actions/evidence; it does not block local sample use
or authorize deployment, billing changes or weaker access controls.

**25 October 2026 — quota verification and activation:** the actual Gemini project
shows Free tier with 500 requests/day for Gemini 3.5 Flash Lite. Puter read-only
metering returned 962.41/1,000 monthly credits; the small guided demo's token use
projects to about 226 credits for 50/day over 31 days, not a worst-case guarantee.
Daily app ceilings are now 50 per provider, shared across users/projects, with the
Gemini runtime guard also 50. API and worker verified all nine routes; usage,
failures, quarantine, scopes and pacing are preserved. No model calls or billing
changes were made. [Current quota report](../limitations/QUOTA_REVIEW.md).

**Latest — 24 October 2026, named-user access:** schema 0016 is deployed locally.
Alok Gupta, Hement, Blaze and Ashu now have demo-only Admin access and explicit
guided access to Customer Onboarding Portal without changing their existing roles.
Explicit business-project payload approval was received and applied for that
project to Gemini/Puter/Groq; other projects remain blocked and shared caps unchanged.
[Current access and validation](../limitations/USER_ACCESS.md),
[handoff](../limitations/HANDOFF.md). Three browser journeys passed; full backend
510 passed/one skipped/one stale-schema readiness failure, followed by all five
targeted integration/access tests passing after correction. Established database
rows and objects were preserved. Earlier checkpoint details below are historical.

**Current — 24 October 2026, limited guided review:** the requested review and
usable local mode are implemented. Follow [the current handoff](../limitations/HANDOFF.md),
[local walkthrough](../limitations/TRY_IT_NOW.md) and
[limitations/future solutions](../limitations/LIMITS_AND_FUTURE_SOLUTIONS.md).
Normal schema is now **0015**, existing data/objects preserved, local services
healthy, synthetic demo ready. Explicit synthetic-demo cloud approval was received
and applied: one live request each to Gemini/Puter/Groq succeeded; saved UI results
reopened without new calls. Other projects stay blocked. [Live receipt](../limitations/LIVE_API_VERIFICATION.md).
509 backend tests passed/one skipped; two browser journeys and static checks passed.
Broad AT17 remains BLOCKED.
Changes remain uncommitted; no new PR or Sprint 12 work. Older deployment/version
statements below are historical and are superseded by this entry.

**Final — 23 October 2026, Sprint 11.1 review disposition:** 495 full backend tests
and disposable lifecycle/drift checks pass (470.08 seconds, one inherited Starlette
warning); focused 95 offline/nine runtime DB cases overlap. All verified review
findings are fixed, including late cancellation during heartbeat cleanup and
contradictory no-adverse/adverse metadata. Documentation covers 186/186 production
functions in the original non-migration diff; CodeRabbit's first coverage gate
passed at 92.35%. Follow [PR #5](https://github.com/alokgupta001/AI-project-portfolio-manager/pull/5)
for current hosted checks/re-review.

Independent AI label audit passed 108 cases/54 held out at measured strategy
`f9c761cd`; independent output audit rejected the 12-record sample. Measurements
stopped at 20 new calls/42 role outputs, zero evaluated-provider held-out calls.
Gemini absence and Groq executive abstention failures, unsupported team privacy
interpretation, weak added reasoning and contradictory metadata remain actual
quality failures. All raw attempts/caps are retained; do not turn them into passes.
Current strategy `f5616c25` includes the new guards and needs a deliberately reviewed
binding before further inference. No authorization renewal, prompt tuning on held
out data, model promotion or weight training. [Final evidence](../verification/sprint11_1/review-closeout/README.md).
AT17 remains BLOCKED. Normal 0012, seven disabled profiles, $0, stopped Ollama,
private files and 21 older artifacts are preserved. Stop before Sprint 12.
Earlier entries below retain their point-in-time status.

**Current — 23 October 2026, evaluation checkpoint:** final backend/lifecycle/drift
passes **493 tests** (474.52 seconds), one inherited Starlette warning. CodeRabbit's
independent labels-only AI audit passed all 108 revised cases/54 held out at
`880629d`, with corpus and nine-source hashes verified. The frozen approval names
the AI reviewer; it is not human approval, model accuracy or PR approval. A bounded
acceptance sequence is running under the same frozen strategy and retained
one/minute, twenty/day account caps. First four calibration calls cover all nine
roles with hard checks passing; no prompt tuning during measurement. Stop each
provider on its first invalid/unknown result or the existing cap. No profile
activation. Latest CodeRabbit code re-review is rate-limited, not an approval;
hosted CI remains in progress. [Evidence](../verification/sprint11_1/review-closeout/README.md).
Normal 0012, seven disabled profiles, $0 and 21 older artifact changes are
preserved. Output ratings/qualification remain open; stop before Sprint 12.
Earlier entries retain their point-in-time status.

**Current — independent AI review follow-up:** CodeRabbit code review passed
docstring coverage at 92.35%. Verified follow-ups normalize source order in version
3 roots, preserve unknown call status, correct two network/path docstrings, and
propagate cancellation even if settlement fails. Groq/Ollama resume checks verify
the existing RUNNING-task fence. Current focused 53 benchmark, eight runtime and
94 acceptance/specialist scopes pass (overlap). The final full suite is rerunning.
CodeRabbit separately audited all 108 labels but declined approval: 18 ambiguous
negatives, duplicate governance evidence across splits, and CRLF/LF binding drift.
Drafts are clarified, the held-out rubric scenario is distinct, and immutable JSON
exports use LF. Fresh corpus/strategy bindings await re-audit; no self-approval,
held-out inference or activation. Earlier 487-pass evidence remains historical;
one obsolete intermediate full run was deliberately stopped and retained.
[PR #5](https://github.com/alokgupta001/AI-project-portfolio-manager/pull/5) and
[audit receipt](../verification/sprint11_1/review-closeout/label-audit-round-1.json).
Normal 0012, seven disabled profiles, $0 and 21 older artifact changes remain
preserved. Stop before Sprint 12.

**Current — 23 October 2026, review closeout:** PR #4 merged at `72e0b8e` after
both hosted foundation checks passed at `d341605`. Branch
`sprint-11-1-review-closeout` fixes all four remaining verified CodeRabbit findings:
stable local evidence roots/legacy fail-closed history, propagated cancellation
after settlement, pre-binding context size rejection, and contained heartbeat
cleanup errors. Eight new regressions reproduced the old behavior; focused 50
benchmark and five DB cases pass. Production function contracts cover 186/186
non-migration functions in the original diff; AST checks prove documentation-only
files retain executable behavior. Static/contracts/frontend checks pass; full
disposable DB lifecycle/drift and **487 backend tests pass** with one inherited
Starlette warning. [PR #5](https://github.com/alokgupta001/AI-project-portfolio-manager/pull/5)
is published; hosted CI and CodeRabbit review are in progress.
[Evidence](../verification/sprint11_1/review-closeout/README.md).
The user declined reviewer nomination and asked us to arrange it. A
separate CodeRabbit AI label audit was requested with the new corpus/strategy binding; no invented
approval or accuracy claim. Normal 0012, disabled profiles, $0, historical quotas,
private files and 21 older artifact modifications are preserved. Stop before 12.
Earlier entries below retain their recorded checkpoint status.

**Current — 23 October 2026, Python audit follow-up:** hosted `bb05047` passed npm
audit and cleanup, then reached six Python advisories in three locked packages.
Update only `certifi` to 2026.10.19, `opentelemetry-api` to 1.45.1 and `pypdf` to
6.21.1. The same exported-lock Python audit now reports no known vulnerabilities;
350 offline backend tests pass, one OCR-runtime test skipped, 128 integration tests
deselected. One inherited Starlette warning remains. Lock consistency passes.
Hosted full-stack verification is next; no normal runtime/data/provider changes.

**Current — 23 October 2026, PR #4 CI repair:** the hosted failure at `ec1f350`
was `npm audit` for Next.js advisories GHSA-2464-fhr4-w9xw and
GHSA-p3m5-59mp-jv5r, followed by cleanup before bootstrap. Pin Next.js 16.4.2 and
its compiler/environment lock entries; only run CI Compose cleanup when `.env`
exists. Local production build, lint, typecheck, formatting and audit pass (zero
vulnerabilities); fake-Docker checks cover cleanup with and without `.env`.
The fix is ready for hosted verification. No normal runtime/data/provider changes.
Independent AT17 acceptance and cloud activation remain blocked.

**Current — PR #4 response-parsing review fix:** verified that malformed completed
responses could leak `AttributeError` from the result parsers. The shared `execute`
handler now maps it to `ModelFailure("INVALID_OUTPUT", "completed")`. Three new
mocked-response cases failed before the fix; all 88 focused adapter/cloud/specialist
tests now pass, with Ruff/format and targeted mypy passing. See the
[fix receipt](../verification/sprint11_1/response-parsing-review-fix.json) for the two
changed-file hashes. Earlier 72-file manifests remain historical. No live calls or
normal environment changes. AT17 remains blocked. The separately diagnosed hosted
Next.js audit failure is outside this fix.

**Current — 22 October 2026, PR published:** [PR #4](https://github.com/alokgupta001/AI-project-portfolio-manager/pull/4)
targets `main` from `sprint-11-1-cloud-specialists`. Implementation commit `a17e72f`
contains 356 files; publication scan checked 1,379 indexed files with no configured
credentials, credential patterns or private runtime files. All 72 implementation
fingerprints match. The two handoff documents were formatted and all documentation
links checked after the PR checkpoint update. Raw test logs retain their captured
whitespace. The 21 older verification artifact modifications remain uncommitted.
Hosted CI is pending. AT17 independent acceptance and normal activation remain
blocked; no deployment or Sprint 12 is authorized by PR publication.

**Current — 22 October 2026, PR preparation:** the user explicitly authorized a
new branch and pull request for Sprint 11.1. Branch `sprint-11-1-cloud-specialists`
starts at merged `origin/main` (`ec6bde6`); its starting tree matches the verified
implementation base. Publish the Sprint 11.1 implementation, tests, planning and
public verification evidence. Leave the 21 older verification artifact changes
outside this commit and retain ignored private configuration locally. Earlier
no-commit/push boundaries are superseded by this request. Independent semantic
acceptance remains BLOCKED; no cloud activation, normal migration or Sprint 12.

**Current — 22 October 2026, remaining-issues repair:** read
[batching/repair](../verification/sprint11_1/CLOUD_BATCH_REPAIR.md) and
[reviewer guide](../verification/sprint11_1/REVIEWER_GUIDE.md). User will nominate an
independent reviewer; do not self-approve labels. Implemented explicit all-nine goal:
Gemini financial/schedule/resource, native Puter risk/governance/agile, Groq team/PMO
then executive, four calls/thirteen nodes with unchanged 512/4/2/90 limits. Preserve
every failed batch/root. Same-run Groq minute waiting can leave partial results if
the deadline cannot fit. Primary scope/digit gates tightened; batch source revocation,
all-member qualification, candidate resume and repair-budget checks added.

Separate six-call/provider repair allocations consumed: eighteen new calls, three
Groq failures and 42 hard-valid role results. Specialist history is 15/15/14, plus
three original Groq probes. Fresh 108-case/54-held-out cloud acceptance draft and
separate scorer/runner/reviewer templates exist. No fresh inference, independent
acceptance allocation, qualification or normal activation. Do not repeat repair
calls or renew their authorization. Actual acceptance requires frozen independent
approval and keeps daily/account/case caps; no automation was created.

Final verification: 475 full backend/lifecycle passes, 48 final cloud acceptance/
provider/scorer checks (overlap), three DB all-nine/repair/crash cases and one focused
browser journey pass. Browser verifies all-nine selection, terminal partial coverage,
zero accessibility violations and responsive/keyboard behavior at 1440/768/360.
Queued response/test-body assertion failures are retained and corrected. Source
checks: 72 fingerprints, Ruff 176 files, mypy 65 modules, contracts/frontend/inventories/
links pass; npm audit zero vulnerabilities. [Closeout](../verification/sprint11_1/implementation/batch-closeout.json)
verifies normal 0012/HTTP200, all 70 table hashes/five original objects/24 frozen
files preserved against the fresh `batch-preservation-20261022` checkpoint. Historical
auth-refresh disposition remains retained. Ollama tray/server had restarted with no
loaded model; stopped again, zero processes, weights/startup preserved. Seven profiles
remain off; no normal migration, tenant egress, commit/push or Sprint12.
Earlier entries below are historical checkpoints, including old provider assignment.

**Current — three cloud providers/nine roles, Ollama stopped:** user requested
Gemini/Groq/Puter and training where feasible. Read [current guide](../03-sprints/active/sprint-11.1/CLOUD_SPECIALISTS.md),
[calibration/review packet](../verification/sprint11_1/CLOUD_CALIBRATION_RESULTS.md)
and [closeout](../verification/sprint11_1/implementation/cloud-specialists-closeout.json).
Ollama tray/server stopped, zero processes; weights/startup preserved. Implemented
native free-allowance Puter transport, separate assignment/qualification, bound
cloud prompts/examples, stricter Gemini required fields and prompt-resume fencing.
26 synthetic calibration requests (Groq 9/Gemini 9/Puter 8): all nine roles have a
current-prompt supported response passing hard checks; seven of nine absence cases
pass, financial/resource rejected. No independent accuracy or qualification claim.
Nine-call Groq/Gemini calibration authorizations are consumed; do not reset/renew
them or exhausted case roots. Original three Groq probes/local roots are retained.

Fine-tuning is unavailable through these current free integrations. 36 original
reference-informed training examples/export exist; no weights trained/uploaded.
Final 198 offline, 101 DB/provider and 37 prompt-fence DB scopes pass (overlap).
Full backend/lifecycle checkpoint: 446 passes/three cloud context-fixture failures,
all affected cases corrected and verified in final scopes; not a clean full pass.
65 source fingerprints, 24 frozen files and five objects verified. 69/70 normal
table hashes unchanged; original 65 refresh-token rows retained with two added and
one used flag consumed, consistent with ordinary session refresh. Initial strict
snapshot failure/disposition retained. Normal 0012/HTTP 200, seven profiles disabled,
no tenant scopes/qualified classes/normal rollout. AT17 independent cloud acceptance
remains BLOCKED. Earlier local-trial/optional-native-Puter next actions are historical.

**Current — authorized small Ollama trial:** the user subsequently approved a small
local model experiment. See [setup/results](../03-sprints/active/sprint-11.1/OLLAMA_SMALL.md).
Installed Qwen3 0.6B and native `ppm-small` preset (2,048 context/512 output defaults),
with a launcher that disables thinking and requests immediate unloading. Fresh RAM
was sufficient to test alongside the running project; Docker was not stopped.
Four local requests completed: two simple fixed-fact controls passed, while the
initial/project-format one-item repair both failed unchanged hard validation. The
same risk root is exhausted at two attempts. No task class is qualified or activated.
Corrected Windows memory sampling to include runner descendants; measured project
peak 1,138 MiB led to a 1,536 MiB small-model reservation plus unchanged 2,048 MiB
headroom (3.5 GiB initial availability). Final 53 offline tests pass. Existing 4B
gates, cloud credentials/three Groq admissions and normal 0012 remain unchanged.
Earlier statements below that no small-model trial was authorized are superseded.

**Current hardware constraint:** the user reports that sufficient free RAM cannot be
made available on this laptop. Treat local Ollama inference as unavailable on this
device, rather than repeatedly requesting RAM cleanup or local benchmarks. Keep the
installed model/integration and all memory gates; no smaller model installation,
generation or lowered headroom policy is authorized by this constraint. The user's
existing cloud-setup preference remains the practical next route: independently
reviewed synthetic qualification of an already authorized free provider. Cloud
profiles are still disabled/unqualified; actual project egress and normal rollout
remain separately gated. This updates the local-testing next action below without
altering the nine AI roles, arithmetic, $0 budget or recorded acceptance failures.

17 October 2026 — **Whole-sprint implementation follow-up is current.** Read
[Sprint 11.1 handoff](../03-sprints/active/sprint-11.1/HANDOFF.md) and
[benchmark workflow](../03-sprints/active/sprint-11.1/BENCHMARK.md). The missing local
benchmark runner, 108 draft synthetic cases/54 held out and independent bound review/
scorer now exist; all cases prepare offline with zero calls. Final focused 51 tests
pass; packaged scope 58 passes after correcting a missing public template. Full
lifecycle/drift passed; full backend 422 passed plus the six corrected fixture errors
is retained honestly. Fresh normal 0012/70 table/five object/24 frozen-file preservation
passes. AT17/model qualification remains BLOCKED: independent label approval and real
measurements are absent, and the user's local-testing deferral remains. Optional
activation is deferred; no new provider call, normal rollout, commit/push or Sprint 12.
The cloud/setup/planning entries below describe earlier checkpoints.

Final follow-up receipts: full browser 18 passes plus separate/final hybrid pass
(28.8 s after fixing unavailable-role support text); final corpus scope 51 passes.
[Closeout](../verification/sprint11_1/implementation/completion-closeout.json) verifies
55 source/config/test/image fingerprints, 24 frozen files, all current prepared corpus
hashes, four disabled profiles and all three original Groq admissions. Normal readiness
HTTP 200; no new live requests. Implementation code is complete; AT17 remains BLOCKED.

17 October 2026 — **Cloud credential checkpoint is current.** Read [provider status](../03-sprints/active/sprint-11.1/CLOUD_PROVIDER_STATUS.md) and [handoff](../03-sprints/active/sprint-11.1/HANDOFF.md). User selected cloud setup for now. Groq/Puter/DeepInfra credentials passed read-only authentication; DeepInfra reports inference suspended for balance/no scoped credit, and Puter needs a verified native free driver. Three bounded synthetic Groq requests were consumed: one configuration rejection, two complete responses rejected by hard gates. Decoder identity/schema fixes passed 110 offline tests; no successful live retest or model qualification claimed. Keep profiles/default-off v2 disabled; normal remains 0012. Prior installation/setup entries below are historical checkpoints.

17 October 2026 — **Provider/local setup follow-up is current.** See [setup](../03-sprints/active/sprint-11.1/PROVIDER_SETUP.md) and [handoff](../03-sprints/active/sprint-11.1/HANDOFF.md). Ollama 0.40.5 and Qwen3 4B Q4_K_M are installed; exact digest and Docker-to-loopback reachability recorded. Added guarded Groq/OpenRouter/Mistral transports after the user selected these free-tier providers. 103 focused offline and 16 isolated DB tests passed. Keys remain pending in ignored `artifacts/local/ai-v2.env`; no inference/cloud authentication calls or model qualification occurred. Latest measured free host RAM 1261 MiB is below the 6144 MiB 4B gate. Normal DB remains 0012 and v2 remains off. Continue pending keys, resource envelope, independent labels and bounded qualification; no Sprint 12.

17 October 2026 — [Sprint 11.1 implementation handoff](../03-sprints/active/sprint-11.1/HANDOFF.md) is current. Hybrid contracts, bounded DAG/checkpoints, provider eligibility/global admission, repair/critique and baseline-versus-AI UI are locally implemented/verified behind a default-off v2 flag. [Verification](../verification/sprint11_1/IMPLEMENTATION.md): 314 full-suite checkpoint, final 52-unit/13-DB scopes and both browser journeys passed; counts overlap. Normal DB remains 0012 with 70 table/five object/24 frozen-file hashes unchanged. Real-model qualification BLOCKED, optional Groq/embeddings deferred; no live model calls, normal deployment, commit/push or Sprint 12. Following planning/prior-sprint entries are historical checkpoints.

17 October 2026 — [Sprint 11.1 planning handover](../09-planning/sprint-11.1/SPRINT_11_1_HANDOVER.md) and [package index](../09-planning/sprint-11.1/README.md) are the current architecture-planning checkpoint, updated with ADR 11.1-11: all nine roles support optional qualified AI interpretation alongside deterministic services. Goal-aware calls and separate baseline/semantic coverage replace the initial permanent role split. Source inspected at `d0ebe32`; application code, migrations, normal data and provider configuration unchanged. Planning baseline: 148 passed, one skipped, 108 deselected; these application tests were not rerun for the documentation revision. Future implementation starts at T01; no v2 implementation, model qualification or deployment is claimed. The Sprint 11 implementation history below remains authoritative for its recorded scope.

PR #3 follow-up — 16 October 2026: [review fixes](../04-testing/sprint-based/sprint-11/REVIEW_FIXES.md)
on `sprint-11-specialist-review` supersede the uncommitted checkpoint below.
Forward test head 0014; normal head 0012 preserved. Output-budget increase deferred
under the existing limits. No merge, deployment or Sprint 12.

Current — 16 October 2026: [Sprint 11 handoff](../03-sprints/completed/sprint-11/HANDOFF.md), [report](../03-sprints/completed/sprint-11/SPRINT_REPORT.md) and [fresh tests](../04-testing/sprint-based/sprint-11/TESTING_REPORT.md). All three Sprint 11 packages are implemented with deterministic acceptance; real-provider semantic quality UNVERIFIED/BLOCKED. Normal head remains 0012; 0013 validated only in disposable test databases. Uncommitted work, USD 0, no deployment. Stop before Sprint 12. Earlier stop-before-11 statements below describe completed historical tasks.

## Historical checkpoints before Sprint 11

**Closeout — 16 October 2026: Sprints 8.1 and 10 are COMPLETED for their implemented development scope.** The reviewed application checkpoint `631c149` passed [hosted CI](https://github.com/alokgupta001/AI-project-portfolio-manager/actions/runs/38885041673), including regression, migration and browser checks. The current pilot Word guide is rendered and visually verified in the linked closeout evidence. Earlier blocked/active statements below describe their recorded checkpoints. Production deployment, broad real-model/agent quality and scale remain OPEN release/successor gates. Stop before 11. [Completed pilot](../03-sprints/completed/sprint-8.1/README.md) · [Completed gateway](../03-sprints/completed/sprint-10/README.md) · [Closeout](../10-reference/SPRINT-8.1-AND-10-CLOSEOUT.md). Next planned sprint: 11; its execution still requires a direct instruction.

## Historical record before closeout

**16 October documentation closeout:** [All previous-sprint documentation reconciled](../10-reference/PREVIOUS-SPRINTS-DOCUMENTATION-CLOSURE.md). Current Gemini $0 smoke and non-expiring confirmation are recorded; old blocked/planned statements are labeled historical. General model quality, CI/Word/production gates remain open. Sprint 11 is untouched and requires separate authorization.

16 October 2026: [Gemini $0 follow-up](../04-testing/sprint-based/sprint-10/GEMINI-FOLLOWUP.md)
adds free-tier Gemini with user-confirmed no billing account, bounded real synthetic
smoke success and explicit source fallback. Read the
[operator guide](../07-setup-and-deployment/GEMINI-FREE-TIER.md) for the one-time
confirmation and request limits. The user subsequently requested removal of the
daily expiry; the existing verified key/project no longer needs renewal.
Full model-quality/production gates remain open.
The 15 October checkpoint below is retained historical evidence.

## Historical checkpoints

15 October 2026: Sprint 10 local implementation VERIFIED; overall acceptance OPEN (provider BLOCKED). Read
[Sprint 10 handoff](../03-sprints/completed/sprint-10/HANDOFF.md),
[report](../03-sprints/completed/sprint-10/SPRINT_REPORT.md) and
[testing/documentation closure](../04-testing/sprint-based/sprint-10/README.md).
Normal head **0012_ai_runtime** is applied following verified 0011. All 66 established
table hashes/counts, five original objects and frozen files preserved. Normal services,
worker round trip and scanner probe pass. Main base b98110e, all work uncommitted.
150 backend tests, 16 browser scenarios and 12 offline evaluation cases pass; static,
contracts/audits pass. Private backups remain ignored; exact checkpoint is linked in
the handoff. Preserve all now-applied 0001â€“0012, .env, grants/privacy and prior work.

User explicitly authorizes only mocks/fallback: real-provider acceptance BLOCKED,
no paid calls or charges. Stop before 11. Earlier Word visual, hosted CI and
production/release gates stay open. Dated history below retains its actual scope.

# Preserved technical handoff history

15 October 2026 documentation follow-up: the [Sprint 09 hub](../03-sprints/completed/sprint-09/README.md)
now links current learning, user/demo/operator guides, source inventories, tests and
bugs/fixes. [Documentation closure](../04-testing/sprint-based/sprint-09/DOCUMENTATION_CHECKS.md)
records checks and remaining gates; status/catalogue/tracker/mapping are reconciled.
Normal head remains `0011_document_sources`; all work remains uncommitted. Earlier
Word visual/hosted CI gates stay open. **Stop before Sprint 10.**

## Sprint 09 complete locally â€” 15 October 2026

Current normal head **0011_document_sources**, following the actual 0010 baseline.
See [Sprint 09 handoff](../03-sprints/completed/sprint-09/HANDOFF.md),
[report](../03-sprints/completed/sprint-09/SPRINT_REPORT.md),
[checks](../04-testing/sprint-based/sprint-09/TESTING_REPORT.md) and
[source contract](../contracts/documents.md). Library, safe extraction/OCR, scoped
keyword/citations/downloads, assessment references, policy/hold/retention/purge and
scratch recovery are accepted locally. Semantic/hybrid interfaces remain pending 10/11.

Fresh quiesced rollout preserved all 62 established table counts/hashes, five original
object hashes and ten applied migration files; a refresh-token row added before the
upgrade was retained. Existing .env, volumes, pgAdmin and prior work remain. Normal
web/API/worker/dispatcher/scanner are healthy. Changes remain uncommitted on main at
base b98110e; no push or cloud deployment. Full backend 123 passed, focused 24 plus
final security 9 passed, 14 browser regressions plus final source journey passed.

**Stop before Sprint 10.** Earlier 8.1 hosted-CI/Word-layout and production release
gates are not closed. The dated entries below are preserved historical checkpoints.

## Local database viewer â€” 10 October 2026

User-requested pgAdmin desktop viewer is running at <http://localhost:5050> with
the existing `ppm_local` connection preconfigured. See
[database viewer setup](../07-setup-and-deployment/DATABASE-VIEWER.md) and
`compose.database-viewer.yaml`. HTTP 200, viewer-to-database connection and browser
server/database list verified; 63 public tables, three organizations, zero project
rows. Existing web/API healthy; migration remains `0008_pilot_completion`.
Only the viewer was added; no application data or migrations were modified.
No Sprint 09 work was started. The local bootstrap secret is ignored under
`artifacts/local/`; preserve it and the existing `.env` and Docker data volumes.

**Sprint 8.1 implemented locally, acceptance OPEN**, 2026-10-09. Applied head `0008_pilot_completion`; preserved existing normal data. See [Sprint 8.1 handoff](../03-sprints/completed/sprint-8.1/HANDOFF.md), [report](../03-sprints/completed/sprint-8.1/SPRINT_REPORT.md), [pilot contracts](../contracts/pilot.md) and [user guide](../03-sprints/completed/sprint-8.1/SPRINT_8_1_USER_GUIDE.md). Real SMTP delivery BLOCKED; hosted CI and regenerated DOCX layout UNVERIFIED. Stop before Sprint 09; no deployment authorization.

## Preserved Sprint 08 handoff history

**Sprint 08 complete locally**, verified 2026-10-09. Normal migration `0007_durable_jobs`; healthy local web/API 3000/8000, worker and dispatcher running. Branch `main`, base `90564405bcacc8389e34f3b06d8ab8d00984c5c1`; Sprint 08 changes remain uncommitted alongside preserved pre-existing work.

Read [Sprint 08 handoff](../03-sprints/completed/sprint-08/HANDOFF.md), [report](../03-sprints/completed/sprint-08/SPRINT_REPORT.md), [checks](../04-testing/sprint-based/sprint-08/TESTING_REPORT.md) and [jobs/integrations contract](../contracts/jobs-integrations.md).

Accepted: 63 full backend tests, 8 final focused job tests, 9 browser tests, static/source gates, normal migration/data/worker/restart preservation. Live Jira/GitHub credentials and sync remain unverified; fixture acceptance is explicit. All 54 established table hashes/counts unchanged. Applied head 0007 is frozen.

**Stop before Sprint 09**; it requires separate authorization. No AI/OCR/cloud deployment or production-readiness claim. Sprint 07 CI correction/history remains in [its handoff](../03-sprints/completed/sprint-07/HANDOFF.md).

## Subsequent verification and repair â€” 9 October 2026

See the [fresh Sprint 00â€“08 verification report](../04-testing/SPRINT_VERIFICATION_REPORT.md). Overlapping connector field paths are now rejected before persistence; regression tests cover both orders and the UI error/corrected import flow. Fresh results: 67 backend tests, nine existing browser scenarios and one enhanced focused browser scenario passed; seven direct SQL browser-record assertions passed. Normal service rebuild preserved all 60 current public tables and the original checkpoint. Live provider authentication remains blocked; overall end-to-end status is NOT VERIFIED for those implemented provider capabilities. Existing changes remain uncommitted and applied migrations were not edited.

## Planning-only audit and roadmap â€” 9 October 2026

Implementation baseline remains Sprint 08 / migration 0007. [Gap audit](../09-planning/SPRINT_8_1_GAP_AUDIT.md), [Sprint 8.1 plan](../09-planning/SPRINT_8_1_PLAN.md), [09â€“23 roadmap](../09-planning/FUTURE_SPRINT_ROADMAP.md), [traceability](../09-planning/FEATURE_GAP_TRACEABILITY.md) and [release criteria](../00-overview/FINAL_PRODUCT_SCOPE_AND_RELEASE_CRITERIA.md) are now the proposed future planning pack. 8.1 is not implemented or started; no application code, applied migrations or completed reports were changed by the planning task. Read current working tree before implementation. Frozen original prompts/specifications are preserved. Separate authorization is still required to implement the next sprint.

## Sprint 09 folder correction â€” 15 October 2026

Canonical Sprint 09 documents now live in
[completed/sprint-09](../03-sprints/completed/sprint-09/README.md).
The misleading planned compatibility stub and empty folder were removed; no second
active copy remains. Internal Markdown links and documentation validation now use
the completed location. Local acceptance limits and open CI/Word/release gates are
unchanged. No application, data or migration change; stop before Sprint 10.
