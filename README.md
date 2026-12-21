# AI Project Portfolio Manager

AI-PPM brings portfolio/project records, resource capacity, maturity assessments,
document evidence and controlled AI review into one application.

**Project completed on 15 December 2026.**

Start with the [project map](docs/01-architecture/PROJECT_MAP.md). It explains the
folders, each backend feature and the path a request or background job follows.

```text
apps/web/                 Next.js pages, components and API proxy
services/api/ppm_api/     API startup and shared infrastructure
  modules/               Features: HTTP adapters, operations, schemas and tables
  shared/                Common record contracts and explicit table registration
services/worker/         Celery task entrypoints and scheduling
packages/contracts/      Generated API schema/types and typed client
infra/                   Container definitions and database initialization
config/                  Checked-in configuration examples
tests/                   Backend, browser and tooling regressions
scripts/                 Development, verification and operator tools
docs/                    Architecture, setup, contracts, guides and evidence
artifacts/               Generated reports, fixtures and private local outputs
```

## Quick Start — Single-Container Release (Recommended for Reviewers)

Build and launch the complete application (Next.js web UI, FastAPI, PostgreSQL 18, Redis 8, Celery worker/beat, and persistent storage) in **one container** exposing only `http://127.0.0.1:3109`:

```powershell
docker build -f infra/submission.Dockerfile -t enterprise-ppm-submission:latest .
docker volume create enterprise-ppm-data
docker run -d --name enterprise-ppm -p 127.0.0.1:3109:3000 -e PPM_SUBMISSION_DEMO=1 -e PPM_WEB_ORIGIN=http://127.0.0.1:3109 -v enterprise-ppm-data:/var/ppm enterprise-ppm-submission:latest
```

Retrieve the generated demo credentials for **Ashu** (Admin), **Hement** (PM), **Alok** (PM), and **Blaze** (Viewer) from `/var/ppm/objects/__submission__/credentials.json` inside the container volume.

- **Submission guide:** [Final submission guide](docs/submission/FINAL_SUBMISSION_GUIDE.md)
- **Architecture, backup & restore:** [Single-container architecture](docs/submission/SINGLE_CONTAINER_ARCHITECTURE.md)
- **15-minute walkthrough:** [Submission demo walkthrough](docs/demo/SUBMISSION_DEMO_WALKTHROUGH.md)
- **Verification & test report:** [Final release test report](docs/testing/FINAL_RELEASE_TEST_REPORT.md)

## Project forecasting, health diagnosis and AI Chat

Open the **Workspace overview** (`/`) to see inline **Cause & solution** health explanations and open the **Diagnose** drawer (3-pillar schedule/financial/capacity breakdown, live ML milestone forecast, and AI model diagnosis). Open any project in the [main local app](http://localhost:3000/projects) to find **ML Forecasts**, **AI Chat**, and **Present project**. The [main Docker setup](docs/07-setup-and-deployment/LOCAL-DEVELOPMENT.md#project-forecasts-presentation-and-ai-chat) covers both the private local Ollama profile and optional `$0` hybrid cloud models. See the [Interactive platform user guide & glossary](docs/06-user-guides/platform-user-guide.html) for every tab, workflow, and sample input.

## Run the Northstar capstone

Install Docker Desktop with Compose v2 and Python 3.12. From this checkout,
start the isolated demo. Docker needs access to pull the locked images and
scanner signatures on the first run.

```powershell
python scripts/capstone.py up
```

Open [the Northstar demo sign-in](http://localhost:3107/login) using **Asha Admin**
under `people.asha` in `artifacts/local/capstone/credentials.json`. In the
workspace choose **Projects → Customer Onboarding Portal → Present project**.
The nine live steps take about six minutes. The demo is fictional and uses its
own database, uploaded evidence and generated credentials. The setup also
adds missing fictional records to an older copy of the demo on its next run.

Open **ML Forecasts** on any project to apply the milestone model to its
current records. Reproduce the fit and evaluation with `python scripts/capstone.py
model`. **AI Chat** in the sidebar answers general questions and can look up
authorized records. Prepare the local model and run `chat-up` using the
[capstone runbook](docs/capstone.md#local-ai-chat-profile). **Offline records
lookup** also works without a model or provider key.
The application environment variables are documented in
[.env.example](.env.example). The capstone script generates its own private
environment file, selects port 3107, and disables hosted providers.

For verification, use Node 24, npm 11 or 12, and uv 0.11.15. Create the
locked Python environment, or set `PPM_PYTHON` to an existing Python 3.12
environment synced to `uv.lock`.

```powershell
uv sync --frozen
npm ci
npx playwright install chromium
python scripts/capstone.py experiment
python scripts/capstone.py verify
npm run check
```

The experiment command prepares the optional saved historical delay example
used by existing browser checks. The guided presentation uses the milestone
model bundled with the app. The documented Docker startup runs the production
web build. On Windows, a local Webpack build is also available if the default
CSS worker fails to start.

```powershell
npm run build --workspace @ppm/web -- --webpack
```

See the [capstone runbook](docs/capstone.md) and
[milestone model card](docs/capstone-delay.md). To pause the demo, run
`python scripts/capstone.py stop`.

## Understand the code

- [Backend feature map](services/api/ppm_api/modules/README.md): what each feature owns.
- [Current architecture](docs/01-architecture/SYSTEM_ARCHITECTURE.md): processes, data and authority.
- [Documentation index](docs/README.md): setup, user guides and technical references.
- [API entrypoint](services/api/ppm_api/main.py) and [worker guide](services/worker/README.md).

The backend is a modular monolith: feature packages share one API deployment and
database; the worker runs background jobs. Feature folders make ownership clear
within this existing architecture. All feature HTTP handlers are thin adapters;
operations and table definitions have explicit owners.

## Run and verify

Use the [local setup guide](docs/07-setup-and-deployment/LOCAL-DEVELOPMENT.md) for
the configured runtime. Existing installations retain their private configuration,
databases and objects. Run `npm run check` for the existing offline quality gate;
the setup guide explains isolated database/browser checks.

[Structure verification](docs/04-testing/BACKEND_STRUCTURE_STEP_32.md) records actual
checks and limitations. The [latest handoff](docs/handoffs/LATEST.md) records current
authorization and operational state. Schema remains **0020**; live-model quality,
production deployment and successor-sprint work retain their existing gates.

Earlier dated README checkpoints are preserved in the
[history](docs/10-reference/history/PROJECT_README_BEFORE_STRUCTURE_CLEANUP.md).
