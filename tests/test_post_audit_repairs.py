"""Regression checks for post-audit repairs (A01, A02b, A05, seed calibration)."""

import sys
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from pathlib import Path
from types import SimpleNamespace

import pytest
from ppm_api.modules.ml.milestone import estimate
from test_delivery import change, create, setup
from test_identity import identity as identity

ROOT = Path(__file__).resolve().parents[1]
SCRIPTS = ROOT / "scripts"
if str(SCRIPTS) not in sys.path:
    sys.path.insert(0, str(SCRIPTS))


def _state(milestones, *, today=date(2026, 12, 22)):
    return {
        "computed_at": datetime(today.year, today.month, today.day, 6, 0, tzinfo=UTC),
        "timezone": "Asia/Kolkata",
        "records": [
            {
                "id": f"m-{i}",
                "data": SimpleNamespace(
                    kind="milestones",
                    name=name,
                    due_date=due,
                    actual_date=actual,
                    critical=True,
                ),
            }
            for i, (name, due, actual) in enumerate(milestones)
        ],
    }


def test_a02b_milestone_insufficient_reasons_are_context_specific():
    completed = estimate(
        _state([("Release", date(2026, 12, 14), date(2026, 12, 14))]),
        project_status="completed",
    )
    assert completed["status"] == "insufficient"
    assert "completed" in completed["reason"].lower()

    overdue = estimate(_state([("Readiness gate", date(2026, 12, 16), None)]))
    assert overdue["status"] == "insufficient"
    assert "overdue" in overdue["reason"].lower()

    future = estimate(_state([("Long-term gate", date(2027, 2, 1), None)]))
    assert future["status"] == "insufficient"
    assert "30 days away" in future["reason"].lower()

    empty = estimate(_state([]))
    assert empty["status"] == "insufficient"
    assert "Add an unfinished milestone" in empty["reason"]


def test_a05_single_container_isolates_web_process():
    dockerfile_path = ROOT / "infra" / "submission.Dockerfile"
    entrypoint_path = ROOT / "infra" / "submission-entrypoint.sh"
    if not dockerfile_path.exists() or not entrypoint_path.exists():
        pytest.skip("infra/ files are not copied into the backend test image")
    dockerfile = dockerfile_path.read_text(encoding="utf-8")
    entrypoint = entrypoint_path.read_text(encoding="utf-8")
    assert "useradd --uid 10002 --no-create-home --shell /usr/sbin/nologin ppmweb" in dockerfile
    assert "chown -R ppmweb:ppmweb /app/apps/web/.next" in dockerfile
    assert "gosu ppmweb env -i" in entrypoint
    web_launch = entrypoint.split("gosu ppmweb env -i", 1)[1].split("application_pids", 1)[0]
    assert "PPM_DATABASE_URL" not in web_launch
    assert "PPM_JWT_SECRET" not in web_launch
    assert "PPM_STORAGE_ROOT" not in web_launch
    assert "PPM_REDIS_URL" not in web_launch
    assert "API_ORIGIN=" in web_launch
    assert "PPM_WEB_ORIGIN=" in web_launch


def test_a01_seed_profile_cost_calibration():
    from seed_submission_portfolio import _cost_for_profile

    assert _cost_for_profile(Decimal("300000"), "0.00", "2027-02-01", "2027-02-01") == "300000.00"
    assert _cost_for_profile(Decimal("300000"), "0.02", "2027-02-01", "2027-02-01") == "306000.00"
    assert _cost_for_profile(Decimal("300000"), "amber", "2027-02-01", "2027-03-01") == "405000.00"
    assert _cost_for_profile(Decimal("300000"), "amber", "2027-02-01", "2027-02-15") == "480000.00"
    assert _cost_for_profile(Decimal("300000"), "red", "2027-02-01", "2027-04-05") == "495000.00"
    assert _cost_for_profile(Decimal("300000"), "red", "2027-02-01", "2027-02-15") == "585000.00"


@pytest.mark.integration
async def test_a01_completed_project_uses_closing_window_capacity(identity):
    c, _app, _owner, _ids, _emails, _portfolio, project = await setup(identity)
    pid = project["id"]
    start = date(2026, 9, 1)
    finish = date(2026, 10, 15)
    active = await change(c, project, status="active")
    assert active.status_code == 200, active.text
    completed = await change(
        c,
        active.json(),
        status="completed",
        start_date=start.isoformat(),
        target_end_date=finish.isoformat(),
        forecast_end_date=finish.isoformat(),
        actual_end_date=finish.isoformat(),
        reported_health="Green",
    )
    assert completed.status_code == 200, completed.text
    project = completed.json()
    base = await create(c, "baselines", project_id=pid, description="Frozen baseline")
    cal = await create(
        c,
        "calendars",
        timezone="Asia/Kolkata",
        monday="8",
        tuesday="8",
        wednesday="8",
        thursday="8",
        friday="8",
        saturday="0",
        sunday="0",
        holidays="",
    )
    await create(c, "budget_lines", project_id=pid, amount="200000", currency="INR", approved=True)
    await create(
        c,
        "metric_plans",
        project_id=pid,
        baseline_id=base["id"],
        calendar_id=cal["id"],
        forecast_cost="200000",
    )

    # Without closing allocation, a completed project stays Unknown with closing explanation.
    missing = (await c.get(f"/api/v1/command/projects/{pid}/briefing")).json()
    assert missing["project"]["computed_health"] == "Unknown"
    missing_cap = next(m for m in missing["project"]["metrics"] if m["key"] == "capacity_risk")
    assert missing_cap["value"] is None
    assert "closing window" in missing_cap["explanation"]
    assert "completed" in missing["forecast"]["reason"].lower()

    # Adding historical closing-window evidence (no future staffing) computes Green.
    r = await create(c, "resources")
    await create(
        c,
        "availability",
        resource_id=r["id"],
        calendar_id=cal["id"],
        start_date=start.isoformat(),
        end_date=(finish + timedelta(days=1)).isoformat(),
    )
    await create(
        c,
        "allocations",
        resource_id=r["id"],
        project_id=pid,
        hours_per_day="4",
        start_date=start.isoformat(),
        end_date=(finish + timedelta(days=1)).isoformat(),
    )
    done = (await c.get(f"/api/v1/command/projects/{pid}/briefing")).json()
    assert done["project"]["computed_health"] == "Green"
    done_cap = next(m for m in done["project"]["metrics"] if m["key"] == "capacity_risk")
    assert Decimal(done_cap["value"]) == 0
    assert "closing window" in done_cap["explanation"]
