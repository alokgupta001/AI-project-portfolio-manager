# AI-PPM System Architecture

**Document ID:** `DOC-04`  
**Classification:** Core System Architecture  
**Status:** Verified Against Repository Implementation  
**Last Updated:** 2026-11-11  

---

## 1. Architectural Overview & Design Philosophy

The **AI-PPM Platform** is engineered following five core architectural tenets:

1. **Deterministic Authority:** Business arithmetic, maturity scoring, status calculations, and access control are owned exclusively by verified Python service logic. Generative AI models never execute direct actions, create ungrounded facts, or overwrite database records.
2. **Strict Multi-Tenancy & Defense in Depth:** Every tenant record is tagged with an immutable `organization_id`. Tenant isolation is enforced at the database layer via PostgreSQL Row-Level Security (RLS) in addition to application-level checks.
3. **Thin Transport Adapters:** All 129 HTTP route handlers in FastAPI act strictly as thin adapters that validate transport inputs, unpack session credentials, and delegate immediately to domain operations.
4. **Idempotency & Optimistic Concurrency:** All entity mutations require integer `revision` checks or UUID idempotency keys, preventing race conditions and stale writes.
5. **Zero-Spend & Policy-Controlled AI:** LLM interactions pass through a governed gateway enforcing spend caps ($0 default), bounded timeouts (22s / 60s), max output token limits (512), and strict JSON schema validation.

---

## 2. Multi-Tier Component Topology

```mermaid
graph TB
    subgraph ClientTier ["Client Tier (Browser)"]
        UI["Next.js Web Application\n(Port 3000)"]
        SSEListener["SSE Event Listener\n(/workspace/stream)"]
    end

    subgraph GatewayTier ["Ingress & Gateway Tier"]
        CORS["Origin & Host Validation\n(web_origin: localhost:3000)"]
        CSRF["Double-Submit CSRF Guard\n(ppm_csrf cookie vs x-csrf-token)"]
        BodyLimit["Request Body Limit Guard\n(IntegrationBodyLimit)"]
        RateLimiter["Redis Atomic Rate Limiter\n(10 req / 10 min)"]
    end

    subgraph ServiceTier ["FastAPI Application Services (Port 8000)"]
        FastAPIEntry["FastAPI Application Factory\n(main.create_app)"]
        Principal["Principal / Auth Context\n(JWT decode + RLS set_config)"]
        
        subgraph DomainModules ["12 Domain Feature Packages"]
            Identity["Identity & Accounts"]
            Delivery["Delivery & Portfolio"]
            Capacity["Capacity & Workforce"]
            Assessments["Assessment Engine"]
            Command["Command Center"]
            Integrations["Integrations & Jobs"]
            Documents["Documents & OCR"]
            AI["AI Gateway & Runtime"]
            Agents["9 Specialist Agents"]
            Selection["Selection Research"]
            ML["ML Lineage & Registry"]
            Workspace["Workspace & Feed"]
        end
        
        SharedBase["Shared Table Registry & Record Base\n(ppm_api.shared)"]
    end

    subgraph WorkerTier ["Asynchronous Worker Tier"]
        CeleryWorker["Celery Worker\n(ppm_worker.app:celery_app)"]
        CeleryBeat["Celery Beat Scheduler\n(10s Reconcile Loop)"]
        DurableJobs["Durable Jobs Processor\n(jobs.run_job)"]
        DocWorker["Document Extraction & OCR Worker"]
        OutboxWorker["Outbox Mail Delivery Worker"]
    end

    subgraph PersistenceTier ["Persistence & Storage Tier"]
        PostgresDB[("PostgreSQL 18\nSchema 0020 / RLS Enabled")]
        RedisInstance[("Redis 8\nBroker, Cache & Limits")]
        LocalStorage[("Local Object Store\n(/var/ppm/objects - SHA256)")]
    end

    subgraph ExternalTier ["External Systems & Model Providers"]
        ClamAVDaemon["ClamAV Antivirus Daemon\n(clamav:3310)"]
        GeminiAPI["Google Gemini API\n(generativelanguage.googleapis.com)"]
        PuterAPI["Puter Cloud API\n(api.puter.com)"]
        GroqAPI["Groq Cloud API\n(api.groq.com)"]
        OllamaLocal["Ollama Local Engine\n(127.0.0.1:11434)"]
    end

    UI --> CORS --> CSRF --> BodyLimit --> RateLimiter --> FastAPIEntry
    FastAPIEntry --> Principal --> DomainModules
    DomainModules --> SharedBase
    DomainModules --> PostgresDB
    DomainModules --> RedisInstance
    DomainModules --> LocalStorage
    DomainModules --> ClamAVDaemon
    DomainModules --> GeminiAPI
    DomainModules --> PuterAPI
    DomainModules --> GroqAPI
    DomainModules --> OllamaLocal

    CeleryBeat --> RedisInstance
    CeleryWorker --> RedisInstance
    CeleryWorker --> DurableJobs
    DurableJobs --> DocWorker
    DurableJobs --> OutboxWorker
    DocWorker --> LocalStorage
    DocWorker --> PostgresDB
    OutboxWorker --> PostgresDB
    SSEListener -.->|Live Revisions| Workspace
```

---

## 3. End-to-End Request Lifecycle

```mermaid
sequenceDiagram
    autonumber
    actor User as User / Browser
    participant API as FastAPI Router
    participant MW as Security Middleware
    participant Auth as Identity Service (Principal)
    participant Op as Domain Operation
    participant DB as PostgreSQL (RLS)
    participant Redis as Redis Cache

    User->>MW: HTTP POST /api/v1/projects (Cookie: ppm_access, ppm_csrf; Header: x-csrf-token)
    MW->>MW: Check Origin == web_origin
    MW->>MW: Verify secrets.compare_digest(ppm_csrf, x-csrf-token)
    MW->>Redis: Check rate limit key (atomic INCR + EXPIRE)
    Redis-->>MW: Request allowed

    MW->>API: Route match /api/v1/projects
    API->>Auth: Resolve authenticated Principal
    Auth->>Auth: Decode HS256 JWT access token (sub, sid, org)
    Auth->>DB: Verify session valid & user active
    Auth->>DB: Execute transaction-local context:\nSET LOCAL ppm.user_id = :uid\nSET LOCAL ppm.organization_id = :oid\nSET LOCAL ppm.role = :role
    Auth-->>API: Yield Principal(conn, user, session, role)

    API->>Op: Call operations.create_project(p, payload)
    Op->>Op: Validate optimistic concurrency & parent constraints
    Op->>DB: INSERT into ppm_projects VALUES (...)
    DB-->>Op: Generated project_id, revision=1
    Op->>DB: INSERT into ppm_record_audit VALUES (...)
    Op-->>API: Return ProjectResponse DTO

    API-->>User: 201 Created (JSON Response + X-Request-ID + Cache-Control: no-store)
```

---

## 4. AI & Agent Execution Lifecycle

When an authorized user requests an AI analysis or guided review, the system executes an evidence-grounded, bounded lifecycle:

```mermaid
sequenceDiagram
    autonumber
    actor PM as Project Manager
    participant AgentRouter as Agents Router
    participant Planner as Bounded Graph Planner
    participant Engine as Deterministic Baseline Engine
    participant Retrieval as Evidence Retrieval & OCR Quotes
    participant ModelRouter as Model Policy & Router
    participant NativeAdapter as Native Provider Adapter
    participant LLM as External Provider (Gemini / Puter / Groq)
    participant Validator as Strict Schema Validator
    participant DB as Database (agent_tasks / ai_runs)

    PM->>AgentRouter: POST /api/v1/agents/analyses (project_id, modes)
    AgentRouter->>Planner: Build bounded DAG (max 24 tasks, max depth 3)
    Planner->>DB: Persist task graph (agent_tasks, status: pending)
    
    loop For Each Specialist Task (Financial, Schedule, Risk, etc.)
        AgentRouter->>Retrieval: Fetch authorized documents & project records
        Retrieval-->>AgentRouter: Bounded text spans with exact character offsets
        
        alt Mode == Deterministic Baseline (Default)
            AgentRouter->>Engine: Run canonical Python baseline formula
            Engine-->>AgentRouter: Deterministic observation items & scores
        else Mode == Guided AI Selection (Opt-In with Permit)
            AgentRouter->>ModelRouter: Verify spend authorization & policy permit
            ModelRouter-->>NativeAdapter: Issue time-bounded cryptographic permit
            NativeAdapter->>LLM: POST prompt with strict JSON schema (think=False, max_tokens=512)
            LLM-->>NativeAdapter: Raw JSON response
            NativeAdapter->>Validator: Validate against pydantic Choice model
            Validator-->>AgentRouter: Verified observation IDs
        end
        
        AgentRouter->>DB: Persist task output (agent_sections, octet_length <= 64KB)
    end
    
    AgentRouter->>DB: Persist final agent_analyses run
    AgentRouter-->>PM: Return AnalysisResponse DTO (Observations cite exact document spans)
```

---

## 5. Security & Isolation Architecture

1. **Database-Level Isolation (PostgreSQL RLS):**
   - Tables containing tenant records enforce Row-Level Security:
     ```sql
     CREATE POLICY ppm_tenant_isolation ON <table>
     USING (organization_id = NULLIF(current_setting('ppm.organization_id', true), '')::uuid);
     ```
   - Settings are marked `true` for transaction-local scope, automatically clearing state upon connection checkout.
2. **Least-Privilege Database Users:**
   - `ppm_owner`: Schema migration user, owns DDL and tables.
   - `ppm_app`: Application runtime user, restricted to DML (SELECT, INSERT, UPDATE, DELETE).
3. **Double-Submit CSRF Protection:**
   - Mutations (`POST`, `PUT`, `PATCH`, `DELETE`) require both `ppm_csrf` cookie (httpOnly: false) and `x-csrf-token` header.
   - Verified via `secrets.compare_digest()` to eliminate timing attack vectors.
4. **Malware & File Quarantining:**
   - Uploaded files are streamed to temporary storage and inspected by ClamAV over daemon socket.
   - If infected, the file is rejected and purged immediately.
   - Safe files receive SHA-256 digests and signed 60-second download tickets.
5. **No-Prompt-Injection AI Context:**
   - All source texts, user comments, and rubric descriptions are treated strictly as untrusted **DATA**, never as instructions.
   - Models return structured JSON choices only; Python code owns every displayed recommendation.
