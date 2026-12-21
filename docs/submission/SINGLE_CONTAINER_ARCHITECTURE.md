# Single-Container Architecture & Operations

This document describes the packaged single-container release of **AI Project Portfolio Manager** (`infra/submission.Dockerfile` and `infra/submission-entrypoint.sh`). The multi-service developer layout (`compose.yaml`) remains available for local engineering and CI verification.

## Process & Storage Architecture

```mermaid
flowchart TD
    Client["Reviewer Browser\nhttp://127.0.0.1:3109"] -->|"HTTP (only published port)"| Web["Next.js Production Server\n0.0.0.0:3000 (uid 10001 ppm)"]
    Web -->|"Internal proxy\nAPI_ORIGIN=http://127.0.0.1:8000"| API["FastAPI / Uvicorn\n127.0.0.1:8000"]
    API --> PG["PostgreSQL 18\n127.0.0.1:5432 (SCRAM / peer)"]
    API --> Redis["Redis 8\n127.0.0.1:6379 (protected, AOF)"]
    API --> Obj["/var/ppm/objects\n(SHA-256 verified files)"]
    API -.->|"Optional\nPPM_SUBMISSION_CLAMAV=1"| Clam["ClamAV daemon\n127.0.0.1:3310"]
    Worker["Celery Worker\nconcurrency=2"] --> PG
    Worker --> Redis
    Worker --> Obj
    Beat["Celery Beat\n/var/ppm/worker/celerybeat"] --> Redis
    Tini["tini PID 1\nsubmission-entrypoint"] --> PG
    Tini --> Redis
    Tini --> API
    Tini --> Worker
    Tini --> Beat
    Tini --> Web
```

## Runtime Guarantees

- **Single exposed port:** Only port `3000` (mapped to `127.0.0.1:3109` in the release command) is published. PostgreSQL, Redis, FastAPI, Celery, and optional ClamAV bind strictly to container loopback (`127.0.0.1`).
- **Persistent volume (`/var/ppm`):**
  - `/var/ppm/postgres/18/docker` — PostgreSQL 18 data directory (`PGDATA`).
  - `/var/ppm/redis` — Redis AOF persistence.
  - `/var/ppm/objects` — uploaded evidence and `__submission__/` seed metadata/credentials.
  - `/var/ppm/private` — generated database and JWT signing secrets (`0700`, created once and reused across restarts/recreations).
  - `/var/ppm/worker` — Celery Beat schedule file.
  - `/var/ppm/clamav` — ClamAV signature store when `PPM_SUBMISSION_CLAMAV=1`.
  - `/var/ppm/.instance.lock` — exclusive `flock` preventing two containers from opening the same volume concurrently.
- **Database roles & authentication:** Local superuser uses `peer` auth; application (`ppm_app`) and migration (`ppm_owner`) roles authenticate over loopback using `scram-sha-256`. The migration owner URL is scoped strictly to the migration and seed subprocesses and is not exported to the API, worker, or web processes.
- **Default AI provider policy:** Live model serving is **disabled by default** (`PPM_AI_PROVIDER=disabled`), keeping the release strictly at zero inference spend unless an operator explicitly opts in under repository policy.
- **Graceful shutdown & failure detection:** `tini` forwards `SIGTERM` to `submission-entrypoint`, which stops web/worker/API children before Redis and PostgreSQL (`SIGINT`). If any child process exits unexpectedly, `wait -n` terminates all remaining processes and exits non-zero so the failure is immediately detectable.
- **Default schema target:** `PPM_RELEASE_SCHEMA_TARGET` defaults to `0020_guided_cloud_timeout`. Optional research migrations `0021_model_registry` and `0022_inference_feedback` remain opt-in and pass full upgrade/downgrade lifecycle tests.

## Build, Start & Lifecycle Commands

Build the image from a clean checkout:

```powershell
docker build -f infra/submission.Dockerfile -t enterprise-ppm-submission:latest .
```

Start one container with a named persistent volume and the isolated four-account demo seed:

```powershell
docker volume create enterprise-ppm-data
docker run -d --name enterprise-ppm `
  -p 127.0.0.1:3109:3000 `
  -e PPM_SUBMISSION_DEMO=1 `
  -e PPM_WEB_ORIGIN=http://127.0.0.1:3109 `
  -v enterprise-ppm-data:/var/ppm `
  enterprise-ppm-submission:latest
```

### Readiness, Logs & Restart

```powershell
curl.exe -fsS http://127.0.0.1:3109/api/v1/health/ready
docker logs --tail 50 enterprise-ppm
docker restart enterprise-ppm
```

### Backup & Restore (Offline Volume Archive)

Stop the container before taking an archive so PostgreSQL, Redis AOF, objects, and private secrets stay consistent. Because the archive contains database credentials, JWT signing keys, demo sign-ins, and uploaded evidence, write it into a restricted owner-only directory (`0700`) and enforce `0600` permissions on the resulting file:

```powershell
docker stop enterprise-ppm
mkdir -p "$HOME/.ppm-backups"
# On Linux/macOS also run: chmod 700 "$HOME/.ppm-backups"
docker run --rm -v enterprise-ppm-data:/from:ro -v "$HOME/.ppm-backups:/backup" alpine:3.20 `
  sh -c "umask 077 && tar -czf /backup/enterprise-ppm-backup.tar.gz -C /from ."
docker start enterprise-ppm
```

On Windows, verify the backup folder's ACL restricts access to your user account only. Delete backup archives securely when no longer needed.

### Rollback & Shared Model Policy Compatibility

If you opt in to an NVIDIA chat entry in the shared model policy file and later roll back to an older API/worker binary that predates NVIDIA support, remove the NVIDIA profile entry from the policy file before starting the older binary (the older parser rejects the entire policy file if an unknown provider name is present).

Restore into a fresh volume:

```powershell
docker volume create enterprise-ppm-restored
docker run --rm -v enterprise-ppm-restored:/to -v "$HOME/.ppm-backups:/backup:ro" alpine:3.20 `
  tar -xzf /backup/enterprise-ppm-backup.tar.gz -C /to
```

## Troubleshooting

| Symptom                                         | Cause                                                | Action                                                                                                |
| ----------------------------------------------- | ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `already open in another application container` | Two containers share the same volume                 | Stop the other container before starting a replacement                                                |
| `Existing database secrets are incomplete`      | Volume has `PG_VERSION` without `/var/ppm/private/*` | Restore `/var/ppm/private` alongside Postgres from the matching backup                                |
| Startup fails during `alembic upgrade`          | Unsupported or invalid `PPM_RELEASE_SCHEMA_TARGET`   | Unset `PPM_RELEASE_SCHEMA_TARGET` (defaults to `0020_guided_cloud_timeout`) and inspect `docker logs` |
| AI Chat says disabled                           | Expected default offline demo posture                | Use **Offline records lookup** or **Project briefing**; optional providers stay off by default        |
