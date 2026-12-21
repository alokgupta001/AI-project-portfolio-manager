"""Fictional portfolio records for the explicitly provisioned submission tenant."""

from datetime import date, timedelta
from decimal import ROUND_HALF_UP, Decimal

PLAN_DAY = date(2026, 11, 1)
PORTFOLIOS = (
    (
        "Digital Transformation",
        "Customer and workforce digital services",
        (
            (
                "Enterprise ERP Implementation",
                "active",
                "Amber",
                "Finance and procurement workflows",
            ),
            (
                "Customer Relationship Management",
                "active",
                "Green",
                "Customer records and reporting",
            ),
            ("Employee Services Portal", "completed", "Green", "Employee self-service workflows"),
            ("Digital Document Management", "draft", "Unknown", "Retention and document access"),
        ),
    ),
    (
        "Enterprise Technology Modernization",
        "Cloud platform upgrades and operational resilience",
        (
            ("Cloud Infrastructure Migration", "active", "Red", "Production workload migration"),
            (
                "Infrastructure Cost Optimization",
                "active",
                "Green",
                "Cost allocation and right-sizing",
            ),
            (
                "Mobile Application Modernization",
                "on_hold",
                "Amber",
                "Mobile release and device support",
            ),
            (
                "Enterprise Website Modernization",
                "draft",
                "Unknown",
                "Accessible customer-facing pages",
            ),
        ),
    ),
    (
        "Business Operations and Analytics",
        "Internal reporting, control and automation",
        (
            ("Finance Process Automation", "active", "Amber", "Invoice intake and reconciliation"),
            ("Data Warehouse Modernization", "completed", "Green", "Historical reporting platform"),
            (
                "Enterprise Access Review",
                "active",
                "Green",
                "Internal access reviews and attestations",
            ),
        ),
    ),
)


def plan_date(days):
    return (PLAN_DAY + timedelta(days=days)).isoformat()


async def seed_submission(add, user_id):
    for index, (portfolio_name, description, projects) in enumerate(PORTFOLIOS):
        portfolio = await add(
            "asha", "portfolios", portfolio_name, description=description, owner_id=user_id("asha")
        )
        programs = [
            await add(
                "asha",
                "programs",
                f"{portfolio_name} — {name}",
                portfolio_id=portfolio,
                owner_id=user_id(owner),
            )
            for name, owner in (("Delivery", "priya"), ("Assurance", "ravi"))
        ]
        for actor in ("priya", "ravi", "vera") if index < 2 else ("priya", "ravi"):
            await add(
                "asha",
                "grants",
                f"{portfolio_name} — {actor} portfolio read",
                user_id=user_id(actor),
                portfolio_id=portfolio,
                access="read",
            )
        for actor, dashboards in (
            ("asha", ("Executive", "Risk")),
            ("priya", ("Delivery", "Resource")),
            ("ravi", ("Executive", "Delivery")),
        ):
            for dashboard in dashboards:
                await add(
                    actor,
                    "saved_views",
                    f"{portfolio_name} — {dashboard} ({actor})",
                    user_id=user_id(actor),
                    portfolio_id=portfolio,
                    start_date=plan_date(-56),
                    end_date=plan_date(56),
                    dashboard=dashboard,
                )
        for number, (name, status, health, purpose) in enumerate(projects):
            owner = ("priya", "ravi")[number % 2]
            completed = status == "completed"
            upcoming = status == "draft"
            delayed = health in {"Red", "Amber"}
            slip = 63 if health == "Red" else 28 if health == "Amber" else 0
            start = 14 if upcoming else -56
            finish = -7 if completed else 42
            project = await add(
                "asha",
                "projects",
                name,
                description=f"Fictional demonstration project. Scope: {purpose.lower()}.",
                portfolio_id=portfolio,
                program_id=programs[number % 2],
                owner_id=user_id(owner),
                priority="high" if delayed else "normal",
                category="transformation",
                methodology="hybrid",
                size_band="medium",
                status=status,
                reported_health=health,
                currency="INR",
                ledger_complete=True,
                start_date=plan_date(start),
                target_end_date=plan_date(finish),
                forecast_end_date=plan_date(finish + slip),
                actual_end_date=plan_date(finish) if completed else None,
            )
            await add(
                "asha",
                "grants",
                f"{name} — owner edit",
                user_id=user_id(owner),
                project_id=project,
                access="edit",
            )
            work = []
            tasks = (
                "Confirm scope",
                "Validate requirements",
                "Record dependencies",
                "Prepare configuration",
                "Implement deliverables",
                "Review acceptance evidence",
                "Confirm operational ownership",
                "Prepare stakeholder update",
            )
            for task, action in enumerate(tasks):
                due = start + 7 + task * (4 if completed else 10)
                task_status = (
                    "done"
                    if completed or (not upcoming and task < 2)
                    else "backlog"
                    if upcoming or task >= 5
                    else "in_progress"
                    if task == 4
                    else "ready"
                )
                work.append(
                    await add(
                        "asha",
                        "work_items",
                        f"{name} — {action}",
                        project_id=project,
                        owner_id=user_id(owner),
                        work_type="task",
                        status=task_status,
                        blocked=delayed and task == 4,
                        points=str((2, 3, 5)[task % 3]),
                        start_date=plan_date(start),
                        due_date=plan_date(due),
                        description=f"{action} for {purpose.lower()}.",
                    )
                )
            for label, due, actual in (
                ("Scope approval", start + 5, None if upcoming else start + 5),
                ("Readiness gate", -5 if delayed else finish, finish if completed else None),
            ):
                await add(
                    "asha",
                    "milestones",
                    f"{name} — {label}",
                    project_id=project,
                    due_date=plan_date(due),
                    actual_date=plan_date(actual) if actual is not None else None,
                    critical=label == "Readiness gate",
                )
            if not upcoming:
                for label, task in (("Dependency handover", 2), ("Acceptance sign-off", 5)):
                    await add(
                        "asha",
                        "dependencies",
                        f"{name} — {label}",
                        project_id=project,
                        target_project_id=project,
                        source_work_item_id=work[task - 1],
                        target_work_item_id=work[task],
                    )
            for risk, mitigation, severity in (
                ("Review capacity", "Agree a named deputy for each required review.", 3),
                ("Data handover", "Validate sample records before the handover date.", 4),
            ):
                await add(
                    "asha",
                    "risks",
                    f"{name} — {risk}",
                    project_id=project,
                    owner_id=user_id(owner),
                    severity=severity,
                    likelihood=3 if delayed else 2,
                    mitigation=mitigation,
                    review_on=plan_date(5),
                )
            for label, task in (("Operational review", 2), ("Acceptance evidence", 4)):
                await add(
                    "asha",
                    "blockers",
                    f"{name} — {label}",
                    project_id=project,
                    work_item_id=work[task],
                    owner_id=user_id(owner),
                    status="open" if delayed and task == 4 else "resolved",
                )
            await add(
                "asha",
                "budget_lines",
                f"{name} — approved delivery budget",
                project_id=project,
                amount=str(300000 + number * 75000),
                currency="INR",
            )
            if not upcoming:
                await add(
                    "asha",
                    "expenditures",
                    f"{name} — delivery review costs",
                    project_id=project,
                    amount=str((number + 1) * 24000),
                    currency="INR",
                    spent_on=plan_date(-14),
                )
            for label, narrative in (
                ("Kickoff", f"Approved the fictional scope for {purpose.lower()}."),
                ("Delivery review", "Reviewed workload and assigned the next acceptance checks."),
                (
                    "Management review",
                    "The readiness gate is overdue and acceptance evidence is blocked."
                    if delayed
                    else "The reporting view reflects the current delivery plan.",
                ),
            ):
                await add(
                    "asha",
                    "status_updates",
                    f"{name} — {label}",
                    project_id=project,
                    reported_health=health,
                    description=narrative,
                )


EVIDENCE_VERSION = 2

# Risk profiles drive deterministic baselines, metric plans, allocations and alignments.
# Draft projects are intentionally omitted so two demo projects remain Unknown.
HEALTH_PROFILES = {
    "Customer Relationship Management": ("standard", "2", "0.00", "0.85"),
    "Enterprise Access Review": ("standard", "2", "0.02", "0.80"),
    "Infrastructure Cost Optimization": ("standard", "2", "0.00", "0.85"),
    "Data Warehouse Modernization": ("historical", "4", "0.00", "0.90"),
    "Employee Services Portal": ("historical", "4", "0.00", "0.85"),
    "Enterprise ERP Implementation": ("shared", "5.75", "amber", "0.60"),
    "Finance Process Automation": ("shared", "5.75", "amber", "0.60"),
    "Cloud Infrastructure Migration": ("critical", "8", "red", "0.40"),
    "Mobile Application Modernization": ("critical", "8", "red", "0.40"),
}

POOL_SPECS = (
    ("standard", "Northstar Delivery Pool — Standard"),
    ("historical", "Northstar Delivery Pool — Historical"),
    ("shared", "Northstar Delivery Pool — Shared"),
    ("critical", "Northstar Delivery Pool — Critical"),
)


def _cost_for_profile(budget_total, profile_cost, target_end, forecast_end):
    """Pick a deterministic forecast cost matching the project's actual slip."""
    budget = Decimal(str(budget_total))
    if profile_cost == "amber":
        slip = (
            (date.fromisoformat(forecast_end) - date.fromisoformat(target_end)).days
            if target_end and forecast_end
            else 0
        )
        multiplier = Decimal("1.35") if slip >= 25 else Decimal("1.60")
    elif profile_cost == "red":
        slip = (
            (date.fromisoformat(forecast_end) - date.fromisoformat(target_end)).days
            if target_end and forecast_end
            else 0
        )
        multiplier = Decimal("1.65") if slip >= 50 else Decimal("1.95")
    else:
        multiplier = Decimal("1") + Decimal(profile_cost)
    return str((budget * multiplier).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))


async def _list_all(command, kind, project_id=None):
    rows = []
    offset = 0
    while True:
        query = f"/delivery/{kind}?limit=100&offset={offset}"
        if project_id:
            query += f"&project_id={project_id}"
        page = await command("asha", "GET", query)
        items = page.get("items", [])
        rows.extend(items)
        if len(rows) >= page.get("total", 0) or not items:
            break
        offset += 100
    return rows


async def seed_health_evidence(
    add_raw,
    command,
    *,
    manifest,
    calendar_id,
    goal_id,
    priya_resource_id,
    cop_project_id,
    base_day,
    today_day,
):
    """Idempotently populate missing health evidence without overwriting user edits."""
    pool_start = min(base_day - timedelta(days=90), today_day - timedelta(days=90))
    pool_end = max(base_day + timedelta(days=180), today_day + timedelta(days=90))
    stats = {"created_resources": 0, "created_records": 0, "extended_cop": False}

    pools = {}
    for pool_key, pool_name in POOL_SPECS:
        rid = await add_raw("asha", "resources", pool_name)
        pools[pool_key] = rid
        await add_raw(
            "asha",
            "availability",
            f"{pool_name} — calendar availability (v2)",
            resource_id=rid,
            calendar_id=calendar_id,
            start_date=pool_start.isoformat(),
            end_date=pool_end.isoformat(),
        )
        stats["created_resources"] += 1

    # Extend Customer Onboarding Portal availability/allocation non-overlappingly if v1 ends soon.
    cop_target_end = max(base_day + timedelta(days=90), today_day + timedelta(days=56))
    priya_avail = [
        r
        for r in await _list_all(command, "availability")
        if r["data"].get("resource_id") == priya_resource_id and not r["data"].get("archived")
    ]
    if priya_avail:
        max_avail_end = max(date.fromisoformat(r["data"]["end_date"]) for r in priya_avail)
        if max_avail_end < cop_target_end:
            await add_raw(
                "asha",
                "availability",
                "Priya — extended availability (v2)",
                resource_id=priya_resource_id,
                calendar_id=calendar_id,
                start_date=max_avail_end.isoformat(),
                end_date=cop_target_end.isoformat(),
            )
            stats["extended_cop"] = True
            stats["created_records"] += 1
    cop_project = await command("asha", "GET", f"/delivery/projects/{cop_project_id}")
    cop_archived = bool(cop_project["data"].get("archived"))
    cop_allocs = (
        []
        if cop_archived
        else [
            r
            for r in await _list_all(command, "allocations", cop_project_id)
            if r["data"].get("resource_id") == priya_resource_id and not r["data"].get("archived")
        ]
    )
    if cop_allocs:
        max_alloc_end = max(date.fromisoformat(r["data"]["end_date"]) for r in cop_allocs)
        if max_alloc_end < cop_target_end:
            await add_raw(
                "asha",
                "allocations",
                "Priya — portal extended allocation (v2)",
                resource_id=priya_resource_id,
                project_id=cop_project_id,
                hours_per_day="4",
                start_date=max_alloc_end.isoformat(),
                end_date=cop_target_end.isoformat(),
            )
            stats["created_records"] += 1

    # Match targets strictly by immutable manifest IDs, never mutable project names.
    for name, (pool_key, hours, cost_mode, contribution) in HEALTH_PROFILES.items():
        pid = manifest.get(f"projects:{name}")
        if not pid:
            continue
        project = await command("asha", "GET", f"/delivery/projects/{pid}")
        data = project["data"]
        if data.get("archived"):
            continue
        is_completed = data.get("status") == "completed"
        existing_baselines = await _list_all(command, "baselines", pid)
        existing_plans = await _list_all(command, "metric_plans", pid)
        existing_aligns = await _list_all(command, "alignments", pid)
        existing_allocs = await _list_all(command, "allocations", pid)
        budgets = await _list_all(command, "budget_lines", pid)
        approved_budget = sum(
            (Decimal(str(b["data"]["amount"])) for b in budgets if b["data"].get("approved")),
            Decimal("0"),
        )

        if existing_baselines:
            baseline_id = existing_baselines[0]["id"]
        else:
            baseline_id = await add_raw(
                "asha",
                "baselines",
                f"{name} — approved baseline (v2)",
                project_id=pid,
                description=(
                    "Deterministic demonstration baseline captured without modifying project dates."
                ),
            )
            stats["created_records"] += 1

        if not existing_plans and approved_budget > 0:
            forecast_cost = _cost_for_profile(
                approved_budget,
                cost_mode,
                data.get("target_end_date"),
                data.get("forecast_end_date"),
            )
            await add_raw(
                "asha",
                "metric_plans",
                f"{name} — measurement plan (v2)",
                project_id=pid,
                baseline_id=baseline_id,
                calendar_id=calendar_id,
                forecast_cost=forecast_cost,
            )
            stats["created_records"] += 1

        if not existing_aligns:
            await add_raw(
                "asha",
                "alignments",
                f"{name} — strategic alignment (v2)",
                project_id=pid,
                goal_id=goal_id,
                weight="1",
                contribution=contribution,
            )
            stats["created_records"] += 1

        if not existing_allocs:
            safe_future = (
                date.max
                if today_day > date.max - timedelta(days=56)
                else today_day + timedelta(days=56)
            )
            if is_completed and data.get("actual_end_date"):
                raw_actual_end = date.fromisoformat(data["actual_end_date"])
                alloc_end = (
                    date.max if raw_actual_end == date.max else raw_actual_end + timedelta(days=1)
                )
                alloc_start = date.fromisoformat(data.get("start_date") or data["actual_end_date"])
                if alloc_start >= alloc_end:
                    alloc_start = max(date.min, alloc_end - timedelta(days=1))
            else:
                alloc_start = min(
                    date.fromisoformat(data["start_date"]) if data.get("start_date") else today_day,
                    today_day,
                )
                if data.get("forecast_end_date"):
                    raw_forecast_end = date.fromisoformat(data["forecast_end_date"])
                    target_end = (
                        date.max
                        if raw_forecast_end == date.max
                        else raw_forecast_end + timedelta(days=1)
                    )
                else:
                    target_end = safe_future
                alloc_end = max(target_end, safe_future)
                if alloc_start >= alloc_end:
                    alloc_start = max(date.min, alloc_end - timedelta(days=1))
            await add_raw(
                "asha",
                "allocations",
                f"{name} — pool allocation (v2)",
                resource_id=pools[pool_key],
                project_id=pid,
                hours_per_day=hours,
                start_date=alloc_start.isoformat(),
                end_date=alloc_end.isoformat(),
            )
            stats["created_records"] += 1

    return stats
