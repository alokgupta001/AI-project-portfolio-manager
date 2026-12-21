# Reviewer Q&A and Step-by-Step Browser Demo Guide

This guide prepares you for questions from **technical reviewers, product/PMO stakeholders, or anyone seeing Enterprise PPM for the first time**.

Every question includes:
1. **Direct Answer** — clear, honest, and easy to say out loud.
2. **Why It Is There** — the business or engineering problem behind the design.
3. **How to Show It in the Browser (Step by Step)** — exact navigation paths, buttons, and what to point out on screen.

> **Companion guides:** See the [Project Presentation Guide](PROJECT_PRESENTATION_GUIDE.md), the [Complete Website Walkthrough](WEBSITE_WALKTHROUGH.md), the [Interactive Platform User Guide](platform-user-guide.html), and the deeper engineering answers in [Explain the Project in an Interview](../02-learning/01-project-foundations/INTERVIEW_PREPARATION.md). For operational boundaries and active schema/gates, see [Current Project Status](../03-current-project-status.md) and the [Latest Technical Handoff](../handoffs/LATEST.md).

---

## Pre-Demo Browser Checklist (30 Seconds Before You Present)

Before walking a reviewer through the app:

1. Open `/system` (`http://localhost:3000/system`) and confirm **Foundation status** shows **Services ready** with green **Connected** dependencies, plus the **Schema revision** (`0020_guided_cloud_timeout`, or `0021`/`0022` when optional ML registry/feedback migrations are applied).
2. Open `/` (`http://localhost:3000/`) and sign in as an **Admin** account if you plan to demo **History & baselines** (`/ml`), **Try delay prediction** (`/ml/delay`), **Model registry** (`/ml/registry`) actions, or **Integrations & jobs** (`/integrations`), because those governance/research tools restrict writes to Admins.
3. Keep the left sidebar visible (under **Plan & deliver**, **Evidence & intelligence**, and **Workspace**) so reviewers can follow where each capability lives.

---

## Quick Reference: Probable Reviewer Questions at a Glance

| Question | Core Point | Live Screen |
| --- | --- | --- |
| Q1. What problem does this solve? | Stops "watermelon" projects by comparing human status vs evidence | `/` |
| Q2. Give me a 3-minute tour. | Overview → Diagnose → Project Presentation → AI → ML Gate | `/` → `/present/<id>` |
| Q3. Why two health statuses? | `Reported health` (human) vs `Computed/Evidence health` (math) | `/`, `/command-center` |
| Q4. Why `Green` evidence but `Amber` reported (or `Unknown`)? | Weighted risk `40/35/25`, critical gates separate, missing ≠ zero | `/` → **Diagnose** |
| Q5. Difference between Home, Portfolios, Command Center? | Triage vs Portfolio summary vs Deep multi-tab investigation | `/`, `/portfolios`, `/command-center` |
| Q6. What is inside Projects & **Present project**? | System of record + guided 9-step executive walkthrough | `/projects/<id>`, `/present/<id>` |
| Q7. How do you stop overwritten edits or fake history? | Revision locking (`If-Match` `412`/`428`), baselines, append-only audit | `/projects/<id>` |
| Q8. How does Resource Planning measure overload? | Working calendars, time off, allocations, and effort privacy | `/resources` |
| Q9. How do Maturity Assessments stay objective? | Frozen framework snapshots + separate Respondent and Reviewer | `/assessments` |
| Q10. How are Documents secured & cited? | ClamAV scan, `pypdf`/Tesseract OCR, exact span/page citations | `/documents` |
| Q11. What do Integrations do without live Jira keys? | Authority/token governance, conflict logs, durable worker jobs | `/integrations` |
| Q12. How does AI Chat avoid hallucinating numbers? | Scoped live DB reads first, clickable record/doc citations | `/ai`, **Diagnose** modal |
| Q13. Difference between **AI Chat** and **Agents**? | Q&A lookup vs structured 9-specialist review with human sign-off | `/ai`, `/agents` |
| Q14. Why local models / `$0` limits instead of open GPT calls? | Zero surprise billing, tenant isolation, deterministic fallbacks | `/ai` |
| Q15. What is **Milestone forecast** & why `Synthetic training data`? | Live project counts scored transparently with Brier baseline | `/projects/<id>/forecasts` |
| Q16. What is **History & baselines** (`/ml`)? | Offline single-CPU lab with leak-free `as-of` splits | `/ml` |
| Q17. What is **Try delay prediction** (`/ml/delay`)? | Interactive "what-if" Ridge simulator on synthetic benchmark data | `/ml/delay` |
| Q18. What is **Model registry** & why does it say `BLOCKED`? | Cryptographic SHA-256 lock + fail-closed promotion gate + drift feedback | `/ml/registry` |
| Q19. How is multi-tenant data isolated? | Active org session + app checks + composite FKs + PostgreSQL RLS | `/account`, top switcher |
| Q20. How are auth, CSRF & retries hardened? | Signed JWT + revocable sessions, CSRF cookie/header, idempotency | Network tab / `/account` |
| Q21. What is intentionally gated vs production-ready? | Honest separation of deterministic core vs gated AT17/ML serving | `/ml`, `/ml/registry`, `/ai` |

---

## Part 1: Big Picture & Demo Flow

### Q1. What problem does Enterprise PPM actually solve that Jira, spreadsheets, or slide decks don't?

- **Direct Answer:** In many organizations, projects look "Green" in weekly slide decks until right before deadline ("watermelon projects": green on the outside, red inside). Enterprise PPM puts schedule milestones, budgets/spending, staffing capacity, risk registers, maturity assessments, and supporting documents in **one governed system of record**, computes explainable health directly from evidence, and highlights discrepancies automatically.
- **Why It Is There:** Spreadsheets allow manual overrides without audit trails, and task trackers rarely connect staffing overload, financial overrun risk, and document evidence to executive reporting.
- **How to Show It in the Browser (Step by Step):**
  1. Open `/` (**Workspace overview**).
  2. Point to the top summary strip (**Portfolio statistics**) and the **Portfolio health** donut chart showing **Green**, **Amber**, **Red**, and **Unknown** counts across visible projects.
  3. Scroll to **Projects in focus** and point to a row showing **Review discrepancy** between **Computed health** / **Evidence health** and **Reported health**.

---

### Q2. Can you show me the whole platform in 3 minutes?

- **Direct Answer:** Yes—the built-in **Present project** mode and the **Overview → Diagnose → Forecasts → AI → ML Gate** loop cover everything without guessing.
- **Why It Is There:** Reviewers need to see how an executive moves from a portfolio-level warning down to verifiable evidence, forecasts, and governance controls in a few clicks.
- **How to Show It in the Browser (Step by Step):**
  1. Start on `/` (**Workspace overview**) → click an attention project or click **Diagnose** on a row in **Projects in focus**.
  2. Inside the **Diagnose** modal, show the 3 weighted health factors, the **ML milestone forecast**, and **AI diagnosis**, then click **Open project**.
  3. On `/projects/<id>`, click **Present project** (top right) to open the guided 9-step walkthrough (`/present/<id>`), or inspect **ML Forecasts** and **AI Chat**.
  4. Finish by opening **Evidence & intelligence → History & baselines** (`/ml`) and **Model registry** (`/ml/registry`) to show how ML quality and safety are governed.

---

## Part 2: Dashboards, Health Math & Command Center

### Q3. Why does a project show two health values (`Computed health` / `Evidence health` vs `Reported health`)?

- **Direct Answer:** **Reported health** is what the project manager manually declared (`Unknown`, `Green`, `Amber`, `Red`). **Computed health** (`Evidence health`) is what the server calculates deterministically from underlying schedule, financial, and capacity evidence using weighted risk points (`40%` Schedule, `35%` Financial, `25%` Capacity; `health = 100 - weighted risk`). Both are kept side by side so disagreements surface immediately as a **Review discrepancy**.
- **Why It Is There:** Human context matters (a PM may know an issue is already mitigated), so the platform does not erase human judgment—but it refuses to hide what the numbers say.
- **How to Show It in the Browser (Step by Step):**
  1. Go to `/` (**Workspace overview**) and check the **Projects in focus** table columns: **Computed health**, **Evidence health**, **Reported health**, and **Cause & solution**.
  2. Expand **Sources & metric definitions** just below the table to show the exact `Metric version` and `Policy revision`.
  3. Click into `/projects/<id>` → expand **Show health evidence** (under **Evidence health**) to display each factor's `weight`, `risk points`, and explanation.

---

### Q4. Why can a project say `Green` evidence health when it has overdue milestones or an `Amber` / `Unknown` status?

- **Direct Answer:** Two deliberate rules cause this:
  1. **Weighted averaging vs critical gates:** A project can have `0` schedule risk and `0` capacity risk alongside small financial risk (`5.00` × `35%` = `1.75` weighted risk points → **Green** evidence health), while still having overdue critical milestones. Open critical gates are flagged **separately** so an average never hides a missed milestone, and a PM may rightly set **Reported health** to **Amber**.
  2. **Missing inputs produce `Unknown`, not `Green` or `0`:** If a project is missing a working calendar, metric plan, approved budget, or next-28-day staffing allocation, that component is missing and computed health stays **Unknown** until real evidence is supplied.
- **Why It Is There:** Never treat "no data entered yet" as "everything is healthy," and never let high scores in one area silently mask an overdue critical gate.
- **How to Show It in the Browser (Step by Step):**
  1. On `/`, click **Diagnose** on a project in **Projects in focus** (or click an item under **Projects to review**).
  2. Point to the breakdown of **Schedule · 40%**, **Financial · 35%**, and **Capacity · 25%** and any overdue critical milestone callout.
  3. Point to the direct fix links (**Open Metric plans**, **Open Budget lines**, **Open Resource planning**, or **Open milestones**) that tell the user exactly which missing input to supply.

---

### Q5. Why are there three dashboard views: Workspace overview (`/`), Portfolios (`/portfolios`), and Command center (`/command-center`)?

- **Direct Answer:** Each answers a different audience's question:
  - **Workspace overview (`/`):** Daily home base for filtering health bands, spotting **Projects to review**, launching **Diagnose**, checking period spend, and jumping to your next task.
  - **Portfolios (`/portfolios`):** Clean executive summary dashboard ("See what's on track and where to look closer") with portfolio KPIs, health donut, and attention queue.
  - **Command center (`/command-center`):** Deep investigation console with **Portfolio** + date range selectors, **Saved dashboard views**, four specialist views (**Executive**, **Delivery**, **Risk**, **Resource**), drill-down source facts, and **Export metric DTO**.
- **Why It Is There:** Keeps the landing screen fast and actionable for everyday users while giving PMO analysts a sliceable investigation workspace.
- **How to Show It in the Browser (Step by Step):**
  1. Click **Workspace overview** (`/`) → toggle the **Portfolio** and **Activity period** (`Last 30 days` / `90` / `365`) filters and click any slice/bar in **Portfolio health** to filter **Projects in focus**.
  2. Click **Portfolios** (`/portfolios`) in the left sidebar → click **Open command center**.
  3. On `/command-center`, switch across **Executive**, **Delivery**, **Risk**, and **Resource** tabs, save a personal filter under **New view name → Save view**, and click **Export metric DTO**.

---

## Part 3: Delivery, Presentation Mode & Audit Safety

### Q6. What can someone manage inside a single project (`/projects/<id>`), and what is **Present project**?

- **Direct Answer:** Opening any project opens the full delivery workspace with dedicated tabs for **Work items**, **Milestones**, **Sprints**, **Blockers**, **Risks**, **Benefits**, **Metric plans**, **Dependencies**, **Budget lines**, **Expenditure**, **Allocations**, **Status updates**, **Plan baselines**, **Goal alignment**, and (for Admins) **Access grants**. Clicking **Present project** launches `/present/<id>`, a clean 9-step guided walkthrough that pairs explanatory notes with live project data and AI/ML panels.
- **Why It Is There:** Teams manage detailed execution in one place, and presenters don't have to build manual PowerPoint screenshots that go stale immediately.
- **How to Show It in the Browser (Step by Step):**
  1. Go to **Plan & deliver → Projects** (`/projects`) and open any project.
  2. Show the summary cards (**Reported health**, **Approved budget**, etc.) and click through tabs like **Milestones**, **Work items**, **Budget lines**, **Expenditure**, and **Allocations**.
  3. Click **Present project** in the header (or navigate to `/present/<project_id>`), step through the presenter banner, and click **Exit** to return.

---

### Q7. How do you prevent two managers from overwriting each other's changes or rewriting project history?

- **Direct Answer:** Three safeguards enforce integrity:
  1. **Optimistic concurrency (`revision` / `If-Match`):** Every editable record carries an integer `revision`. Saves send `If-Match: <revision>`. If someone else saved first, the backend rejects the stale write (`HTTP 412` / `428`) so nothing is silently overwritten.
  2. **Immutable baselines & audit trail:** **Plan baselines** (`baselines`) and **Status updates** (`status_updates`) cannot be silently edited after creation (`Immutable plan history`), and every mutation writes an append-only row to `ppm_record_audit` inside the same database transaction.
  3. **Idempotent creates/actions:** Requests include an `idempotency-key` so browser retries never create duplicate records.
- **Why It Is There:** Enterprise governance fails if deadlines, budgets, or past approvals can be retroactively altered without trace.
- **How to Show It in the Browser (Step by Step):**
  1. Open any project (`/projects/<id>`), click **Project history** (or open a record's audit history) to view immutable change logs.
  2. Click the **Plan baselines** tab and show that frozen baseline plans have no destructive overwrite edit control.
  3. *(Technical proof)* Open Chrome DevTools → **Network**, edit a work item or record and click **Save record**, and show the `if-match` and `idempotency-key` headers on the request.

---

## Part 4: Resource Planning & Maturity Assessments

### Q8. How does Resource Planning (`/resources`) calculate capacity and protect employee privacy?

- **Direct Answer:** Resource Planning compares each person's **Working calendar** (working days, excluding weekends) minus **Approved time off** against their project **Allocations** to render a **capacity heatmap**, **Team workload support signals**, and **Staffing matrix**. Sensitive **Actual effort** (`ppm_effort` / timesheets) requires an explicit separate permission beyond general resource visibility.
- **Why It Is There:** Guessing capacity with flat headcount ignores holidays, leave, and shared multi-project allocations—and timesheet hours often carry HR/payroll sensitivity that Viewers or unrelated managers should not see.
- **How to Show It in the Browser (Step by Step):**
  1. Click **Plan & deliver → Resource planning** (`/resources`).
  2. Under **Staffing scope**, pick a resource profile to load `<Name>: capacity heatmap`.
  3. Inspect **Team workload support signals** and switch across sub-views in **Staffing matrix** (**Allocations**, **Working calendars**, **Approved time off**, **Resource access**).

---

### Q9. How do Maturity Assessments (`/assessments`) prevent teams from grading their own homework?

- **Direct Answer:** Assessments separate framework design, answering, and review:
  1. Admins publish an immutable **Framework version** snapshot (questions, weights, rubrics) so later edits never distort historical comparisons.
  2. Weighted scores are computed deterministically (`0–100`) separately from text completion coverage.
  3. An assignment requires **two different people** for **Respondent** (answers + private evidence) and **Independent reviewer** (verifies evidence and approves/rejects). Viewers can read shared completed results without accessing raw private evidence.
- **Why It Is There:** Ensures maturity scores represent audited working practices rather than unverified self-scores.
- **How to Show It in the Browser (Step by Step):**
  1. Click **Plan & deliver → Maturity assessments** (`/assessments`).
  2. Under **Framework library**, show published immutable versions vs drafts.
  3. Under **Assessments**, select an assessment to inspect dimension score calculations, evidence requirements, and separate respondent/reviewer assignments.

---

## Part 5: Document Library & Integrations

### Q10. How are uploaded documents (`/documents`) verified against malware and tied back to claims?

- **Direct Answer:** Authorized Admins and PMs upload PDF, DOCX, TXT, or image files (up to 8 MiB). Before indexing, a healthy **ClamAV daemon** (`:3310`) scans the file in quarantine; then `pypdf` or **Tesseract OCR** extracts text into versioned chunks with SHA-256 checksums, paragraph/page locations, and exact character spans. Authorized downloads use short-lived signed 60-second tickets.
- **Why It Is There:** Project evidence must be malware-safe, immutable by version, and traceable down to an exact page/paragraph when audited.
- **How to Show It in the Browser (Step by Step):**
  1. Click **Evidence & intelligence → Document library** (`/documents`).
  2. Use **Find sources** or **Search source text** to search extracted document text and click a cited snippet.
  3. Point to the version metadata, SHA-256 checksum, extraction/OCR details, and **Assessment evidence references** / retention controls.

---

### Q11. What does **Integrations & jobs** (`/integrations`) actually prove if live Jira/GitHub credentials aren't connected?

- **Direct Answer:** It manages **source authority** (approving, rotating, or revoking connector tokens), **cross-source conflict resolution**, and **durable background job tracking** backed by Celery, Redis, and a database transactional outbox with generation-fenced worker leases. Verified Jira/GitHub fixtures exercise the ingestion, conflict, and authority revocation flows end to end without needing live paid tenant OAuth keys in local development.
- **Why It Is There:** In real deployments, bad connectors can overwrite trusted data or silently stall; separating connector authority governance from vendor OAuth lets teams audit safety and recover stale jobs reliably.
- **How to Show It in the Browser (Step by Step):**
  1. Click **Evidence & intelligence → Integrations & jobs** (`/integrations`).
  2. Show **Create connection** and **Connections & sync history** (source authority status, token rotation/revocation controls).
  3. Scroll to **Job progress & data quality** to show durable background job statuses and conflict/quality inspection.

---

## Part 6: AI Chat, Specialist Agents & Guardrails

### Q12. How does **AI Chat** avoid hallucinating project dates, budgets, or health scores?

- **Direct Answer:** AI is strictly a **read-only advisor**, never an ungrounded writer. Before an LLM generates an answer, the backend runs scoped queries against the user's authorized project snapshot and documents (`/api/v1/ai/chat` or deterministic `/api/v1/ai/project-answer`), and returns claims paired with clickable source citations (`ClaimSources`) linking directly to the underlying work item, milestone, metric plan, or document snippet.
- **Why It Is There:** Executives will not trust an assistant that invents a finish date or budget figure; every claim must be verifiable in one click back to the database or uploaded file.
- **How to Show It in the Browser (Step by Step):**
  1. **Option A (Fastest — from Home):** On `/`, click **Diagnose** on a project → look at **AI diagnosis** in the modal (showing active model, e.g., local Ollama Qwen3 or configured provider, and clickable cited source pills below the answer).
  2. **Option B (Full chat workspace):** Click **Evidence & intelligence → AI Chat** (`/ai`), select a project in **Chat project (optional)** (or open **AI Chat** from inside `/projects/<id>`), choose an **AI model**, ask *"Why does this project have this health status?"* (or include the word `table` for tabular **Finding | Source records** view), and click any cited source link below the reply.

---

### Q13. What is the difference between **AI Chat** (`/ai`) and **Agents & recommendations** (`/agents`)?

- **Direct Answer:**
  - **AI Chat (`/ai`):** Interactive conversational lookup scoped to a project or workspace, plus Admin AI operations/evidence indexing diagnostics.
  - **Agents & recommendations (`/agents`):** Runs structured domain checklists across **9 specialist roles** (`financial`, `schedule`, `sentiment`, `risk`, `resource`, `governance`, `agile_coach`, `pmo`, `executive`) in configurable modes (`Metrics only · no model calls`, `Guided review · limited, one API call`, `Selected specialist interpretation`, `All nine specialists`, etc.) where findings require explicit human review (`approve` / `reject` reason) and never auto-edit plans.
- **Why It Is There:** Chat is great for ad-hoc questions; structured PMO reviews need repeatable specialist lenses (finance, risk, schedule, governance) with auditable human sign-off.
- **How to Show It in the Browser (Step by Step):**
  1. Click **Evidence & intelligence → Agents & recommendations** (`/agents`).
  2. Under **Start a scoped analysis**, select an **Analysis project** and open the **Analysis goal** dropdown to show `Metrics only · no model calls`, `Guided review`, and multi-specialist options.
  3. Inspect a completed analysis run to show structured specialist findings, evidence citations, and human review actions.

---

### Q14. Why does the platform use local Ollama (`Qwen3`), deterministic fallbacks, and `$0` Gemini controls instead of calling OpenAI/GPT everywhere?

- **Direct Answer:** Three reasons:
  1. **Zero surprise spending:** Paid APIs are locked behind an explicit operator ceiling and per-tenant spend limit (default `$0.00`), plus circuit breakers for repeated failures.
  2. **Privacy & offline resilience:** Local Ollama (`local-chat` profile) and pure-Python deterministic engines (`metrics` mode, source keyword fallback) keep sensitive project data local and still work when cloud quotas run out.
  3. **Honest quality gating (Gate AT17):** Semantic cloud agent accuracy (`AT17`) remains intentionally **BLOCKED** pending independent human review of the held-out 54 calibration / 54 test benchmark—never silently marketed as certified.
- **Why It Is There:** Enterprise reviewers routinely reject AI demos that have unbounded token costs, leak confidential records, or falsely claim verified accuracy.
- **How to Show It in the Browser (Step by Step):**
  1. Open `/ai` (`http://localhost:3000/ai`) and scroll past **AI Chat** to **Provider status** and **Tenant spending limit (USD)**.
  2. Show the `$0` spending cap, `USD spent` / `reserved`, circuit breaker status, and explicit status badges explaining what is enabled vs **BLOCKED**.

---

## Part 7: Machine Learning, Baselines, Delay Demo & Model Registry

### Q15. What is **Milestone forecast** on the project page, and why does it badge `Synthetic training data`?

- **Direct Answer:** **Milestone forecast** (`milestone-miss-demo-v1`) estimates the probability that the project's next unfinished milestone due within 30 days will miss its due date. It evaluates real live project numbers (**Days until due**, **Overdue open work**, **Blocked open work**, **Work completed %**, **Critical milestone** flag) against a pre-bundled baseline model fit on 250 fictional projects and evaluated on 100 later fictional projects (`Brier loss 0.140` vs `0.240` constant baseline). The `Synthetic training data` badge explicitly tells users it is a benchmarked baseline estimator—real-world accuracy is unmeasured until genuine historical outcomes qualify.
- **Why It Is There:** Gives PMs an immediate quantitative signal on upcoming milestones while staying 100% honest about what data trained the model.
- **How to Show It in the Browser (Step by Step):**
  1. Open any project with an unfinished milestone due within 30 days (for example, create a milestone due ~15 days out) → click **ML Forecasts** (`/projects/<id>/forecasts`) or view **Milestone forecast** inside **Diagnose** on `/`.
  2. Show the headline miss probability, live input metrics (**Overdue open work**, **Blocked open work**, **Work completed**), and click **Review the work items behind the estimate** to prove the counts match real rows.
  3. Expand **Model evaluation** to show the synthetic training disclosure and Brier comparison, then click **Refresh forecast**.

---

### Q16. What is **History & baselines** (`/ml`, *"History & baseline lab"*) and why isn't training automatic?

- **Direct Answer:** It is an Admin-only offline research workbench where teams test whether classical ML models (`constant baseline`, regularized linear `ridge`, and 32-tree `random forest`) actually beat simple historical averages on dated project records—running locally on **one CPU thread with a fixed seed** (no external AI API calls or downloaded weights). Training requires explicit immutable imports and time-ordered splits so future outcomes can never leak into training sets.
- **Why It Is There:** Most enterprise ML failures come from data leakage or deploying complex models that actually score worse than a constant mean (for example, in the benchmark scenario where the constant training average beats Ridge on held-out MAE). This lab catches that before deployment.
- **How to Show It in the Browser (Step by Step):**
  1. As Admin, open **Evidence & intelligence → History & baselines** (`/ml`).
  2. **1. Import history:** Pick a **History project** and **Outcome target** (`delay`, `overrun`, `risk`, `failure`, `sentiment`), click **Load synthetic example** (loads 90 records), and click **Import history version**. *(Show **Withdraw** in the table too—withdrawing invalidates downstream datasets/artifacts.)*
  3. **2. Freeze an as-of dataset:** Keep or adjust **Train boundary**, **Validation boundary**, **As-of cutoff**, and **Horizon (days)**, then click **Build dataset version** to create a SHA-256 dataset snapshot with overlapping entities purged.
  4. **3. Run & review a baseline:** Click **Run CPU baseline**. When the Celery worker finishes, compare **Validation** and **Held-out test** scores (`MAE` or `Brier score`) across `constant baseline`, `ridge`, and `random forest`, then show **Download model card & artifacts** and **Register in Model Registry**.

---

### Q17. What is **Try delay prediction** (`/ml/delay`), and what is it demonstrating?

- **Direct Answer:** `/ml/delay` (**Project delay prediction**) is a hands-on Admin "what-if" sandbox loaded with the saved Ridge coefficients from the seeded synthetic fixture. Changing inputs such as open bugs, velocity, scope change, spend ratio, dependencies, or allocation percentage recalculates predicted delay days in the browser alongside the held-out comparison table (showing both `Validation` and `Held-out test` error against the simple training average).
- **Why It Is There:** Lets stakeholders feel how ML model inputs shift predictions interactively—while displaying a clear banner that it uses synthetic benchmark data and does not score live workspace projects.
- **How to Show It in the Browser (Step by Step):**
  1. From `/ml`, click **Try delay prediction** (or open `/ml/delay`).
  2. Show the **How the model performed** table comparing the Ridge fit against the simple training average.
  3. Adjust an input such as open bugs (for example from `5` to `15`) to watch the predicted delay update live in the browser.

---

### Q18. What is **Model registry** (`/ml/registry`), and why do registered candidates say `BLOCKED` (`models_disabled`)?

- **Direct Answer:** **Model registry** is the **safety gate, audit catalog, and post-delivery feedback hub** between training runs in `/ml` and any future live serving. Seeing **`BLOCKED`** is **intentional fail-closed protection, not a bug**:
  - Every candidate gets a SHA-256 **Evidence Digest** binding exact source history, dataset, card, artifacts, pipeline `code_hash`, and Python library versions (`pandas`, `scikit-learn`, `numpy`).
  - Live **Evaluate** re-checks integrity (`If-Match` revision lock + `head_revision` + `evidence_digest`). If source history is withdrawn (`source_unavailable`) or anything changed (`evidence_version_mismatch`), promotion is blocked.
  - Synthetic or research runs lack verified real-world outcomes, pre-registered **Qualification Policy** thresholds, and independent **Human Approval** (requester ≠ reviewer), and serving switches remain hard-disabled (`models_disabled`) in this release so unverified models can never silently automate production decisions.
  - At the bottom, **Record Ground-Truth Feedback** lets Admins submit real post-delivery outcomes (`actual_delay_days`, `actual_cost_overrun`, etc.) to track drift over time (`POST /api/v1/ml/feedback`, `GET /api/v1/ml/registry/{id}/drift`).
- **Why It Is There:** Prevents untested research scripts or demo models from quietly reaching production, while closing the feedback loop once real delivery outcomes arrive.
- **How to Show It in the Browser (Step by Step):**
  1. Open **Evidence & intelligence → Model registry** (`/ml/registry`) — or click **Register in Model Registry → Open Model Registry** from `/ml`.
  2. If empty, pick a **Trained Run** and **Entity** (`project`, `milestone`, `sprint`, `team`) at the top and click **Register candidate**.
  3. Click the registered row to open **Evaluation Details**, point out the truncated SHA-256 **Evidence Digest**, **Revision**, and **Eligibility Reasons** (`demo only`, `qualification thresholds missing`, `genuine outcome evidence missing`, `human approval missing`), then click **Evaluate** to demonstrate live re-validation.
  4. Scroll down to **Record Ground-Truth Feedback** and explain how post-delivery actuals calibrate future model versions.

---

## Part 8: Security, Multi-Tenancy & Architecture

### Q19. How do you guarantee Organization A can never see Organization B's projects, documents, or AI/ML records?

- **Direct Answer:** Tenant isolation is enforced by **four overlapping layers**, not just a `WHERE` clause in Python:
  1. Active organization comes from the signed server session (`ppm.organization_id`), never a client-trusted body parameter.
  2. Application role + record-level grants (`Admin`, `Project Manager`, `Viewer`, portfolio/project/resource/framework grants) are checked inside locked transactions.
  3. Database tables enforce composite foreign keys `(organization_id, id)` so a child row cannot reference a foreign-tenant parent UUID.
  4. Queries run under PostgreSQL role `ppm_app` with **Row-Level Security (RLS)** setting transaction-local `set_config('ppm.organization_id', ..., true)` before every query (tested across pooled connections).
- **Why It Is There:** Even if an endpoint bug forgot a filter or received another tenant's UUID, PostgreSQL RLS and composite FKs still block cross-tenant reads/writes.
- **How to Show It in the Browser (Step by Step):**
  1. Open **Workspace → Account & access** (`/account`) or look at the **Organization** dropdown in the shell/page header to show clean multi-org membership where roles can differ per organization (e.g., Admin in Org A, Viewer in Org B).
  2. Switch organizations if the user belongs to more than one and show the entire workspace telemetry reloading strictly for the active organization.
  3. *(Optional proof for technical reviewers)* Point to `/system` **Schema revision** and explain that migrations are tested with RLS under non-owner `ppm_app`.

---

### Q20. How are authentication, CSRF, and concurrent sessions secured?

- **Direct Answer:**
  - Passwords use `bcrypt` (`5.0.0`) with constant-time failure timing.
  - Login issues a short-lived signed JWT cookie backed by a **live revocable session record** in PostgreSQL (and refresh token replay revokes the whole session immediately).
  - State-changing requests (`POST`, `PUT`, `PATCH`, `DELETE`) enforce **exact `Origin` validation** plus **double-submit CSRF** (`ppm_csrf` cookie matched against `X-CSRF-Token` header) and session binding.
- **Why It Is There:** Pure stateless JWTs cannot be revoked instantly when a user signs out, switches organizations, or has a token stolen; live sessions + CSRF prevent session riding and replay.
- **How to Show It in the Browser (Step by Step):**
  1. Go to `/` → **Workspace access** card (shows **Active sessions** count) or open `/account` (**Account & access**).
  2. Open Chrome DevTools → **Network** on any Save action to show the `X-CSRF-Token` header alongside `If-Match` and `Idempotency-Key`.

---

### Q21. What is complete right now vs intentionally blocked/disabled, so reviewers know we aren't overclaiming?

- **Direct Answer:** Everything in the core PPM platform—multi-tenant RLS delivery, optimistic concurrency, audit logs, resource calendars, rubric assessments, ClamAV/OCR documents, formula-based dashboards, guided project presentations, local CPU baseline benchmarking, the Milestone forecast synthetic demo, and local AI Chat with source citations—is **implemented and working**. What stays intentionally **gated or uncertified** is clearly marked in the UI:
  - **Model Registry live serving (`models_disabled`):** `0021`/`0022` registry and ground-truth tables implement governance & auditing, while automated model promotion remains disabled until real verified outcome policies exist.
  - **Semantic Cloud AI Gate (`AT17`):** Cloud specialist accuracy remains **BLOCKED** pending independent human review of the held-out benchmark corpus.
  - **Live External SaaS Sync:** Jira/GitHub connectors are fixture-verified; production OAuth sync requires enterprise credentials.
- **Why It Is There:** Separating deterministic infrastructure from unverified ML/LLM claims builds immediate trust with senior engineers, security auditors, and PMO leaders.
- **How to Show It in the Browser (Step by Step):**
  1. Point to the transparent disclosure badges right in the UI: `Synthetic training data` on **Milestone forecast**, `SYNTHETIC DEMO ONLY` on `/ml`, `BLOCKED` eligibility reasons on `/ml/registry`, and **Provider status** / `$0` limit banners on `/ai`.
  2. Reference [Current Project Status](../03-current-project-status.md) for the full requirement/gate matrix.
