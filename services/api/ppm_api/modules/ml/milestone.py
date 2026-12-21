"""Versioned milestone estimates over the current, authorized delivery snapshot."""

from datetime import date, timedelta
from math import exp, isfinite
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo

from pydantic import BaseModel, Field

MODEL = Path(__file__).with_name("milestone_model.json")
VERSION = "milestone-miss-demo-v1"
FEATURES = ("days_remaining", "overdue_work", "blocked_work", "completion_fraction", "critical")
HORIZON = 30


class MilestoneModel(BaseModel):
    version: str
    feature_order: tuple[str, ...]
    coefficients: tuple[float, ...]
    intercept: float
    train_size: int = Field(gt=0)
    test_size: int = Field(gt=0)
    model_brier: float = Field(ge=0, le=1)
    baseline_brier: float = Field(ge=0, le=1)

    def probability(self, features: dict) -> float:
        score = self.intercept + sum(
            weight * features[key]
            for key, weight in zip(self.feature_order, self.coefficients, strict=True)
        )
        return 1 / (1 + exp(-max(-50, min(50, score))))


def estimate(
    state: dict, model_path: Path = MODEL, *, project_status: str | None = None
) -> dict[str, Any]:
    stamp = state["computed_at"]
    today = stamp.astimezone(ZoneInfo(state["timezone"])).date()
    records = state["records"]
    open_milestones = [
        row
        for row in records
        if row["data"].kind == "milestones" and row["data"].actual_date is None
    ]
    milestones = [
        row
        for row in open_milestones
        if today <= row["data"].due_date <= today + timedelta(days=HORIZON)
    ]
    if not milestones:
        if project_status == "completed":
            reason = (
                "This project is completed with no upcoming unfinished milestone due "
                "within 30 days."
            )
        elif any(row["data"].due_date < today for row in open_milestones):
            reason = (
                "Open milestones are already overdue; milestone forecasts cover "
                "unfinished milestones due in 0 to 30 days."
            )
        elif any(row["data"].due_date > today + timedelta(days=HORIZON) for row in open_milestones):
            reason = (
                "The next unfinished milestone is more than 30 days away; "
                "milestone forecasts cover 0 to 30 days."
            )
        else:
            reason = "Add an unfinished milestone due within 30 days."
        return dict(status="insufficient", reason=reason)
    gate = min(milestones, key=lambda row: (row["data"].due_date, row["data"].name, row["id"]))
    work = [row["data"] for row in records if row["data"].kind == "work_items"]
    if not work:
        return dict(status="insufficient", reason="Add dated work items with current statuses.")
    if any(item.due_date is None and item.status != "done" for item in work):
        return dict(status="insufficient", reason="Set a due date on every open work item.")
    features = feature_values(
        today,
        gate["data"].due_date,
        gate["data"].critical,
        [(item.status == "done", item.blocked, item.due_date) for item in work],
    )
    try:
        model = MilestoneModel.model_validate_json(model_path.read_text(encoding="utf-8"))
        if (
            model.version != VERSION
            or model.feature_order != FEATURES
            or len(model.coefficients) != len(FEATURES)
            or not all(isfinite(v) for v in (*model.coefficients, model.intercept))
        ):
            raise ValueError("Unexpected milestone model")
    except (OSError, ValueError):
        return dict(status="unavailable", reason="The saved milestone model is unavailable.")
    return dict(
        status="available",
        generated_at=stamp,
        milestone_id=gate["id"],
        milestone_name=gate["data"].name,
        due_date=gate["data"].due_date,
        probability=model.probability(features),
        features=features,
        model_version=model.version,
        model_brier=model.model_brier,
        baseline_brier=model.baseline_brier,
        train_size=model.train_size,
        test_size=model.test_size,
    )


def feature_values(
    today: date, due: date, critical: bool, work: list[tuple[bool, bool, date | None]]
) -> dict[str, float]:
    return dict(
        days_remaining=(due - today).days,
        overdue_work=sum(
            not done and date_ is not None and date_ < today for done, _, date_ in work
        ),
        blocked_work=sum(not done and blocked for done, blocked, _ in work),
        completion_fraction=sum(done for done, _, _ in work) / len(work),
        critical=int(critical),
    )
