"""Read-only project agent. Intent selects a tool; responses come from scoped facts."""

import re
from collections.abc import Awaitable, Callable
from datetime import timedelta
from uuid import UUID
from zoneinfo import ZoneInfo

from fastapi import Request

from ppm_api.modules.ai.schemas import ProjectAnswer, ProjectClaim, ProjectQuestion, ProjectSource
from ppm_api.modules.command.service import snapshot
from ppm_api.modules.delivery import service as delivery
from ppm_api.modules.identity.service import Principal, now
from ppm_api.modules.ml.milestone import estimate


def source(fact: dict) -> ProjectSource:
    return ProjectSource.model_validate({key: fact[key] for key in ("kind", "id", "name")})


def record_source(row: dict) -> ProjectSource:
    return ProjectSource(kind=row["data"].kind, id=row["id"], name=row["data"].name)


def intent(question: str) -> str:
    text = " ".join(re.findall(r"[a-z0-9]+", question.casefold()))
    patterns = (
        ("owner", r"\bwho\b.*\b(owns?|owner|assigned|responsible)\b"),
        ("baseline", r"\b(baseline|finish variance)\b"),
        ("forecast", r"\b(ml|model|prediction|predict|estimate|forecast risk|likelihood)\b"),
        ("health", r"\b(health|healthy|amber|red status|green status)\b"),
        ("history", r"\b(changed|changes|history|since the last|last update)\b"),
        (
            "work",
            r"\b(overdue|late|priority|attention)\b.*\b(tasks?|work items?)\b"
            r"|\b(tasks?|work items?)\b.*\b(overdue|late|first|attention)\b",
        ),
        ("milestone", r"\b(next|upcoming|due)\b.*\b(milestones?|gates?)\b"),
        ("blockers", r"\b(blockers?|blocked|blocking)\b"),
        ("attention", r"\b(attention|at risk|flagged|overdue milestones)\b"),
        (
            "summary",
            r"\b(status update|summarize|summary|briefing|progress update|"
            r"how is|how s|status of|where do we stand)\b",
        ),
    )
    return next((tool for tool, pattern in patterns if re.search(pattern, text)), "")


async def answer(body: ProjectQuestion, request: Request, p: Principal) -> ProjectAnswer:
    today = now().date()
    state = await snapshot(today, today + timedelta(days=1), request, p, project_id=body.project_id)
    project = state["projects"][0]
    today = state["computed_at"].astimezone(ZoneInfo(state["timezone"])).date()
    metrics = {entry["key"]: entry for entry in project["metrics"]}
    critical = metrics["critical"]
    record = source(next(fact for fact in critical["facts"] if fact["kind"] == "projects"))
    rows: dict[str, list[dict]] = {}
    for row in state["records"]:
        rows.setdefault(row["data"].kind, []).append(row)

    def claim(text: str, refs: list[ProjectSource] | None = None) -> ProjectClaim:
        return ProjectClaim(text=text, sources=refs or [record])

    def attention() -> list[ProjectClaim]:
        overdue = sorted(
            (
                row
                for row in rows.get("milestones", [])
                if row["data"].critical
                and not row["data"].actual_date
                and row["data"].due_date < today
            ),
            key=lambda row: (row["data"].due_date, row["data"].name),
        )
        count = len(overdue)
        if not count:
            return [claim("The authorized snapshot shows no overdue critical milestones.")]
        summary = (
            "One critical milestone is overdue and has no actual finish recorded."
            if count == 1
            else f"{count} critical milestones are overdue and have no actual finish recorded."
        )
        if project["reported_health"] == "Green":
            summary += " The reported Green status conflicts with these milestone records."
        gates = " ".join(f"{r['data'].name} was due {r['data'].due_date}." for r in overdue[:5])
        return [claim(f"{summary} {gates}", [record, *map(record_source, overdue[:5])])]

    def health() -> list[ProjectClaim]:
        band = project["computed_health"]
        result = metrics["health"]["value"]
        label = f"Evidence health is {band}."
        if result is not None:
            label = f"Evidence health is {band} at {result:.2f} points."
        breakdown = []
        for key, weight in (("schedule_risk", 40), ("financial_risk", 35), ("capacity_risk", 25)):
            metric = metrics[key]
            value = metric["value"]
            breakdown.append(
                f"{metric['label']} ({weight}%) is {value:.1f} risk points."
                if value is not None
                else f"{metric['label']} is missing. {metric['explanation']}"
            )
        if result is None:
            label += " The calculation requires all three components."
        else:
            label += f" Amber starts at {state['amber']} risk points and Red at {state['red']}."
        return [
            claim(f"{label} {' '.join(breakdown)}"),
            *attention(),
        ]

    def work() -> list[ProjectClaim]:
        priority = {"urgent": 0, "high": 1, "normal": 2, "low": 3}
        overdue = sorted(
            (
                row
                for row in rows.get("work_items", [])
                if row["data"].status != "done"
                and row["data"].due_date is not None
                and row["data"].due_date < today
            ),
            key=lambda r: (
                not r["data"].blocked,
                priority.get(r["data"].priority, 2),
                r["data"].due_date,
                r["data"].name,
            ),
        )
        if not overdue:
            return [
                claim("The project has no open work items with a recorded due date before today.")
            ]
        return [
            claim(
                f"{len(overdue)} open work item(s) are overdue. Suggested order gives blocked "
                "work precedence, then priority and earliest due date."
            ),
            *[
                claim(
                    f"{r['data'].name} was due {r['data'].due_date}. "
                    f"Priority {r['data'].priority or 'unassigned'}. "
                    f"{'Marked blocked.' if r['data'].blocked else 'No blocked flag recorded.'}",
                    [record_source(r)],
                )
                for r in overdue[:5]
            ],
        ]

    def blockers() -> list[ProjectClaim]:
        active = [r for r in rows.get("blockers", []) if r["data"].status == "open"]
        if not active:
            return [claim("No open blocker records are visible for this project.")]
        return [
            claim(
                f"{len(active)} open blocker(s): "
                + "; ".join(r["data"].name for r in active[:5])
                + ".",
                list(map(record_source, active[:5])),
            ),
        ]

    def milestone() -> list[ProjectClaim]:
        upcoming = sorted(
            (
                r
                for r in rows.get("milestones", [])
                if r["data"].due_date >= today and r["data"].actual_date is None
            ),
            key=lambda r: (r["data"].due_date, r["data"].name),
        )
        if not upcoming:
            return [
                claim("No upcoming unfinished milestone with a recorded due date."),
                *attention(),
            ]
        next_gate = upcoming[0]
        recorded = [
            claim(
                f"The next milestone is {next_gate['data'].name}, "
                f"due {next_gate['data'].due_date}.",
                [record_source(next_gate)],
            ),
            *blockers(),
        ]
        recorded.append(
            claim(
                "Suggested action: check milestone dependencies with the project owner. "
                "The blockers listed here are tracked at project level; the impact on this "
                "milestone is unconfirmed."
            )
        )
        return recorded

    def forecast() -> list[ProjectClaim]:
        result = estimate(state)
        if result["status"] != "available":
            return [claim(result["reason"])]
        inputs = result["features"]
        return [
            claim(
                f"The model trained on fictional data estimates a {result['probability']:.0%} "
                "chance of missing "
                f"{result['milestone_name']} (due {result['due_date']}). "
                f"Generated {result['generated_at']:%Y-%m-%d %H:%M UTC}. "
                f"The project has {inputs['overdue_work']} overdue and "
                f"{inputs['blocked_work']} blocked open work items. "
                "The model was evaluated on fictional projects only.",
                [
                    ProjectSource(
                        kind="milestones", id=result["milestone_id"], name=result["milestone_name"]
                    )
                ],
            )
        ]

    def summary() -> list[ProjectClaim]:
        items = rows.get("work_items", [])
        open_count = sum(r["data"].status != "done" for r in items)
        return [
            claim(
                f"{project['name']} has {open_count} open work item(s) out of {len(items)}. "
                f"Evidence health is {project['computed_health']}. "
                f"Reported health is {project['reported_health']}."
            ),
            *attention(),
            *milestone()[:1],
        ]

    def history() -> list[ProjectClaim]:
        updates = sorted(
            rows.get("status_updates", []), key=lambda r: r["updated_at"], reverse=True
        )
        if not updates:
            return [
                claim(
                    "There are no recorded status updates. "
                    "Project history can show edits and saved baselines."
                )
            ]
        latest = updates[0]
        data = latest["data"]
        updated_date = latest["updated_at"].astimezone(ZoneInfo(state["timezone"])).date()
        result = [
            claim(
                f"The latest recorded status update is {data.name}. "
                f"It reported {data.reported_health}. "
                f"It was saved {updated_date}.",
                [record_source(latest)],
            )
        ]
        if data.description:
            result.append(claim(f"Recorded note: {data.description}", [record_source(latest)]))
        edits = sorted(
            (
                row
                for kind in ("work_items", "milestones", "blockers")
                for row in rows.get(kind, [])
                if row["updated_at"] > latest["updated_at"]
            ),
            key=lambda row: (row["updated_at"], row["id"]),
            reverse=True,
        )
        if edits:
            names = ", ".join(row["data"].name for row in edits[:5])
            result.append(
                claim(
                    f"{len(edits)} work item, milestone or blocker records were saved since "
                    f"that update. Most recent: {names}. Their History actions show field changes.",
                    list(map(record_source, edits[:5])),
                )
            )
        else:
            result.append(
                claim("No current work item, milestone or blocker was saved after that update.")
            )
        return result

    async def baseline() -> list[ProjectClaim]:
        variance = metrics["variance"]
        refs = [
            source(f)
            for f in variance["facts"]
            if f["kind"] in {"projects", "baselines", "metric_plans"}
        ]
        value = variance["value"]
        if value is None:
            return [
                claim(
                    "Finish variance is unknown. Freeze a baseline, link the working calendar "
                    "and record a forecast or actual finish.",
                    refs,
                )
            ]
        baseline_id = next(ref.id for ref in refs if ref.kind == "baselines")
        saved = await delivery.get(p, "baselines", baseline_id, True)
        live = await delivery.get(p, "projects", body.project_id, True)
        planned = saved["snapshot"]["project"]["target_end_date"]
        completed = live["status"] == "completed"
        finish = live["actual_end_date"] if completed else live["forecast_end_date"]
        name = "Actual finish" if completed else "Current forecast finish"
        if value == 0:
            difference = "Finish variance is 0 working days."
        else:
            direction = "later" if value > 0 else "earlier"
            days = "working day" if abs(value) == 1 else "working days"
            difference = f"The finish is {abs(value)} {days} {direction} than planned."
        return [
            claim(
                f"The frozen baseline finish was {planned}. {name} is {finish}. {difference}", refs
            )
        ]

    async def owner() -> list[ProjectClaim]:
        items = rows.get("work_items", [])
        question = body.question.casefold()
        reference = re.search(
            r"\b(?:this|that|the previous|the same)\s+(?:task|work item|one)\b", question
        )
        matched = [
            r
            for r in items
            if re.search(rf"(?<!\w){re.escape(r['data'].name.casefold())}(?!\w)", question)
        ]
        if reference or not matched:
            matched = [r for r in items if r["id"] == body.work_item_id]
        if len(matched) != 1:
            return [
                claim(
                    "Name the task or ask for overdue tasks first. "
                    "The referenced task must be in this project."
                )
            ]
        row = matched[0]
        user = await delivery.person_name(p, row["data"].owner_id)
        return [
            claim(
                f"{row['data'].name} is assigned to {user}."
                if user
                else f"No active owner is recorded for {row['data'].name}.",
                [record_source(row)],
            )
        ]

    selected = intent(body.question)
    sync_tools: dict[str, Callable[[], list[ProjectClaim]]] = dict(
        attention=attention,
        health=health,
        work=work,
        blockers=blockers,
        milestone=milestone,
        forecast=forecast,
        summary=summary,
        history=history,
    )
    async_tools: dict[str, Callable[[], Awaitable[list[ProjectClaim]]]] = dict(
        baseline=baseline,
        owner=owner,
    )
    claims = []
    if selected in sync_tools:
        claims = sync_tools[selected]()
    elif selected in async_tools:
        claims = await async_tools[selected]()
    focus: UUID | None = next(
        (ref.id for statement in claims for ref in statement.sources if ref.kind == "work_items"),
        None,
    )
    return ProjectAnswer(
        status="supported" if claims else "unsupported",
        project_id=body.project_id,
        project_name=project["name"],
        claims=claims,
        work_item_id=focus,
    )
