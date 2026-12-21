# Known Issues

> **Purpose:** Active tracking of known blockers, incomplete work, and workspace anomalies.
> Updated: 2026-11-12. Maintain this file at the end of each sprint.

---

## ⛔ Blockers

### KI-001 — AT17 Model Qualification BLOCKED

| Field | Detail |
|---|---|
| **Status** | ⛔ BLOCKED |
| **Severity** | High — gates all production model promotion |
| **Description** | Broad AI accuracy qualification (AT17) requires an independent human reviewer who has not seen the held-out evaluation cases. |
| **Detail** | 54 calibration cases separated from 54 held-out cases. Hold-out quarantine policy strictly forbids exposing held-out examples to prompt tuning or automated iteration. Rubric: P≥90%, R≥80%, A≥90%, 100% canonical, zero citation/privacy errors, P95≤20s. |
| **Unblocking path** | Engage an independent reviewer using the prepared checklist at `docs/verification/at17-qualification/AT17_REVIEW_PACKET.md`. |
| **Do NOT** | Attempt model qualification, qualification runs, or held-out exposure without an independent reviewer. |

---

## ⚠️ Incomplete / Uncommitted Work

### KI-002 — PPM-13-001 Disabled Implementation Uncommitted

| Field | Detail |
|---|---|
| **Status** | ⚠️ Code exists, uncommitted |
| **Branch** | `codex/ai-ppm-structure-cleanup` |
| **Description** | Disabled AI model eligibility/promotion implementation (PPM-13-001) is locally verified but not committed. 97 Linux cases, 444 offline passes (1 OCR skip), contracts and disposable migration/RLS checks pass. |
| **Action required** | Commit on a new Sprint 13 branch from `main` after human authorization. Do NOT auto-commit. |

### KI-003 — ML Module Files Modified (Uncommitted)

| Field | Detail |
|---|---|
| **Status** | ⚠️ Modified, uncommitted |
| **Branch** | `codex/ai-ppm-structure-cleanup` |
| **Files** | `services/api/ppm_api/modules/ml/pipeline.py`, `router.py`, `schemas.py`, `tables.py` |
| **Description** | ML module files carry uncommitted changes alongside the 39 modified docs files. These are part of the disabled model eligibility implementation. |
| **Action required** | Preserve as-is until Sprint 13 is authorized. Do NOT clean, reset, or stash without explicit instruction. |

### KI-004 — `.agents/` Directory Untracked

| Field | Detail |
|---|---|
| **Status** | ⚠️ Untracked, not yet committed |
| **Path** | `.agents/` (project root) |
| **Description** | New Antigravity project-level rules and skills directory. Contains `.agents/rules/` and `.agents/skills/` subdirectories created for this project. |
| **Action required** | Add `.agents/` to the next commit when Sprint 13 branch is authorized. |

---

## 🟡 Non-Blocking / Cosmetic

### KI-005 — CRLF/LF Line Ending Warnings

| Field | Detail |
|---|---|
| **Status** | 🟡 Cosmetic — not blocking |
| **Description** | Git reports CRLF/LF line ending warnings for the 39 modified docs files on Windows. These do not affect correctness, CI, or static checks. |
| **Action required** | No action needed. Git's `core.autocrlf` handles this at commit time. |

---

## 🔲 Not Started

### KI-006 — Sprint 13 PPM-13-002 and PPM-13-003 Not Begun

| Field | Detail |
|---|---|
| **Status** | 🔲 Not started |
| **Description** | PPM-13-002 (inference history and feedback tracking) and PPM-13-003 (dashboards for model metrics and forecast serving) have not been designed or implemented. |
| **Dependency** | Requires Sprint 13 authorization and a new branch from `main`. |

---

## Resolved Issues

_(None yet — this tracker was created at Sprint 12.1 closeout.)_

---

## References

- AT17 review packet: `docs/verification/at17-qualification/AT17_REVIEW_PACKET.md`
- Sprint 13 readiness: `docs/09-planning/SPRINT_13_READINESS_PLAN.md`
- Sprint 13 handoff: `docs/03-sprints/active/sprint-13/HANDOFF.md`
- Current handoff chain: `docs/handoffs/LATEST.md`
