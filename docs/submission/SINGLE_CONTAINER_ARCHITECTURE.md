# Single-Container Architecture & Operations

This document describes the packaged single-container release of **AI Project Portfolio Manager** (`infra/submission.Dockerfile` and `infra/submission-entrypoint.sh`). The multi-service developer layout (`compose.yaml`) remains available for local engineering and CI verification.

## Process & Storage Architecture

```mermaid
flowchart TD
    Client["Reviewer Browser\nhttp://127.0.0.1:3109"] -->|"HTTP (only published port)"| Web["Next.js Production Server\n0.0.0.0:3000 (uid 10002 ppmweb)"]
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
- **Process isolation inside one container:** The Next.js web server runs as the dedicated unprivileged OS user `ppmweb` (`uid 10002`) under a scrubbed `env -i` environment containing only `PATH`, `HOME`, `NODE_ENV`, `NEXT_TELEMETRY_DISABLED`, `API_ORIGIN`, and `PPM_WEB_ORIGIN`. It does **not** inherit `PPM_DATABASE_URL`, `PPM_JWT_SECRET`, `PPM_REDIS_URL`, or `PPM_STORAGE_ROOT`, and cannot read or write `/var/ppm/objects`, `/var/ppm/redis`, `/var/ppm/worker` (`0700 ppm:ppm`), or `/var/ppm/private` (`0700 root:root`).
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

### Backup and restore

Stop the container before archiving the volume. The archive contains the database, uploaded evidence and private credentials. Restrict the backup directory to your account. Each backup creates a separate directory and publishes the archive after tar can read it.

```powershell
docker stop enterprise-ppm
$backupPath = New-Item -ItemType Directory -Force -Path (Join-Path $HOME '.ppm-backups')
docker run --rm --network none --tmpfs /var/lib/postgresql --mount type=volume,src=enterprise-ppm-data,dst=/var/ppm,readonly --mount "type=bind,src=$($backupPath.FullName),dst=/backup" --entrypoint sh enterprise-ppm-submission:latest -ec '
umask 077
target=$(mktemp -d "/backup/enterprise-ppm-$(date -u +%Y%m%dT%H%M%SZ)-XXXXXX")
tar -czf "$target/volume.tar.gz.partial" -C /var/ppm .
tar -tzf "$target/volume.tar.gz.partial" >/dev/null
mv "$target/volume.tar.gz.partial" "$target/volume.tar.gz"
printf "Completed %s/volume.tar.gz\n" "$target"
'
docker start enterprise-ppm
```

Use a completed archive and a new volume. Replace the example folder with the directory printed by the successful backup.

```powershell
$archiveDirectory = (Get-Item -LiteralPath 'C:\path\to\completed-backup-folder').FullName
docker volume create enterprise-ppm-restored
docker run --rm --network none --tmpfs /var/lib/postgresql --mount type=volume,src=enterprise-ppm-restored,dst=/var/ppm --mount "type=bind,src=$archiveDirectory,dst=/backup,readonly" --entrypoint tar enterprise-ppm-submission:latest --numeric-owner -xzpf /backup/volume.tar.gz -C /var/ppm
```

Start the release with the restored volume on a separate loopback port and verify sign-in and linked records before promoting it. On Windows, confirm the backup folder's ACL restricts access to your account.

### Rollback and cloud policy compatibility

A binary rollback after a registry upgrade requires a database snapshot compatible with the previous binary. Before enabling migration 0021 or 0022, verify the offline archive, record the current image and plan how to retain writes made after that snapshot. Restoring the archive returns to its recorded point in time. The optional downgrade drops the corresponding registry or feedback tables. Changing the startup upgrade target leaves the applied database revision in place.

Before rolling the API or worker back across the NVIDIA provider change, drain outstanding Runtime V2 runs or retain a compatible worker and the exact policy snapshot they were admitted under. The older parser rejects a shared policy containing an NVIDIA profile. Removing that profile restores policy parsing and changes the frozen policy hash used to resume runs. A retained run requires compatible code, its matching policy and current authorization.

Policy-backed chat requires chat:workspace for workspace prompts or chat:project for project prompts. Each fact sent for synthesis also requires chat:project and its record category (for example chat:work_items or chat:document_citation) on the source project. The application can display authorized citations locally when record egress is unavailable. Completion rechecks current scope and credentials on each provider call. Independent Gemini settings retain the general fallback when the shared policy cannot load. Note that NVIDIA Chat (`PPM_CHAT_NVIDIA_*`) and Runtime V2 (`PPM_AI_RUNTIME_V2_*`) are independent opt-ins that share the same credentials and egress rules: disabling Chat or changing its model pin does not disable separately enabled Runtime V2 NVIDIA routes, while missing credentials or empty egress block both.

## Troubleshooting

| Symptom                                         | Cause                                                | Action                                                                                                |
| ----------------------------------------------- | ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `already open in another application container` | Two containers share the same volume                 | Stop the other container before starting a replacement                                                |
| `Existing database secrets are incomplete`      | Volume has `PG_VERSION` without `/var/ppm/private/*` | Restore `/var/ppm/private` alongside Postgres from the matching backup                                |
| Startup fails during `alembic upgrade`          | Unsupported or invalid `PPM_RELEASE_SCHEMA_TARGET`   | Unset `PPM_RELEASE_SCHEMA_TARGET` (defaults to `0020_guided_cloud_timeout`) and inspect `docker logs` |
| AI Chat says disabled                           | Expected default offline demo posture                | Use **Offline records lookup** or **Project briefing**; optional providers stay off by default        |
