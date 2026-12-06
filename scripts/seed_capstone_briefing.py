"""Add current fictional staffing and a dated pilot gate to the reserved demo."""

from datetime import date, timedelta
from zoneinfo import ZoneInfo

from ppm_api.modules.identity.service import now

GATE = "Pilot readiness review"


async def seed_briefing(add, manifest):
    project = manifest["projects:Customer Onboarding Portal"]
    resource = manifest["resources:Priya delivery capacity"]
    calendar = manifest["calendars:India weekday calendar — v1"]
    today = now().astimezone(ZoneInfo("Asia/Kolkata")).date()
    # Keep the original historical records; current planning starts after they end.
    start = max(today, date(2026, 11, 7))
    dates = {"start_date": start.isoformat(), "end_date": (start + timedelta(days=366)).isoformat()}
    await add(
        "asha",
        "availability",
        "Priya — capstone pilot availability",
        resource_id=resource,
        calendar_id=calendar,
        **dates,
    )
    await add(
        "asha",
        "allocations",
        "Priya — capstone pilot allocation",
        resource_id=resource,
        project_id=project,
        hours_per_day="4",
        **dates,
    )
    await add(
        "asha",
        "milestones",
        GATE,
        project_id=project,
        due_date=(today + timedelta(days=14)).isoformat(),
        critical=True,
        description="Fictional follow-on pilot gate for the guided capstone.",
    )
