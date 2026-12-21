# AI-PPM Local Development & Setup Guide

**Document ID:** `DOC-11`  
**Classification:** Developer Operations Guide  
**Prerequisites:** Node.js 24+, Python 3.12, Docker Compose v2+  
**Operating Systems:** Linux, macOS, Windows (PowerShell)  

---

## 1. Prerequisites & Environment Setup

Verify local tooling before setting up the repository:

| Tool | Version Requirement | Verification Command |
| --- | --- | --- |
| **Node.js** | `>= 24.0.0 < 25.0.0` | `node -v` |
| **npm** | `>= 11.0.0 < 13.0.0` | `npm -v` |
| **Python** | `3.12.x` (64-bit) | `python --version` |
| **Docker Compose** | `v2.20.0+` | `docker compose version` |
| **Git** | `2.40.0+` | `git --version` |

> [!WARNING]
> **Windows Git Ownership Note:**  
> On Windows, if Git warns about `detected dubious ownership in repository`, use a command-scoped configuration:
> ```powershell
> git -c safe.directory=C:/Users/alokg/OneDrive/Documents/Codex/enterprise-ppm status
> ```
> Do not add a global wildcard trust exception (`safe.directory *`).

---

## 2. Step-by-Step Installation

### Step 1: Clone & Configure Working Directory
Ensure you are in the project root:
```bash
cd enterprise-ppm
```

### Step 2: Install Node.js Dependencies
Install root and workspace dependencies using npm:
```bash
npm ci
```

### Step 3: Configure Python Virtual Environment
Activate the pre-configured virtual environment or create one:
```bash
# Windows
.venv\Scripts\activate

# Linux / macOS
source .venv/bin/activate

# Install locked dependencies
pip install -r <(python -c "import tomllib; f=open('pyproject.toml','rb'); d=tomllib.load(f); print('\n'.join(d['project']['dependencies']))")
```

### Step 4: Environment Configuration (`.env`)
Copy the example environment template:
```bash
cp .env.example .env
```
Generate secure random secrets:
```bash
python scripts/bootstrap.py
```
This generates random passwords for `PPM_POSTGRES_PASSWORD`, `PPM_OWNER_PASSWORD`, `PPM_APP_PASSWORD`, `PPM_JWT_SECRET`, and initializes local directories.

---

## 3. Database Initialization & Migrations

### Start PostgreSQL & Redis
Start the persistence containers in the background:
```bash
docker compose up -d postgres redis
```

### Run Alembic Migrations
Run forward migrations under the owner role:
```bash
# Via Alembic inside .venv
alembic upgrade head

# Or via Docker compose migrate service
docker compose run --rm migrate
```

Verify the schema version:
```bash
# Check current version in database
docker compose exec postgres psql -U ppm_owner -d ppm_local -c "SELECT version_num FROM alembic_version;"
```
Expected result: `0020_guided_cloud_timeout` (or `0021_model_registry` in disposable test DB).

---

## 4. Running the Development Stack

### Start Backend API (FastAPI)
In a dedicated terminal:
```powershell
.venv\Scripts\uvicorn ppm_api.main:app --host 127.0.0.1 --port 8000 --reload
```
Health endpoint: `http://127.0.0.1:8000/api/v1/health/live`  
Readiness endpoint: `http://127.0.0.1:8000/api/v1/health/ready`

### Start Background Worker & Beat (Celery)
In a second terminal:
```powershell
.venv\Scripts\celery -A ppm_worker.app:celery_app worker --loglevel=info --pool=solo
```
In a third terminal (for scheduled dispatching):
```powershell
.venv\Scripts\celery -A ppm_worker.app:celery_app beat --loglevel=info
```

### Start Frontend Application (Next.js)
In a fourth terminal:
```bash
npm run dev
```
Access the web application at: `http://localhost:3000`

---

## 5. Standard Verification Commands

Run these standard quality checks before committing or after editing:

| Task | Command | Scope |
| --- | --- | --- |
| **All Static Checks** | `npm run check:static` | Python lint, format, types, contracts check, ESLint, TypeScript, Prettier. |
| **Full Offline Checks** | `npm run check` | Static checks + offline backend unit test suite. |
| **Regenerate Contracts** | `npm run contracts:generate` | After modifying FastAPI Pydantic request/response schemas. |
| **Documentation Link Check**| `.venv/Scripts/python.exe scripts/check_documentation.py` | Verifies 470+ Markdown files and 6,600+ internal links. |
| **Source Preservation Check**| `.venv/Scripts/python.exe scripts/check_sources.py` | Verifies 7 preserved source prompts against SHA-256 manifest. |
| **E2E Smoke Tests** | `npm run test:e2e:smoke` | Identity, shell, delivery, assessment, command, AI browser tests. |

---

## 6. Troubleshooting Common Issues

1. **Port Conflicts (`15432` or `16379` in use):**
   - Override the mapped ports in `.env`:
     ```env
     PPM_POSTGRES_PORT=15433
     PPM_REDIS_PORT=16380
     ```
2. **ClamAV Scanner Timeout:**
   - On first startup, ClamAV downloads virus signature databases, which may take 2–3 minutes.
   - Wait until `docker compose ps` shows `clamav` as healthy.
3. **OpenAPI / Contract Drift Error:**
   - If `npm run contracts:check` fails, run:
     ```bash
     npm run contracts:generate
     ```
   - Commit both `packages/contracts/openapi.json` and `packages/contracts/src/schema.d.ts`.
4. **OCR Test Skipped on Windows:**
   - Scanned PDF OCR tests require native Linux Poppler and Tesseract libraries. These run automatically inside the Docker test runner (`npm run check` in Linux container).
