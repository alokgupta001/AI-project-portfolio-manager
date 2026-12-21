# AI-PPM Deployment & Infrastructure Guide

**Document ID:** `DOC-13`  
**Classification:** Infrastructure & Operations Reference  
**Container Engine:** Docker Compose v2+  
**Target Environments:** Local Development, Isolated Test, Demo, Staging  

---

## 1. Container Infrastructure Overview

The AI-PPM Platform is deployed as a coordinated set of Docker containers using explicit service dependencies, health checks, and volume mounts:

```mermaid
graph TD
    subgraph DockerHost ["Docker Compose Network (ppm-network)"]
        PostgresContainer["postgres:18\n(Port 15432:5432)\nVolume: postgres_data"]
        RedisContainer["redis:8\n(Port 16379:6379)\nVolume: redis_data"]
        ClamAVContainer["clamav:1.4\n(Port 3310)\nDaemon Socket"]
        
        MigrateContainer["migrate (Alembic)\n(Runs on startup, exits 0)"]
        APIContainer["api (FastAPI / Uvicorn)\n(Port 8000:8000)\nVolume: objects"]
        WorkerContainer["worker (Celery Worker)\n(Queue: foundation, pipeline)"]
        BeatContainer["beat (Celery Beat Scheduler)\n(10s Reconcile Loop)"]
        WebContainer["web (Next.js App)\n(Port 3000:3000)"]
    end

    PostgresContainer -->|Healthy| MigrateContainer
    MigrateContainer -->|Exits 0| APIContainer
    PostgresContainer -->|Healthy| APIContainer
    RedisContainer -->|Healthy| APIContainer
    PostgresContainer -->|Healthy| WorkerContainer
    RedisContainer -->|Healthy| WorkerContainer
    RedisContainer -->|Healthy| BeatContainer
    APIContainer --> WebContainer
    ClamAVContainer -.->|compose.documents.yaml| APIContainer
```

---

## 2. Docker Service Specifications

All base images are pinned with immutable SHA-256 digests in `compose.yaml`:

| Service | Base Image & Tag | Image Digest (SHA-256) | Ports | Purpose |
| --- | --- | --- | --- | --- |
| `postgres` | `postgres:18` | `5a5a84b19854a9ff...` | `15432:5432` | Relational database with RLS and separate owner/app roles. |
| `redis` | `redis:8` | `6f81e8915c60b065...` | `16379:6379` | Celery broker, result backend, and atomic rate limiter. |
| `migrate` | Built from `infra/api.Dockerfile` | Local build | — | One-shot container running `alembic upgrade head`. |
| `api` | Built from `infra/api.Dockerfile` | Local build | `8000:8000` | FastAPI application handling HTTP REST & SSE. |
| `worker` | Built from `infra/api.Dockerfile` | Local build | — | Celery worker executing durable jobs, OCR, and mail. |
| `beat` | Built from `infra/api.Dockerfile` | Local build | — | Celery beat scheduler for durable job dispatching. |
| `web` | Built from `infra/web.Dockerfile` | Local build | `3000:3000` | Next.js frontend web server. |
| `clamav` | `clamav/clamav:1.4` | Docker Hub official | `3310:3310` | Antivirus daemon for uploaded document inspection. |

---

## 3. Docker Compose Profiles & Overlays

The deployment is modularized through overlay Compose files:

```bash
# 1. Base Development Stack (Core PPM)
docker compose up -d

# 2. Documents & OCR Enabled Stack (adds ClamAV daemon)
docker compose -f compose.yaml -f compose.documents.yaml up -d

# 3. Guided AI Review Stack (enables model gateways)
docker compose -f compose.yaml -f compose.guided.yaml up -d

# 4. Isolated Browser Test Runner (isolated test database on 8001 / 3001)
npm run test:e2e
```

---

## 4. Volume & Persistence Strategy

- `postgres_data` (Named Volume): Persists PostgreSQL table data and WAL logs. Preserved across container rebuilds.
- `redis_data` (Named Volume): Persists Redis append-only log (`--appendonly yes`).
- `objects` (Named Volume / `/var/ppm/objects`): Stores raw uploaded documents, quarantined files, and extracted OCR text chunks.
- **Data Protection Invariant:** `docker compose down` removes containers and networks but **preserves named volumes**. Destructive volume removal (`docker compose down -v`) must never be run on normal or demo environments.

---

## 5. Production Hardening Checklist (Pre-Release Gates)

Before deploying AI-PPM to a public production environment:
1. **Disable Development Auth Bypass:** Set `PPM_APP_ENV="production"` (currently restricted to `local`, `test`, `demo`).
2. **Configure Strict Cookie Domain:** Set `PPM_COOKIE_SECURE="true"` and configure production HTTPS origin in `PPM_WEB_ORIGIN`.
3. **External Redis Pub/Sub for SSE:** Replace periodic 1-second database polling with Redis Pub/Sub channels to scale concurrent user sessions.
4. **Independent Managed PostgreSQL:** Migrate database to AWS Aurora PostgreSQL or Google Cloud SQL with automated backups and read replicas.
5. **Close AI Gate AT17:** Obtain independent human evaluation of the benchmark quality corpus before enabling live cloud models in production.
