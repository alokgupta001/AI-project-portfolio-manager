# Final Submission Guide

This page is the reviewer entry point for the **AI Project Portfolio Manager** final submission: the reconciled redesign (Prompts `00`–`22`, including Prompt `15` Presentation review-only mode and Prompt `16` combined integration verification), Phase 3 reliability fixes, persistent four-account demonstration dataset, and single-container release.

## Quick Links

| Topic                                           | Canonical Document                                                                               |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Quick start & overview                          | [README.md](../../README.md)                                                                     |
| Documentation index                             | [docs/README.md](../README.md)                                                                   |
| Single-container architecture, backup & restore | [SINGLE_CONTAINER_ARCHITECTURE.md](SINGLE_CONTAINER_ARCHITECTURE.md)                             |
| Four-account demo & 15-minute walkthrough       | [SUBMISSION_DEMO_WALKTHROUGH.md](../demo/SUBMISSION_DEMO_WALKTHROUGH.md)                         |
| Verification results, fixes & limitations       | [FINAL_RELEASE_TEST_REPORT.md](../testing/FINAL_RELEASE_TEST_REPORT.md)                          |
| API & domain contracts                          | [docs/contracts](../contracts)                                                                   |
| Architecture decision records                   | [docs/architecture/adr](../architecture/adr)                                                     |
| Historical sprint reports                       | [docs/11-plain-language-sprint-reports/README.md](../11-plain-language-sprint-reports/README.md) |

## Included Redesign & Hardening Scope

- All 15 redesigned primary views (`Dashboard`, `Portfolios`, `Projects`, `Project overview`, `Work board`, `Command center`, `Resource planning`, `Assessments`, `Document library`, `AI Chat`, `Agents & reviews`, `ML forecasts`, `History & models`, `Integrations & jobs`, and nine-step `Presentation` with local **Review only** mode).
- Reconciled cleanly with upstream `main` while preserving dependency locks, cloud provider policy gates, RBAC/RLS/CSRF, optimistic revisions, and immutable audit trails.
- Reproduced and fixed evaluation-selection race, status-poll retry recovery, decoupled organization audit feed loading, optional `0021`/`0022` test compatibility, and command-center export blob revocation timing.
- Packaged as one container (`infra/submission.Dockerfile` + `infra/submission-entrypoint.sh`) with internal PostgreSQL 18, Redis 8, Uvicorn API, Celery worker/beat, optional ClamAV, persistent `/var/ppm` storage, and a single published web port (`127.0.0.1:3109`).

## Documentation Organization Summary

A full repository inventory accounted for **1,139** documentation and related asset entries:

| Disposition                                    | Count | Action                                                              |
| ---------------------------------------------- | ----- | ------------------------------------------------------------------- |
| Fixed inputs                                   | `10`  | Retained at required canonical paths                                |
| Historical records & verification artifacts    | `686` | Retained at existing referenced paths (receipt integrity preserved) |
| Existing structured docs                       | `370` | Retained within the established numbered structure                  |
| Newly reconciled docs verified for publication | `45`  | Verified; 2 broken non-public/cache references fixed                |
| Private operational / raw packet files         | `28`  | Excluded from the public submission repository                      |

## Reviewer Checklist

1. Build and start the container using the commands in [SINGLE_CONTAINER_ARCHITECTURE.md](SINGLE_CONTAINER_ARCHITECTURE.md).
2. Confirm readiness at `http://127.0.0.1:3109/api/v1/health/ready`.
3. Follow the 15-minute walkthrough in [SUBMISSION_DEMO_WALKTHROUGH.md](../demo/SUBMISSION_DEMO_WALKTHROUGH.md) with `Ashu`, `Hement`, `Alok`, and `Blaze`.
4. Confirm persistence by restarting the container (`docker restart enterprise-ppm`) and checking that your saved edit remains visible.
5. Review [FINAL_RELEASE_TEST_REPORT.md](../testing/FINAL_RELEASE_TEST_REPORT.md) for verified counts, fixes, and known boundaries.
