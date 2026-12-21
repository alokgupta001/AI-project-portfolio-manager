# AI-PPM Security Architecture & Controls

**Document ID:** `DOC-10`  
**Classification:** Security Architecture & Threat Model  
**Standards:** OWASP Top 10, Defense in Depth, Principle of Least Privilege  
**Status:** Verified Against Repository Implementation  

---

## 1. Security Architecture & Threat Model

The AI-PPM Platform operates in enterprise environments processing confidential portfolio investments, resource allocations, strategic roadmaps, and personnel effort data. The security model enforces defense-in-depth across six distinct layers:

```mermaid
graph TD
    subgraph L1 ["1. Network & Ingress Layer"]
        CORSOrigin["Strict Origin Validation\n(web_origin == header origin)"]
        BodyLimitGuard["Body Size Limits\n(IntegrationBodyLimit)"]
        SecurityHeaders["Headers: no-store, nosniff, no-referrer"]
    end

    subgraph L2 ["2. Authentication & Session Layer"]
        BcryptHash["Bcrypt Password Hashing\n(12 rounds + constant-time dummy)"]
        JWTCookie["Short-Lived JWT Cookie\n(10 min HS256, httpOnly, secure)"]
        ServerSession["Stateful Session Store\n(Instant revocation support)"]
        CSRFProtection["Double-Submit CSRF Guard\n(ppm_csrf vs x-csrf-token)"]
    end

    subgraph L3 ["3. Authorization & Tenancy Layer"]
        RoleRBAC["Role-Based Access Control\n(Admin, PM, RM, PMO, Viewer, Auditor)"]
        ExplicitGrants["Explicit Project & Assessment Grants\n(Ownership grants no access)"]
        SensitivePrivacy["Sensitive Effort Privacy Gate\n(Separate permission for ppm_effort)"]
    end

    subgraph L4 ["4. Database Enforcement Layer"]
        PostgresRLS["PostgreSQL Row-Level Security\n(organization_id policy enforcement)"]
        TxLocalContext["Transaction-Local Session Variables\n(SET LOCAL ppm.organization_id)"]
        LeastPrivilegeUsers["Dual Database Roles\n(ppm_owner vs ppm_app)"]
    end

    subgraph L5 ["5. File & Malware Security Layer"]
        ClamAVScan["ClamAV Malware Inspection\n(Immediate purge of infected files)"]
        SignedTickets["Signed 60-Second Download Tickets\n(No direct public URL exposure)"]
        SHA256Integrity["SHA-256 Byte Verification\n(On upload and on download)"]
    end

    subgraph L6 ["6. AI Governance & Prompt Isolation Layer"]
        UntrustedData["Inputs Marked Untrusted DATA\n(Prompt injection neutralization)"]
        JSONSchemaLock["Strict Output Schemas\n(additionalProperties: false)"]
        SpendCeilings["Hard $0 Spend Caps & Daily Rate Limits"]
    end

    L1 --> L2 --> L3 --> L4
    L3 --> L5
    L3 --> L6
```

---

## 2. Authentication & Credential Security

1. **Password Storage & Comparison:**
   - Passwords must be between 12 and 72 characters (`modules/identity/service.py`).
   - Hashed using **Bcrypt with 12 rounds**.
   - If an account does not exist, the server hashes a precomputed constant dummy string (`DUMMY_HASH`) to prevent user enumeration via response timing discrepancies.
2. **Session Architecture:**
   - Authentication sets a secure, HTTP-only cookie `ppm_access` containing a signed HS256 JWT valid for **10 minutes**.
   - Server-side session records in `sessions` track user ID, active organization ID, and revocation state for up to **7 days**.
   - Revoking a session in the database invalidates the token immediately upon next validation.
3. **Double-Submit CSRF Protection:**
   - Every state-modifying HTTP request (`POST`, `PUT`, `PATCH`, `DELETE`) requires:
     - `ppm_csrf` cookie (at least 32 characters, sameSite: strict, secure).
     - `X-CSRF-Token` header.
   - The server verifies both tokens using `secrets.compare_digest()` to eliminate timing attack vectors.

---

## 3. Multi-Tenant Isolation & PostgreSQL Row-Level Security (RLS)

1. **Database Role Segregation:**
   - `ppm_owner`: Schema migration user, possesses DDL privileges to run Alembic upgrades. Never used by application request threads.
   - `ppm_app`: Application connection user, restricted to DML operations (`SELECT`, `INSERT`, `UPDATE`, `DELETE`).
2. **Transaction-Local Isolation Context:**
   - Upon connection checkout, the application sets:
     ```sql
     SELECT set_config('ppm.user_id', :u, true),
            set_config('ppm.organization_id', :o, true),
            set_config('ppm.role', :r, true);
     ```
   - Because the third parameter is `true`, these configuration settings are strictly local to the active transaction. When the transaction commits or rolls back, the connection pool receives a clean, unconfigured connection.
3. **PostgreSQL RLS Policies:**
   - Every tenant table enforces:
     ```sql
     CREATE POLICY ppm_tenant_isolation ON <table>
     USING (organization_id = NULLIF(current_setting('ppm.organization_id', true), '')::uuid);
     ```
   - Attempting to query another tenant's ID returns 0 rows, even if raw SQL is injected.

---

## 4. Sensitive Effort Privacy & Explicit Grants

- **Effort Privacy Gate:**  
  Knowing project milestones or being a project owner does **not** grant access to individual team member work hours. Querying actual effort records (`ppm_effort`) requires an explicit sensitive effort grant, protecting employee privacy.
- **Ownership Invariant:**  
  In AI-PPM, creating a project or document does not grant universal bypass rights. Access is governed strictly by current organization membership and active explicit grants.

---

## 5. File Upload & Malware Defense (ClamAV)

1. **Streamed Inspection:**
   - File uploads pass to a temporary staging volume.
   - The file stream is scanned by the ClamAV daemon (`clamav:3310`).
   - If a virus or suspicious signature is detected, the file is immediately deleted, and the request fails with HTTP 422.
2. **Integrity & Signed Download Tickets:**
   - Clean files receive a SHA-256 checksum and are moved to object storage (`LocalObjectStore`).
   - Files are never served via public URLs.
   - To download, the client must call `POST /documents/{id}/download-ticket`, which verifies permissions and issues a signed, cryptographically random single-use ticket valid for **60 seconds**.
   - Upon download, the server recomputes the SHA-256 byte digest to ensure no disk tampering has occurred.

---

## 6. Secrets Sanitization & Safe Error Handling

- **Pydantic Settings:** All sensitive configuration fields (`database_url`, `redis_url`, `jwt_secret`, `ai_api_key`, `smtp_password`) are typed as `SecretStr`.
- **Masked Errors:** Raw database driver errors or connection strings are caught by the global exception handler in `main.py` and mapped to generic messages. Secrets are never printed to logs or sent in HTTP error responses.
