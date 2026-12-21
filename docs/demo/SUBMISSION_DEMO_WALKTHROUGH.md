# Submission Demonstration & 15-Minute Walkthrough Guide

The submission image provisions a deterministic, persistent, fictional demonstration tenant when started with `-e PPM_SUBMISSION_DEMO=1`. Existing records and subsequent user edits are preserved across repeated startups, restarts, rebuilds, and restores.

## Provisioned Accounts & Scope

Generated passwords are written **only** inside the container's private volume at `/var/ppm/objects/__submission__/credentials.json` (never committed to Git or logged). Retrieve them locally with:

```powershell
docker exec enterprise-ppm cat /var/ppm/objects/__submission__/credentials.json
```

| Display Name | Alias                | Role            | Visible Projects                       | Walkthrough Focus                                                                  |
| ------------ | -------------------- | --------------- | -------------------------------------- | ---------------------------------------------------------------------------------- |
| **Ashu**     | `ashu@example.com`   | Admin           | **12** (all 4 portfolios)              | Planning, milestones, work assignments, access & organization setup                |
| **Hement**   | `hement@example.com` | Project Manager | **12** (edit grants on owned projects) | Assigned work updates, blockers, delivery board                                    |
| **Alok**     | `alok@example.com`   | Project Manager | **12** (edit grants on owned projects) | Management reporting, saved views, activity history                                |
| **Blaze**    | `blaze@example.com`  | Viewer          | **9** (restricted portfolio excluded)  | Portfolio health overview, read-only boundaries (`404`/`403` on restricted writes) |

## Seeded Data Totals (`323` Entities)

Anchored to the saved initialization schedule (`2026-11-01`, `Asia/Kolkata`, currency `INR`):

- **Portfolios (`4`):** `Digital Transformation`, `Enterprise Technology Modernization`, `Business Operations and Analytics`, plus `Customer Experience Portfolio` (from the base walkthrough seed)
- **Programs (`7`)** and **Projects (`12`):** includes `Enterprise ERP Implementation` (`Amber`), `Customer Relationship Management` (`Green`), `Employee Services Portal` (`completed`/`Green`), `Digital Document Management` (`draft`/`Unknown`), `Cloud Infrastructure Migration` (`Red` — **overdue critical `Readiness gate` milestone** linked directly to computed health/risk metrics), `Infrastructure Cost Optimization`, `Mobile Application Modernization` (`on_hold`/`Amber`), `Enterprise Website Modernization`, `Finance Process Automation`, `Data Warehouse Modernization`, `Enterprise Access Review`, and `Customer Onboarding Portal`
- **Delivery & governance records:** `91` work items, `24` milestones, `18` dependencies, `23` risks, `23` blockers, `12` budget lines, `10` expenditures, `34` status updates, `18` personal saved views, `22` grants, `1` calendar/resource/allocation/time-off/effort baseline, `1` maturity framework/version/assessment
- **AI provider posture:** `PPM_AI_PROVIDER=disabled` by default (zero simulated inference; offline deterministic lookups and rule-based health explanations remain fully functional)

## Repeatable Initialization Guarantee

- Startup runs `scripts/seed_walkthrough.py --submission`, which validates the database identity via `/var/ppm/objects/__submission__/submission-ready.json`.
- On a second start or container recreation, the initializer prints `Submission demo already initialized. Existing records preserved.` and leaves every ID and subsequent edit intact.

## 15-Minute Walkthrough Script

| Minutes   | Account            | Route & Action                                                                                                                                        | Expected Result                                                                                                                                            | Key Point to Explain                                                                                                   |
| --------- | ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| **0–2**   | —                  | Open `http://localhost:3109/login`                                                                                                                    | Branded sign-in page, single exposed port                                                                                                                  | Enterprise PPM unites delivery, capacity, governance, evidence, and controlled AI in one container                     |
| **2–4**   | **Blaze** (Viewer) | Sign in → **Workspace overview** (`/`) → filter **At risk** → inspect `Cloud Infrastructure Migration`                                                | Sees **9** authorized projects (restricted `Business Operations and Analytics` portfolio hidden); overdue `Readiness gate` flagged in computed health      | Health derives strictly from underlying persisted records; Viewer cannot read or edit restricted records (`404`/`403`) |
| **4–6**   | **Ashu** (Admin)   | Sign out → sign in as Ashu → **Projects** (`/projects`) → switch Grid/Table → open `Cloud Infrastructure Migration` → **Milestones** & **Work items** | Sees all **12** projects; overdue critical `Readiness gate` and blocked task visible; assign or update a work item                                         | Planned, forecast, and actual dates stay distinct; edits require optimistic `revision` checks                          |
| **6–8**   | **Hement** (PM)    | Sign out → sign in as Hement → **Projects** → open an assigned project → **Work board** (`Board`/`List`) → update status & note open blocker          | Edit persists across browser refresh; blocker linked to work item                                                                                          | Cross-account collaboration honors explicit project edit grants                                                        |
| **8–10**  | **Alok** (PM)      | Sign out → sign in as Alok → open `Cloud Infrastructure Migration` → **Risks** & **Command center** (`/command-center`)                               | `Review capacity` and `Data handover` risks visible; **Personal saved view** filters portfolio and period cleanly                                          | Saved personal views never grant access; metrics trace back to exact source IDs                                        |
| **10–12** | **Alok** (PM)      | Open **ML Forecasts** (`/projects/<id>/forecasts`) → open **AI Chat** (`/ai?project=<id>`)                                                            | Forecast displays synthetic-training caveat & unmeasured-accuracy notice; AI Chat reports provider disabled honestly and offers **Offline records lookup** | No fabricated metrics or hidden cloud calls; deterministic evidence answers work offline                               |
| **12–14** | **Ashu** (Admin)   | Open **Project history** → **Present project** (`/present/<id>?step=1..9`) → enable **Review only** toggle                                            | Dark presentation stage shows **Review only · On**; steps 1–9 walk live data while hiding/suppressing writes, uploads, downloads, and AI posts             | Safe executive walkthroughs without mutating records or forging a Viewer role                                          |
| **14–15** | **Ashu** (Admin)   | Open `/api/v1/health/ready`, briefly explain single-container volume `/var/ppm` and backup/restore                                                    | Returns `{"status":"ready", ...}` with `database`, `redis`, and `storage` ready                                                                            | Restart, rebuild, recreation, and backup restore preserve every record and edit                                        |
