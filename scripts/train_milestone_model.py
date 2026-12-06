"""Fit and evaluate the checked-in capstone milestone model on fictional snapshots."""

import argparse
import random
from datetime import date, timedelta
from math import exp
from pathlib import Path

from ppm_api.modules.ml.milestone import FEATURES, MODEL, VERSION, MilestoneModel, feature_values
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import brier_score_loss

SEED = 20261206


def dataset() -> tuple[list, list]:
    randomizer = random.Random(SEED)
    features, labels = [], []
    for index in range(400):
        # One observation per fictional project. The last 100 projects arrive later.
        as_of = date(2024, 1, 1) + timedelta(days=index * 2)
        due = as_of + timedelta(days=randomizer.randint(0, 30))
        critical = randomizer.random() < 0.6
        work = [
            (
                randomizer.random() < 0.55,
                randomizer.random() < 0.28,
                as_of + timedelta(days=randomizer.randint(-12, 21)),
            )
            for _ in range(randomizer.randint(3, 12))
        ]
        row = feature_values(as_of, due, critical, work)
        remaining = sum(not done for done, _, _ in work)
        # Hidden execution variability affects the eventual date. The model sees
        # only the snapshot, never the randomized finish or the after-due label.
        completion_days = (
            5
            + 1.2 * remaining
            + 2.5 * row["overdue_work"]
            + 3 * row["blocked_work"]
            + 2 * critical
            + randomizer.lognormvariate(0.1, 1.1)
        )
        finish = as_of + timedelta(days=max(0, round(completion_days + randomizer.gauss(0, 7))))
        features.append([row[key] for key in FEATURES])
        labels.append(int(finish > due))
    return features, labels


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=MODEL)
    args = parser.parse_args()
    x, y = dataset()
    # Hold out the final 100; leave a 100-day gap after the training snapshots
    # so the due date and binary outcome are observable before holdout starts.
    train_x, train_y = x[:250], y[:250]
    test_x, test_y = x[300:], y[300:]
    model = LogisticRegression(max_iter=1000, solver="lbfgs").fit(train_x, train_y)
    baseline = sum(train_y) / len(train_y)
    weights = tuple(round(float(v), 10) for v in model.coef_[0])
    intercept = round(float(model.intercept_[0]), 10)
    predictions = [
        1 / (1 + exp(-(intercept + sum(a * b for a, b in zip(weights, row, strict=True)))))
        for row in test_x
    ]
    artifact = MilestoneModel(
        version=VERSION,
        feature_order=FEATURES,
        coefficients=weights,
        intercept=intercept,
        train_size=len(train_y),
        test_size=len(test_y),
        model_brier=round(float(brier_score_loss(test_y, predictions)), 6),
        baseline_brier=round(float(brier_score_loss(test_y, [baseline] * len(test_y))), 6),
    )
    report = artifact.model_dump_json(indent=2) + "\n"
    args.output.write_text(report, encoding="utf-8", newline="\n")
    print(report, end="")


if __name__ == "__main__":
    main()
