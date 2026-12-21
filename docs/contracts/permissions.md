# Identity tenant and permission contract

Current implementation: [identity feature](../../services/api/ppm_api/modules/identity/README.md).
The [step 22 grouping](../04-testing/BACKEND_STRUCTURE_STEP_22.md) changes
file/import ownership while preserving the contract and permission/workflow rules below.

The [financial selection pilot](selection-pilot.md) requires current Admin plus an
existing explicit guided project grant on every endpoint. A different authorized
Admin must approve fixture labels by default. A separate owner-approved local
one-pilot arithmetic audit records human_reviewed=false; it grants no access. Reviewer demotion, membership/grant revocation,
cross-tenant access and direct fixture-run creation fail closed. No role or grant
changes are part of this feature; normal guided PM/Viewer access is unchanged.

## Sprint 12 local permissions

[History/baselines and connectors](ml.md) add Admin-only research and connector-management routes. Connector workers have a narrow project-scoped Connector principal, never a new human Admin membership. ML jobs retain current Admin/session checks. Withdrawal and tenant/project access are checked again at artifact delivery. Existing four-user business/guided grants and provider data scopes do not expand.

Sprint 11 [authority](agents.md): Admin starts/cancels analysis; ordinary reviews require an independent authorized project editor; assessment-linked reviews require the named independent reviewer plus project scope. Private-evidence access is rechecked. Agents have no approval/mutation privilege.

Sprint 09 adds [source authorization](documents.md): project read grants bound library,
preview, keyword/citation and signed download; Admin or PM project edit/manage bounds
uploads/version/reprocess/delete. Organization policies are member-readable and
Admin-managed. Policy/hold/purge/orphan administration is Admin-only. Assessment links
require private evidence authority plus document edit; result-only grants reveal no
private reference. Admin retention discovery includes held/archived references without
returning content. Existing workforce effort privacy and ownership rules are unchanged.

Sprint 05 implements [resource permissions](capacity.md): resource-level manager
capabilities plus project edit for allocations; explicit effort grants even for
Admin; Viewer read-only; sensitive record/audit revocation enforced by RLS. Only
Admin publishes full-resource totals or archives resources. Scoped views are partial.

Sprint 04 adds project/portfolio grants and delivery RLS: [implemented authorization](delivery.md). Owners do not imply access. Cross-project dependency mutations require Admin; PM intra-project writes need explicit edit/manage scope. Existing session, CSRF and organization controls are retained.

Sprint 02 implementation checkpoint: local account/session controls and organization membership authorization are implemented. The broader matrix below still defines later domain behavior. See [ADR 008](../architecture/adr/008-identity-implementation.md) and [Sprint 02 checks](../04-testing/sprint-based/sprint-02/TESTING_REPORT.md).

| Implemented operation | Admin | Project Manager | Viewer |
| --- | --- | --- | --- |
| Own profile, password recovery, own sessions/logout | Yes | Yes | Yes |
| Switch to another active membership | Yes | Yes | Yes |
| List members, invite, change role or active state | Yes, selected organization only | Denied | Denied |
| Read organization identity audit | Yes, selected organization only | Denied | Denied |
| Remove/demote final active Admin | Denied | Denied | Denied |

Every authenticated operation rechecks the server session and verified, globally active identity. Personal account operations allow no organization membership; every organization operation additionally requires a live active membership. `X-Organization-ID` on unsafe organization routes is a required matching precondition against stale tabs, not authority; a mismatch returns 409. Member edits also require the returned revision in `If-Match`. Organization locking serializes final-admin checks. PM/Viewer account access does not imply project access; future projects need explicit scope.

Access JWTs last ten minutes; rotated refresh sessions have a fixed seven-day expiry. Replayed refresh tokens revoke the session, including concurrent reuse. Browser cookies are Secure/HttpOnly/SameSite=Strict on the configured localhost origin. Unsafe requests require exact Origin plus a CSRF header/cookie and, when authenticated, session-bound CSRF hash. Removed memberships immediately fail organization operations with 403 while personal account/session controls remain available. Refresh clears a revoked organization context. Role changes are live without trusting JWT role claims.

Activation/invitation lasts 24 hours, recovery 30 minutes, all single-use. Reset revokes all sessions. Global identity credential tables are deliberately outside tenant RLS; tenant organization/membership/audit tables use transaction-local policies with the restricted application role. Composite references bind organization/member relationships. Actual negative checks cover two same-name organizations, all roles, forged/hidden IDs, stale revisions, RLS read/write/pool cleanup, replay/expiry, CSRF, reset and concurrent final-admin changes. SSE/download/vector/graph/queued notification surfaces are not implemented and retain their future tests below.

Version 0.1, proposed baseline for Sprint 02. Deny by default. All organization roles require an active organization membership; no organization role grants access to another organization. Admin can administer all project scopes in its organization. PM and Viewer require explicit project or portfolio read grants; portfolio read grants include its projects but do not grant project writes. A PM's project edit grant does not grant organization settings or staffing allocation authority across unrelated projects.

## Role matrix

`Scoped` means the role plus an explicit relevant scope/assignment is required. `Assigned` means a named workflow/assessment responsibility plus eligible role; it does not bypass data scope. A denied endpoint returns the standard forbidden/not-found behavior without leaking hidden records.

| Action | Admin | Project Manager | Viewer |
| --- | --- | --- | --- |
| Read own profile/manage own credentials | Yes | Yes | Yes |
| Change organization membership/roles/integrations | Yes | No | No |
| Read portfolio/project dashboards | Organization-wide | Scoped | Scoped |
| Create portfolio/program and organization goals | Yes | No | No |
| Create project in portfolio | Yes | Explicit portfolio manage grant | No |
| Edit project/work/baseline/budget | Yes | Project edit grant | No |
| Archive project | Yes | Project manage grant | No |
| Manage resource profiles/calendar | Yes | Explicit resource manager scope | No |
| View sensitive effort or raw workforce notes | Restricted data grant | Restricted data grant | No |
| Change allocation | Yes | Resource manager scope plus edit access to every affected project | No |
| Create/publish assessment frameworks and policies | Yes | Draft only with delegated framework editor grant | No |
| Answer assessment | Assigned | Assigned | No |
| Review/approve assessment | Assigned; no own sensitive submission | Assigned; no own sensitive submission | No |
| Read assessment results | Organization-wide except restricted evidence | Scoped | Explicit result read grant |
| Upload/manage documents and recordings | Scoped by restricted content policy | Project edit or assigned assessment scope | No |
| Read evidence/files | Scope plus content classification | Scope plus content classification | Scope plus content classification |
| Ask copilot/use natural language analytics | Scoped | Scoped | Scoped read-only |
| Start costly analyses | Yes subject to budget | Scoped with analysis grant | No; may read existing answers/results |
| Propose risk/recommendation/roadmap/scenario | Yes | Scoped | No |
| Approve sensitive changes | Assigned eligible approver, not proposer | Assigned eligible approver, not proposer | No |
| Apply approved changes | Authorized system command, current permission recheck | Same through approved workflow | No |
| Export reports | Scoped with export grant | Scoped with export grant | Scoped with export grant |
| Configure external recipients/Slack/email | Yes | No | No |
| Manage own briefing preferences | Within authorized destinations | Within authorized destinations | Within authorized destinations |
| Read audit and AI usage console | Admin; sensitive fields restricted | Own scoped activity only | No |

The grants above are capabilities attached to membership/project/assignment, not extra global role names. Implement one policy service with explicit action and resource scope. Resource transfers require rights to the source and destination; hidden project names must not appear in failure responses. Admin cannot read every classified document merely because it can manage settings; restricted-data access is explicit and audited.

## Session and tenant rules

- Login establishes user identity. Organization selection validates active membership and issues a tenant-bound context; a user-supplied header/body organization ID is only a selector, never authority.
- Every scoped request, worker operation and download verifies active membership, current role/grants and session validity. Removal/revocation increments policy version and invalidates caches.
- Proposed access JWT lifetime 10 minutes; refresh lifetime 7 days. Refresh rotation is atomic with replay detection and family revocation. Actual settings validated in Sprint 02.
- Browser credentials use Secure HttpOnly cookies with SameSite policy plus CSRF tokens/origin validation on unsafe methods. Restrict CORS to configured origins; do not log cookies or bearer tokens.
- Invitation/reset/challenge tokens expire, are single-use and stored hashed where appropriate. Return non-enumerating public errors. Password input must not be silently truncated by bcrypt's byte limit.

## Enforcement across data surfaces

Database: RLS transaction context plus application policies; composite foreign keys. Object downloads: short-lived signed links only after permission check, with expiry documented (proposed max 60 s); immediate revocation of already-issued direct links is not promised, so especially sensitive downloads should be proxied. Vector retrieval: scope filter before candidate retrieval and citation recheck. Neo4j: server-owned parameterized query templates and tenant/project constraints. Cache keys: tenant, user/policy scope version and input version. SSE: authorize subscription and recheck on policy change, never cross-run topic guessing. Reports/notifications: verify every recipient at generation and delivery, avoid protected details in public channel messages. Workers: tenant context plus initiating/service authority and current action policy.

## Mandatory negative fixtures

Two tenants with overlapping project/resource names; one user in both with different roles; Viewer attempting writes; PM editing another project; forged tenant selector; revoked membership during SSE/download/queued send; copied foreign document/vector/graph identifiers; application-role database connection reused across tenants. Each new surface adds equivalent fixtures to its sprint evidence.

## Sprint 06 implemented assessment scope

Named respondent/reviewer assignments are explicit assessment scope and require an active Admin or Project Manager role. Admins cannot answer or approve merely by virtue of their role; the actual actor must match the assignment and reviewers cannot approve their own submission. Admins can delegate editing of a particular framework draft to a PM (publication remains Admin-only) and grant reads of completed results. Result-only grants never expose private answers, events or evidence. Evidence release requires the independent reviewer and a reason. All new tables use the existing `ppm.*` transaction context and real non-bypass application role. See [assessment contract](assessment.md), ADR 012 and Sprint 06 checks.

## Sprint 07 command-center scope

Dashboard/JSON DTO reads use live delivery project RLS; risk/benefit/plan writes require Admin or project edit grants. Policy writes are Admin-only. Personal saved views are actor-owned even for Admin and Viewer; they confer no access. Resource privacy/grants remain unchanged. [Contract](command-center.md).


## Sprint 08 asynchronous authority

[jobs-v1](jobs-integrations.md) adds Admin-only connection/sync/preview/cancellation,
project-scoped run reads and source references, live initiating-session rechecks for
worker effects/retries and every SSE poll, and tenant/provider-bound secret references.
Native GitHub signature intake is the one narrowly identified CSRF exception; it
still requires a current delegated Admin session, configured repository and retained
delivery identity. Prior resource effort grants and team suppression are unchanged.


## 10 October 2026 account repair

Migration `0009_account_repair` adds a separate global `identity_users.active` flag and permits organization-free sessions. `/auth/me`, personal profile, own sessions, logout and validated organization switching use `AccountAuth`; tenant routes retain `Auth`. A null organization conveys no tenant authority. Switching checks live membership, rotates cookies and resets the rendered organization workspace. Different organization roles remain separate membership rows.

Organization profile reads require membership; writes require Admin, CSRF, matching organization and revision. Initial Admin is derived from the transactional signup membership, and displayed administrators are active Admin members with active global identities. Owners are not a second source of authority.

| Additional current action | Admin | Project Manager | Viewer | Active account without organization |
| --- | --- | --- | --- | --- |
| Personal profile, own sessions/logout | Yes | Yes | Yes | Yes |
| Read selected organization profile | Yes | Yes | Yes | Denied |
| Edit organization name/description/industry/website | Yes | Denied | Denied | Denied |
| Create sprint | Yes | Explicit project edit/manage | Denied | Denied |
| Disable global identity | Operator only | Operator only | Operator only | Operator only |

Global disable is an explicit development operator command, `scripts/account_status.py`, requiring the migration-owner connection. Organization Admin alone cannot disable another person's global identity. It preserves memberships/ownership, revokes sessions, refuses the last active verified Admin, and enabling requires a new login. Production identity administration remains PLANNED; the app rejects production configuration. Workers and queued invitation delivery also recheck global active status. See [repair verification](../04-testing/ACCOUNT_WORKFLOW_REPAIR_REPORT.md).
## Sprint 10 AI runtime extension

[ai-evidence-v1](ai.md) owns the additive /api/v1/ai and /ai behavior, immutable
snapshots, budgets/accounting, protected source tools, citation reauthorization,
versioned evaluation and disabled fallback. durable_jobs references exactly one
integration, document version or AI run; existing event/SSE/authority rules remain.
Bounded Gemini free-tier smoke verified; broad model quality unverified. No semantic agents, private assessment ingestion,
metric changes or automatic plan edits. Admin-only restricted operations apply.


## PPM-13-001 registry authority

The [disabled model registry](ml.md#ppm-13-001--disabled-registry-contract-v1)
is Admin-only, including reads/audit receipts. PM project edit grants do not confer
qualification authority. Active tenant/project, session, CSRF/Origin, immutable
scope and app-role RLS apply. Mutations use the shared organization lock and live
authority recheck. Evidence and audit receipts cannot be rewritten by app SQL.
No human approval endpoint or adopted approval policy exists. Separate requester/
reviewer and explicit rollback actors are proposed in ADR 021, not authorized
human decisions. Promotion and serving remain disabled in all normal configurations.
