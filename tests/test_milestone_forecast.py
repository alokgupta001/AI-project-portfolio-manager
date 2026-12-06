from datetime import UTC, date, datetime, timedelta
from uuid import uuid4

from ppm_api.modules.delivery.schemas import MilestoneInput, WorkInput
from ppm_api.modules.ml.milestone import estimate


def test_model_is_abstaining_until_inputs_are_complete(tmp_path):
    stamp = datetime(2026, 12, 6, 8, tzinfo=UTC)
    project = uuid4()
    milestone = MilestoneInput(
        name="Pilot review", project_id=project, due_date=date(2026, 12, 20), critical=True
    )
    task = WorkInput(name="Acceptance test", project_id=project, blocked=True)
    state = dict(
        computed_at=stamp,
        timezone="Asia/Kolkata",
        records=[dict(id=uuid4(), data=milestone), dict(id=uuid4(), data=task)],
    )
    incomplete = estimate(state)
    assert incomplete == dict(
        status="insufficient", reason="Set a due date on every open work item."
    )
    task.due_date = date(2026, 12, 5)
    assert estimate(state, tmp_path / "absent.json")["status"] == "unavailable"
    open_result = estimate(state)
    assert open_result["status"] == "available"
    assert open_result["features"]["overdue_work"] == 1
    assert open_result["generated_at"] == stamp
    assert open_result["model_brier"] < open_result["baseline_brier"]
    task.status = "done"
    done_result = estimate(state)
    assert done_result["features"]["overdue_work"] == 0
    assert done_result["probability"] < open_result["probability"]
    milestone.actual_date = date(2026, 12, 7)
    assert estimate(state)["status"] == "insufficient"


def test_inclusive_horizon_and_next_eligible_record_use_organization_date():
    stamp = datetime(2026, 12, 5, 20, tzinfo=UTC)
    today = date(2026, 12, 6)
    project = uuid4()
    work = WorkInput(name="Review output", project_id=project, due_date=today)
    first = MilestoneInput(name="First gate", project_id=project, due_date=today)
    boundary = MilestoneInput(
        name="Last eligible gate", project_id=project, due_date=today + timedelta(days=30)
    )
    outside = MilestoneInput(
        name="Outside horizon", project_id=project, due_date=today + timedelta(days=31)
    )
    state = dict(
        computed_at=stamp,
        timezone="Asia/Kolkata",
        records=[dict(id=uuid4(), data=item) for item in (work, outside, boundary, first)],
    )
    assert estimate(state)["milestone_name"] == first.name
    first.actual_date = today
    assert estimate(state)["milestone_name"] == boundary.name
    assert estimate(state)["features"]["days_remaining"] == 30
    boundary.actual_date = today
    assert estimate(state)["status"] == "insufficient"
