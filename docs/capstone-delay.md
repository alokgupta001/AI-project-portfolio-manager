# Capstone model cards

## Milestone miss forecast

The project detail forecasts whether the **next unfinished milestone due within
30 calendar days** misses its due date. Inference reads the authorized current
snapshot in the organization’s timezone. The inputs are days until due,
overdue open work count, blocked open work count, completion fraction and the
milestone’s critical flag. Work counts describe the project as a whole. They
do not establish that one task causes a specific milestone delay.

The deterministic generator (seed 20261206) produces **400 fictional projects**
with one dated snapshot per project. It simulates completion after the
snapshot, then labels a miss when completion falls after the known due date.
Logistic regression fits the earliest 250 projects. The next 50 are excluded
to leave a 100-day gap after the last training observation so due dates and
labels fall before the held-out window. The final 100 projects are held out.
A constant estimate uses only the training-set miss rate. No project or
post-snapshot input is shared across the fit and the held-out evaluation.

| Model | Held-out Brier loss |
| --- | ---: |
| Logistic regression | 0.140385 |
| Training miss rate | 0.239616 |

This experiment verifies the forecasting pipeline against the simulated
outcomes. Real-world calibration and accuracy have not been measured. The
fixture’s simulated duration depends in part on observable delivery inputs,
so this result should not be treated as real delivery validation.

```powershell
python scripts/capstone.py model
```

The command runs the generator and fit in the locked backend image, prints the
coefficients and evaluation, and writes its comparison artifact inside the
temporary container. The app uses the checked-in fit when a project briefing
is requested. It reports missing inputs or a missing model explicitly. See
the [capstone runbook](capstone.md) for the UI and refresh behavior.

## Historical project-delay experiment

**Purpose** · Reproducible CPU experiment on the existing CC0-1.0 synthetic
fixture with seed 12. The 90 observations each represent one fictional project.
The Customer Onboarding Portal has no as-of prediction in this experiment.

**Target** · Calendar days after committed finish, floored at zero. The forecast
date is the observation timestamp. The committed finish is known by that time.
The 30-day horizon requires the completion to occur within 30 days of observation,
with the label available by the split boundary.

**Available at forecast time** · Velocity in team points for the fixture period,
bug count, change in scope item count, spend ratio, dependency count and allocation
percentage. Actual finish, delay and label-availability date are outcome facts.
Allocation was missing for 5 training, 4 validation and 4 held-out observations.
Training medians, missingness indicators and scaling were fit on training only.

## Evaluation

| Split | Forecast observations (UTC) | Exclusive forecast boundary | Projects |
| --- | --- | --- | ---: |
| Training | January 1–28, 2025 | March 1, 2025 | 30 |
| Validation | May 1–28, 2025 | July 1, 2025 | 30 |
| Held-out | September 1–28, 2025 | December 31, 2025 | 30 |

No projects overlap across splits. There were zero exclusions for this fixture.
Observations at or after cutoff are outside the cohort. A within-cohort project
with observations across splits is purged. The dataset excludes outcomes with
missing, late or incompatible labels and observations whose horizon crosses a
split boundary. Such exclusions can bias an evaluation on operational data.

| Candidate | Validation MAE (days) | Held-out MAE (days) |
| --- | ---: | ---: |
| Training mean (selected) | 3.6044 | 3.1667 |
| Ridge, alpha 1 | 3.7774 | 3.4375 |

Selection used the lower validation MAE. Held-out scoring followed selection.
The constant baseline won by 0.2708 days on the held-out sample. The fixture
draws days to completion independently of the predictive features, so these
results cannot establish accuracy on real projects.

## One model error

The predeclared example is the earliest held-out forecast, with fixture order
breaking a tie. The separate historical case `fixture-084` was forecast on
September 1, 2025. Ridge predicted **3.10 days** of delay and the training mean
predicted **3.93 days**. The project finished **11 days** late, and its label
became available September 20. Ridge underestimated by **7.90 days**.

The inputs showed five bugs, zero dependencies, and a two-item reduction in
scope. Allocation was unknown and was imputed from the training set with a
missingness indicator. The fixture's independently drawn finish time was
unavailable to the model and the observed inputs did not explain the delay.

The browser's **Try the trained model** panel reads the authorized saved
artifact and applies the train-fitted median imputation, missing indicators,
scaling, Ridge coefficients and intercept in the browser. The original bug
count reproduces the saved 3.10-day prediction. Other counts are synthetic
scenarios with the remaining features fixed. This exercise uses the same saved
fit and adds no measured outcomes or production inference endpoint.

## Reproduce

With the disposable capstone stack running, run `python scripts/capstone.py
experiment` from the capstone worktree. The command saves the machine-readable
report with the source-history and cohort hashes, pipeline code hash, settings
hash, seed, library versions, dates, candidate scores and predictions. Open the
printed run link as Asha Admin, or choose **Inspect delay research** from the
project. Promotion and serving are outside this experiment.
