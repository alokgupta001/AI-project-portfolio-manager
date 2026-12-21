# Sprint 12.1 documentation closeout — verified merged checkpoint

11 November 2026. **Software complete and merged; both authorized experiments
stopped; live qualification gate UNMET; AT17 BLOCKED.** This is documentation
closeout, not full live acceptance. Sprint 13 remains planned and unstarted.
The canonical Sprint 12.1 home stays under `active/` so a directory move cannot
imply that its unmet acceptance gate passed.

## GitHub verification and local preservation

[PR #8](https://github.com/alokgupta001/AI-project-portfolio-manager/pull/8)
is closed and merged into `main` at **2026-11-11 02:33:18 UTC / 08:03:18 IST**.
GitHub PR metadata and the main branch API were checked on 11 November:

- Final PR head: `db566b92ca927f14bb90f5a7f0c30495aff79462`.
- Merge commit and observed remote main: `81b08e8ef01d53c6a2c7b43cf5a398d7364d7eb2`.
- Local branch remains `codex/ai-ppm-structure-cleanup` at `db566b9`; it was
  not pulled, switched, reset or merged during this task.
- Initial Git status: only untracked `.agents/`. Preserve that directory;
  this task changes documentation only. No application/configuration/migration
  changes, provider calls, service starts, database access, commit, push or deployment.

Git required elevated filesystem access to the user-designated OneDrive checkout;
commands used only repository-specific `-c safe.directory=...`, with no global
trust change. The GitHub connector supplied PR/review/job evidence. Its workflow
listing is PR-trigger-only and its legacy status endpoint returned no statuses;
neither establishes missing CI. Read-only public GitHub REST check-runs and the
push-run endpoint independently verified all three final checks below.

## Final CI and review evidence

| Evidence on final head db566b9 | Verified result |
| --- | --- |
| [PR Foundation checks, run 42921626058](https://github.com/alokgupta001/AI-project-portfolio-manager/actions/runs/42921626058) | Completed, success; foundation job 130197633957 |
| [Push Foundation checks, run 42921620193](https://github.com/alokgupta001/AI-project-portfolio-manager/actions/runs/42921620193) | Completed, success; foundation job 130197615274; push event and head SHA verified |
| [CodeRabbit final check](https://github.com/alokgupta001/AI-project-portfolio-manager/runs/130212356247) | Completed, success on db566b9 |

The PR-run job log confirms **587 backend tests passed**, zero skipped, one
warning, **640.75 seconds**; **30 browser tests passed, five skipped** in the
standard profile; storage write/read and database checkpoint survived service
restart. The five gated browser cases were verified separately with models/cloud
disabled according to the PR publication record; those local tests were not rerun
in this documentation task. Counts from focused runs overlap the full suites.
Do not describe the hosted browser suite as having zero skips.

GitHub review submissions confirm full CodeRabbit selections of **100 paths at
eeeb56a, 100 at 3cef66f, 72 at cfd3327**, then **four paths at db566b9** in the final
incremental review (submitted 10 November 23:53:05 UTC). The final review has no
new inline findings; **all seven inline threads are resolved**. Submissions are
`COMMENTED`, including owner replies; no `APPROVED` human review is evidenced.
CodeRabbit's docstring-coverage advisory remains (0% versus its 80% threshold,
as recorded in the PR); a successful check does not erase that advisory.

The PR publication record reports broad filters restored byte-for-byte and a
264-text-path final-version audit with no pending versions/scope gaps. This is
attributed publication evidence, not a newly repeated blob audit. Binary fonts,
excluded documents, generated contracts and lockfiles have their stated separate
checks. The same record reports zero known Python vulnerabilities and ten moderate
npm development-dependency advisories; no fresh dependency audit was run here.
Final CI/reviews apply to the PR head, not a claimed post-merge CI run or deployment.

## Software and experiments have different completion criteria

Merged software includes the frozen synthetic selection workflow, explicit
human/automated label provenance, ordered durable case runs, shared admission,
stop-on-unavailable behavior, saved history/report, elapsed-failure timing repair,
and ordinary guided-cloud timeout policy. PR #8 also includes the reviewed feature
module refactor and corrective follow-ups. The recorded normal schema is
**0020_guided_cloud_timeout**; this task does not query or migrate a database.

| Experiment (separate denominators) | Measured / unavailable / unattempted | Reserved measured | Accepted-response p95 | Disposition |
| --- | --- | --- | --- | --- |
| Original ce874a14-bbd0-50c5-b9b6-f7909a8bda8a | 1 exact match / 1 TIMEOUT / 10 | 0/6 | 21,437 ms, one accepted case | insufficient_data; stopped at f02 |
| Repair 3f0f3a7f-99c6-57f7-896b-205f9a54f0db | 5 exact matches / 1 TIMEOUT / 6 | 0/6 | 7,936 ms, five accepted cases | insufficient_data; stopped at f06 |

Sources: [original run](../03-sprints/active/sprint-12.1/RUN_RECORD.md),
[repair evidence](../03-sprints/active/sprint-12.1/REPAIR_FOLLOWUP.md), and
[timeout follow-up](../03-sprints/active/sprint-12.1/TIMEOUT_FOLLOWUP.md).
Both audits checked 12/12 arithmetic labels with **human_reviewed=false**.
Automated provenance is not independent personal review. Do not pool the pilots,
count unavailable attempts as correct abstentions, or use accepted-only p95 as
end-to-end availability evidence. Repair f06 retains **22,037 ms** unavailable
elapsed time with unknown provider outcome/usage; original timing is not backfilled.

**S12.1-A4 remains unmet:** neither experiment produced twelve valid exact matches
and accepted-response p95 at or below 20 seconds. The repair's lower observed p95
does not overcome its incomplete denominator. S12.1-A1/A2/A3/A5/A6 retain their
documented local software/provenance/preservation acceptance; they do not close A4.
The 60-second ordinary guided policy does not change the fixture deadline of
22 seconds or the 20-second gate. No new live completion within 60 seconds is
claimed. Timeout cause remains unresolved; transport events cover only repair
f01/f02, not f03–f06. $0 app charges do not verify external billing.

No genuine outcome qualification, semantic accuracy, model promotion or forecast
serving follows from this evidence. **AT17 remains BLOCKED.** Preserve all stopped
histories and quota/unknown-usage records; no retries, tuning, new experiment,
allowlist expansion or provider changes are authorized by this closeout.

## Readiness and next action

Use the [Sprint 13 readiness plan](../09-planning/SPRINT_13_READINESS_PLAN.md) in
canonical order: PPM-13-001 eligibility/promotion, PPM-13-002 inference history/
feedback, PPM-13-003 dashboards. Planning is complete; implementation still needs
explicit authorization. Disabled-model contracts and fixture checks can be built
after that authorization. Genuine eligibility/promotion remains a separate blocked
gate requiring target-specific evidence, not completion of this numeric pilot.

## Documentation verification — this task

Executed from the repository root on 11 November 2026:

| Check | Result |
| --- | --- |
| `python scripts/check_documentation.py` | PASS: 464 Markdown files, 6,557 local links/anchors, zero missing; catalogue/mapping retain 156 requirements and 36 gaps each |
| `python scripts/check_previous_sprint_docs.py` | PASS: 13 prior sprint packages / 115 required artifacts; unique canonical homes and historical/provider boundaries |
| `python scripts/check_sources.py` | PASS: seven preserved source/prompt SHA-256 hashes match |
| `.venv/Scripts/python.exe -B scripts/documentation_inventory.py --check` | PASS: all three source inventories match; no refresh needed |
| `git -c safe.directory=<repository-root> diff --check` | PASS: no whitespace errors |
| Historical-body comparison against pre-edit copies | PASS: all 15 existing documents retain their complete previous body unchanged |

The initial link check caught one incorrect roadmap heading anchor; it was fixed
and the full link check passed. Git reports its existing LF-to-CRLF checkout
warnings for three files; these are not whitespace-check failures. The final diff
contains only 15 additive status/handoff/index/changelog updates and two new
documents (this closeout and the readiness plan). The pre-existing untracked
`.agents/` remains untouched. Raw pilot receipts, applied migrations, application
code, provider configuration and original source documents were not edited.

No application/backend/browser suite or dependency audit was rerun for these
documentation-only changes. Historical hosted results above are not new local
passes. External URLs and plain-text proposed paths are outside the local link
checker; the cited PR/check/job/review state was separately verified against GitHub.
No unresolved documentation-check failure remains. Open decisions are listed in
the readiness plan; unmet live qualification and AT17 remain explicit.
