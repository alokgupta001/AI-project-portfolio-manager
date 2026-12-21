# How to Safely Modify the AI-PPM Codebase

**Document ID:** `DOC-17`  
**Classification:** Developer Operating Guide & Engineering Standards  
**Target Audience:** Software Engineers, Backend Developers, Full-Stack Contributors, AI Agents  

---

## 1. Cardinal Engineering Invariants (Do Not Break)

Before touching any code in this repository, review these non-negotiable rules:

1. **Never Degrade or Downgrade Normal Databases:**  
   Applied migrations on normal (`ppm_local`) or demo databases must never be reversed (`alembic downgrade`). Only forward migrations are permitted. The guarded disposable test database (`ppm_test`) is the sole environment permitted to run lifecycle test downgrades.
2. **Never Edit Past Migrations:**  
   Applied migrations (`0001_foundation.py` through `0020_guided_cloud_timeout.py`) are immutable historical code. Any schema modification requires creating a new sequential migration (e.g. `0021` or `0022`).
3. **Never Bypass Organization RLS or Session Context:**  
   Every query accessing tenant data must execute within an authenticated transaction that has called:
   `await context(conn, user_id, organization_id, role)`.
4. **Never Expose Credentials or Secrets:**  
   Never print `.env` variables, database connection strings, JWT keys, or model API keys to terminal output, logs, test files, or Markdown documentation.
5. **Never Mark Features as Implemented Without Verified Code & Tests:**  
   Stubbing an endpoint, creating a blank UI page, or adding a model file does not constitute implementation.

---

## 2. How to Add or Modify Backend Functionality

### Adding a New API Endpoint
1. **Choose the Feature Owner:**  
   Locate the appropriate domain package under `services/api/ppm_api/modules/<feature>/`.
2. **Define Pydantic Request & Response Models:**  
   Add models to `modules/<feature>/schemas.py`. Inherit from `ppm_api.modules.documents.schemas.Strict` or use `extra = "forbid"` to reject unexpected fields.
3. **Implement Business Logic in Operations:**  
   Add the operation function to `modules/<feature>/service.py` (or adjacent domain file). The function must receive `Principal` and explicit arguments:
   ```python
   async def create_widget(p: Principal, payload: WidgetCreateRequest) -> WidgetResponse:
       # Business rules, validation, SQL execution via p.conn
       ...
   ```
4. **Add Thin Route Handler to Router:**  
   Add the endpoint to `modules/<feature>/router.py`. Do not write raw SQL or complex business logic in the router handler:
   ```python
   @router.post("/widgets", response_model=WidgetResponse, status_code=201)
   async def create_widget_endpoint(
       payload: WidgetCreateRequest,
       p: Annotated[Principal, Depends(principal)],
   ) -> WidgetResponse:
       return await create_widget(p, payload)
   ```
5. **Regenerate Frontend Contracts:**  
   Run contract generation to synchronize OpenAPI and TypeScript definitions:
   ```bash
   npm run contracts:generate
   npm run contracts:check
   ```

---

## 3. How to Modify the Database Schema

1. **Add Table / Columns to Feature Models:**  
   Update `modules/<feature>/tables.py` using SQLAlchemy 2.0 `Table` or `Mapped` definitions.
2. **Ensure Registration in Shared Registry:**  
   Verify that the table is imported in `services/api/ppm_api/shared/table_registry.py`.
3. **Create a Forward Alembic Migration:**  
   Create the next numbered migration file in `services/api/migrations/versions/`:
   ```bash
   # Follow existing naming convention: <revision_num>_<short_description>.py
   ```
   Always include:
   - Composite foreign keys `(organization_id, parent_id)` where applicable.
   - Row-Level Security enablement (`ENABLE ROW LEVEL SECURITY`).
   - RLS tenant isolation policy creation.
4. **Verify Migration Lifecycle in Test Database:**  
   Verify forward upgrade and drift checks:
   ```bash
   .venv/Scripts/pytest tests/test_model_registry.py -v
   ```

---

## 4. How to Add or Modify Frontend Views

1. **Locate or Create App Route:**  
   Add or update files under `apps/web/app/<feature>/page.tsx`.
2. **Reuse UI Component Primitives:**  
   Import buttons, tables, badges, modals, and form controls from `apps/web/components/ui.tsx`.
3. **Use Typed Contracts:**  
   Import TypeScript types from `@ppm/contracts`:
   ```typescript
   import type { components } from "@ppm/contracts";
   type Project = components["schemas"]["ProjectResponse"];
   ```
4. **Handle Concurrency & Form State:**  
   Always capture the record's `revision`. Warn the user if a server update fails with HTTP 412 (stale record).
5. **Verify Both Themes:**  
   Ensure components render cleanly in both Light and Dark themes (`[data-theme="light"]` and `[data-theme="dark"]`).

---

## 5. Pre-Commit Verification Checklist

Before pushing or submitting code for review, run the complete verification gauntlet:

```bash
# 1. Format and static checks (types, lint, prettier)
npm run check:static

# 2. Check OpenAPI contract drift
npm run contracts:check

# 3. Verify documentation links and anchors
.venv/Scripts/python.exe scripts/check_documentation.py

# 4. Verify preserved prompt SHA-256 hashes
.venv/Scripts/python.exe scripts/check_sources.py

# 5. Run backend offline unit test suite
npm run check

# 6. Run browser smoke tests
npm run test:e2e:smoke
```
