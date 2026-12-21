# Sprint reports in plain language

## 11 November 2026 — merged checkpoint and Sprint 13 readiness

[Verified closeout](../10-reference/SPRINT-12.1-CLOSEOUT.md): PR #8 merged into main at
`81b08e8` on 11 November (08:03 IST), from reviewed head `db566b9`.
Both final hosted CI jobs and CodeRabbit passed; all seven inline threads are
resolved. Reviews are comments, not human approval. The final hosted run records
587 backend passes and 30 browser passes with five gated browser skips.

Sprint 12.1 software is complete and merged. Both authorized experiments are
stopped separately with `insufficient_data`, zero reserved cases measured and
`human_reviewed=false`; **S12.1-A4 is unmet and AT17 remains BLOCKED**.
Recorded normal schema is 0020; no database or runtime state was rechecked here.
The [Sprint 13 readiness plan](../09-planning/SPRINT_13_READINESS_PLAN.md) orders eligibility/promotion,
inference history/feedback, then dashboards. Sprint 13 is **planned, not started**;
disabled-model implementation and genuine qualification are separate gates.
Current authorization is documentation/planning only. No pilot restart, provider
call/settings change, database change, commit, push or deployment.

Earlier entries below are historical checkpoints; their pending/open/uncommitted
statements describe their dates and are superseded by this verified closeout.

Active continuation: [Sprint 12.1 — Testing one task with the existing APIs](active/SPRINT-12.1.md).
The software is locally tested and the actual pilot is prepared; independent
review and live fixture measurement remain open. AT17 remains BLOCKED.

Current local sample: [Sprint 12 history and baselines](completed/SPRINT-12.md),
normal schema 0018. [Reviewed closeout](../10-reference/SPRINT-12-LOCAL-CLOSEOUT.md) separates passing local/CI
checks from unverified live integration/model quality. AT17 remains BLOCKED. Earlier
Sprint 11 and pilot narratives below are retained historical scope.

Earlier Sprint 11 checkpoint: [Sprint 11 evidence and human review](completed/SPRINT-11.md), with [actual validation](../04-testing/sprint-based/sprint-11/TESTING_REPORT.md). Real-model quality UNVERIFIED/BLOCKED; normal data preserved; Sprint 12 was unstarted at that earlier checkpoint.

Current documentation closure for all Sprints 00–10 (including 8.1): [coverage, corrections, recorded evidence and remaining gates](../10-reference/PREVIOUS-SPRINTS-DOCUMENTATION-CLOSURE.md).

Prepared 16 October 2026 from the sprint records and current application source.

This folder explains what each sprint added, why it is useful, where you can find it, and how to check it yourself. The original technical reports stay in their existing folders.

**Start with [Getting access and checking features](START_HERE.md).** It explains accounts, permissions, local startup and how to record your checks. You do not need to understand the code to follow the reports. The file links at the end of each report are for anyone who wants to locate the implementation.

## Completed sprints

“Completed” means the recorded local scope was completed. It does not mean every planned product feature or production release is finished. Sprint 00 delivered plans and documents; Sprints 01 onward delivered working application parts.

| Sprint | What it added, in everyday language | Report |
| --- | --- | --- |
| 00 | A shared product plan and a record of all requested features | [Product plan](completed/SPRINT-00.md) |
| 01 | A working local application with service-health checks and saved data | [Running foundation](completed/SPRINT-01.md) |
| 02 | Accounts, sign-in, member roles and separation between organizations | [Accounts and access](completed/SPRINT-02.md) |
| 03 | Navigation, themes, mobile layout and consistent screens | [Workspace experience](completed/SPRINT-03.md) |
| 04 | Portfolios, projects, tasks, dates, spending and saved plan history | [Project planning and tracking](completed/SPRINT-04.md) |
| 05 | People, working hours, leave, allocations and workload checks | [Resource planning](completed/SPRINT-05.md) |
| 06 | Questionnaires with scoring, evidence and independent review | [Maturity assessments](completed/SPRINT-06.md) |
| 07 | Dashboards explaining project health, money, delivery, risk and capacity | [Command center](completed/SPRINT-07.md) |
| 08 | Imports from files/connectors and visible background-job progress | [Integrations and jobs](completed/SPRINT-08.md) |
| 09 | A versioned document library with previews, keyword search and source links | [Document library](completed/SPRINT-09.md) |

## Additional completed development sprints

The closeout links the later Gmail, hosted CI and current guide evidence. Production and future agent/model gates remain explicit release requirements.

| Sprint | What you can inspect | Status and report |
| --- | --- | --- |
| 8.1, between 08 and 09 | Signup, setup guidance, access sharing, record search, My work, notifications and updates | [Pilot improvements](completed/SPRINT-8.1.md). Development scope is completed. Later account repairs are identified separately. |
| 10, after 09 | Controlled AI evidence previews, run history and budget controls | [AI evidence tools](completed/SPRINT-10.md). Gateway/evaluation scope is completed; broad model quality remains a successor gate. Includes the 16 October Gemini follow-up. |

Sprint 11 and 12 now have the completed local reports linked above; Sprint 12.1
has the active report linked at the top. Later sprints remain planned.

## Find a feature quickly

| I want to check… | Start here |
| --- | --- |
| Login, password recovery, invitations, organization switching | [Sprint 02](completed/SPRINT-02.md); [signup and later improvements](completed/SPRINT-8.1.md) |
| Organization setup, portfolios, project grants, tasks, budgets and plan history | [Sprint 04](completed/SPRINT-04.md) |
| Capacity, leave, staffing and private timesheet access | [Sprint 05](completed/SPRINT-05.md) |
| Frameworks, questionnaires, evidence, review and scores | [Sprint 06](completed/SPRINT-06.md) |
| Executive/Delivery/Risk/Resource dashboards and saved views | [Sprint 07](completed/SPRINT-07.md) |
| Imports, failed rows and background-job activity | [Sprint 08](completed/SPRINT-08.md) |
| Signup, shared assessment results, search and notifications | [Sprint 8.1](completed/SPRINT-8.1.md) |
| Uploads, versions, OCR, keyword search, policies and retention | [Sprint 09](completed/SPRINT-09.md) |
| AI evidence retrieval and its current limits | [Sprint 10](completed/SPRINT-10.md) |

## How to read the reports

Each report distinguishes the sprint's original contribution from later improvements. The check steps use today's menu names where possible. A website button may depend on your role, grants or record status; the prerequisites explain these conditions.

The expected results are instructions for your own review, not a claim that a fresh browser test ran while these reports were written. “Recorded checks” links to the existing acceptance evidence. Historical technical reports can contain “next sprint has not started” statements that describe their original date.

For a longer business example, use the existing [website walkthrough](../06-user-guides/WEBSITE_WALKTHROUGH.md). For original sprint records, use the [technical sprint index](../03-sprints/README.md).
