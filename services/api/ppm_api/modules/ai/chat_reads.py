"""Bounded, project-authorized reads for the assistant's tool plan."""

import re
from datetime import date
from typing import Literal
from uuid import UUID
from zoneinfo import ZoneInfo

from fastapi import Request
from pydantic import Field

from ppm_api.errors import DomainError
from ppm_api.modules.ai.chat_schemas import ChatForecast, ChatSource
from ppm_api.modules.command.service import project_briefing
from ppm_api.modules.delivery import service as delivery
from ppm_api.modules.delivery.schemas import Input
from ppm_api.modules.documents import queries as documents
from ppm_api.modules.documents.schemas import Strict
from ppm_api.modules.identity.service import Principal, now
from ppm_api.shared.record_schemas import Kind


class Tool(Strict):
    name: Literal[
        "projects",
        "upcoming",
        "overview",
        "health",
        "milestones",
        "tasks",
        "blockers",
        "finance",
        "staffing",
        "history",
        "forecast",
        "documents",
    ]
    project: str = Field(default="", max_length=100)
    query: str = Field(default="", max_length=100)
    open_only: bool = False


RECORDS: dict[str, tuple[Kind, ...]] = {
    "milestones": ("milestones",),
    "tasks": ("work_items",),
    "blockers": ("blockers",),
    "finance": ("budget_lines", "expenditures"),
    "staffing": ("allocations",),
    "history": ("status_updates", "baselines"),
}
FIELDS = (
    "status",
    "priority",
    "reported_health",
    "start_date",
    "target_end_date",
    "forecast_end_date",
    "actual_end_date",
    "due_date",
    "actual_date",
    "critical",
    "blocked",
    "owner_id",
    "amount",
    "currency",
    "approved",
    "spent_on",
    "end_date",
    "hours_per_day",
    "work_item_id",
    "resource_id",
    "description",
)


class Reads:
    def __init__(self, request: Request, p: Principal, scope: UUID | None) -> None:
        self.request, self.p, self.scope = request, p, scope
        self.sources: list[ChatSource] = []
        self.forecasts: list[ChatForecast] = []
        self.briefings: dict[UUID, dict] = {}

    def source(
        self,
        kind: Kind | Literal["document_citation"],
        pid: UUID,
        id_: UUID,
        name: str,
        document_id: UUID | None = None,
    ) -> int:
        value = ChatSource(kind=kind, project_id=pid, id=id_, name=name, document_id=document_id)
        if value not in self.sources:
            self.sources.append(value)
        return self.sources.index(value) + 1

    async def record(self, pid: UUID, row: dict) -> dict:
        data = row["data"].model_dump(mode="json")
        name = data["name"]
        fields = {k: data[k] for k in FIELDS if k in data}
        if data.get("owner_id"):
            fields["owner"] = await delivery.person_name(self.p, UUID(data["owner_id"]))
        elif "owner_id" in data:
            fields["owner"] = None
        if data.get("resource_id"):
            try:
                resource = await delivery.get(self.p, "resources", UUID(data["resource_id"]))
                fields["resource"] = resource["name"]
            except DomainError as exc:
                if exc.status_code != 404:
                    raise
        for key in ("owner_id", "resource_id", "work_item_id"):
            fields.pop(key, None)
        if isinstance(fields.get("description"), str):
            fields["description"] = fields["description"][:220]
        return dict(ref=self.source(data["kind"], pid, row["id"], name), name=name, **fields)

    async def mentioned_tasks(self, project_id: UUID, question: str) -> list[dict]:
        """Resolve exact names with the same scoped work-item listing as the project page."""
        page = await delivery.listing("work_items", self.p, project_id=project_id, limit=100)
        matches = [
            row
            for row in page["items"]
            if len(row["data"].name) >= 3
            and re.search(r"(?<!\w)" + re.escape(row["data"].name) + r"(?!\w)", question, re.I)
        ]
        return [await self.record(project_id, row) for row in matches[:5]]

    async def for_project(self, tool: Tool) -> UUID | dict:
        if self.scope:
            if tool.project:
                selected = await delivery.get(self.p, "projects", self.scope, True)
                if tool.project.casefold() not in selected["name"].casefold():
                    return {
                        "clarification": "Switch to Workspace to ask about a different project."
                    }
            return self.scope
        if not tool.project:
            return {"clarification": "Which project should I look at?"}
        result = await delivery.listing("projects", self.p, q=tool.project, limit=12)
        rows = result["items"]
        exact = [r for r in rows if r["data"].name.casefold() == tool.project.casefold()]
        if len(exact) == 1 and result["total"] <= len(rows):
            return exact[0]["id"]
        if len(rows) == result["total"] == 1:
            return rows[0]["id"]
        return {
            "clarification": "No matching accessible project." if not rows else "Which project?",
            "options": [row["data"].name for row in rows],
        }

    async def upcoming(self) -> dict:
        settings = (await delivery.listing("settings", self.p, limit=1))["items"]
        if not settings:
            return {"limitation": "The organization does not have a delivery timezone."}
        today = now().astimezone(ZoneInfo(settings[0]["data"].timezone)).date()
        projects = await delivery.listing("projects", self.p, limit=24)
        candidates: list[tuple[date, dict, dict]] = []
        truncated = projects["total"] > len(projects["items"])
        for project in projects["items"]:
            pid = project["id"]
            page = await delivery.listing("milestones", self.p, project_id=pid, limit=100)
            rows = [
                r
                for r in page["items"]
                if r["data"].actual_date is None and r["data"].due_date >= today
            ]
            if rows:
                earliest = min(row["data"].due_date for row in rows)
                candidates.extend(
                    (earliest, project, row) for row in rows if row["data"].due_date == earliest
                )
            truncated |= page["total"] > len(page["items"])
        candidates.sort(key=lambda entry: (entry[0], entry[1]["data"].name, entry[2]["data"].name))
        return {
            "as_of": today.isoformat(),
            "upcoming": [
                (await self.record(project["id"], row)) | {"project": project["data"].name}
                for _, project, row in candidates[:6]
            ],
            "partial_coverage": truncated,
            "projects_checked": len(projects["items"]),
        }

    async def run(self, tool: Tool) -> dict:
        if tool.name == "projects":
            if self.scope:
                row = await delivery.detail("projects", self.scope, self.p)
                rows = [row]
                total = 1
            else:
                page = await delivery.listing("projects", self.p, q=tool.query, limit=12)
                rows, total = page["items"], page["total"]
            return {"projects": [await self.record(r["id"], r) for r in rows], "total": total}
        if tool.name == "upcoming" and not self.scope:
            return await self.upcoming()
        pid = await self.for_project(tool)
        if isinstance(pid, dict):
            return pid
        row = await delivery.detail("projects", pid, self.p)
        name = row["data"].name
        if tool.name in {"health", "forecast"}:
            if pid not in self.briefings:
                self.briefings[pid] = await project_briefing(pid, self.request, self.p)
            briefing = self.briefings[pid]
            if tool.name == "forecast":
                forecast = briefing["forecast"]
                if not any(item.project_id == pid for item in self.forecasts):
                    self.forecasts.append(ChatForecast(project_id=pid, forecast=forecast))
                ref = (
                    self.source(
                        "milestones", pid, forecast["milestone_id"], forecast["milestone_name"]
                    )
                    if forecast["status"] == "available"
                    else None
                )
                return {
                    "project": name,
                    "forecast_card": forecast["status"],
                    "reason": forecast.get("reason"),
                    "milestone_ref": ref,
                    "milestone": forecast.get("milestone_name"),
                    "features": forecast.get("features"),
                }
            health = briefing["project"]
            metrics = []
            for metric in health["metrics"]:
                if metric["key"] not in {
                    "health",
                    "risk",
                    "schedule_risk",
                    "financial_risk",
                    "capacity_risk",
                    "critical",
                }:
                    continue
                facts = [
                    {"ref": self.source(f["kind"], pid, f["id"], f["name"]), "detail": f["detail"]}
                    for f in metric["facts"][:4]
                    if f["kind"]
                    in {"projects", "milestones", "metric_plans", "budget_lines", "allocations"}
                ]
                metrics.append(
                    {key: metric[key] for key in ("key", "value", "explanation")} | {"facts": facts}
                )
            project = await self.record(pid, row)
            factors = [
                f"{m['key'].replace('_', ' ')} "
                f"{m['value'] if m['value'] is not None else 'missing'}"
                for m in metrics
                if m["key"] in {"schedule_risk", "financial_risk", "capacity_risk"}
            ]
            risk = next((m["value"] for m in metrics if m["key"] == "risk"), None)
            critical = next((m["value"] for m in metrics if m["key"] == "critical"), 0)
            project["detail"] = (
                f"{name} has {health['computed_health']} evidence health and reports "
                f"{health['reported_health']}."
            ) + (f" Weighted risk {risk} points." if risk is not None else "")
            project["detail"] += f" {critical or 0} overdue critical milestones."
            if factors:
                project["detail"] += " Component points · " + " · ".join(factors)
            return {
                "project": project,
                "computed_health": health["computed_health"],
                "reported_health": health["reported_health"],
                "metrics": metrics,
            }
        if tool.name == "documents":
            if not tool.query.strip():
                return {"clarification": "Ask what topic to look for in the released documents."}
            matches_page = await documents.search(self.p, tool.query, pid, 3)
            matches = []
            for hit in matches_page["items"]:
                chunk = await documents.citation(hit["id"], self.p)
                matches.append(
                    dict(
                        ref=self.source(
                            "document_citation", pid, hit["id"], hit["title"], hit["document_id"]
                        ),
                        excerpt=chunk["text"][:480],
                    )
                )
            return {"project": name, "matching_released_excerpts": matches}
        if tool.name == "overview":
            summary = await delivery.summary(pid, self.p)
            project = await self.record(pid, row)
            counts = ", ".join(
                f"{status} {count}" for status, count in summary["work_counts"].items()
            )
            project["detail"] = (
                f"{name} is {row['data'].status}. Work items · {counts or 'none recorded'}."
            )
            return {
                "project": project,
                "money": summary["money"],
                "work_counts": summary["work_counts"],
            }
        groups = RECORDS["milestones" if tool.name == "upcoming" else tool.name]
        result: dict = {"project": name}
        for kind in groups:
            page = await delivery.listing(kind, self.p, q=tool.query, project_id=pid, limit=100)
            if tool.query and not page["items"]:
                page = await delivery.listing(kind, self.p, project_id=pid, limit=100)
                result["search_limitation"] = (
                    "No exact name matched the search. Showing available records."
                )
            rows = page["items"]
            if tool.open_only or tool.name == "upcoming":
                rows = [r for r in rows if self.is_open(r["data"])]
            if tool.name == "upcoming":
                settings = (await delivery.listing("settings", self.p, limit=1))["items"]
                if not settings:
                    return {"limitation": "The organization does not have a delivery timezone."}
                today = now().astimezone(ZoneInfo(settings[0]["data"].timezone)).date()
                rows = [r for r in rows if r["data"].due_date >= today]
            rows.sort(
                key=lambda r: (getattr(r["data"], "due_date", None) or date.max, r["data"].name)
            )
            result[kind] = [await self.record(pid, r) for r in rows[:5]]
            result[kind + "_truncated"] = bool(len(rows) > 5 or page["total"] > len(page["items"]))
        if tool.name == "finance":
            summary = await delivery.summary(pid, self.p)
            totals = [
                f"approved budget {m['approved_budget']} {m['currency']}, "
                f"recorded spend {m['recorded_spend']} {m['currency']}"
                for m in summary["money"]
            ]
            ref = self.source("projects", pid, pid, name)
            result["money"] = {
                "ref": ref,
                "detail": f"{name} · " + " · ".join(totals),
            }
            result["summary_ref"] = ref
        if tool.name == "history":
            summary = await delivery.summary(pid, self.p)
            result["current_project"] = await self.record(pid, row)
            result["history_scope"] = "Recorded status updates and plan baselines."
            result["baseline_count"] = len(summary["baselines"])
            if summary["baselines"]:
                saved = summary["baselines"][0]
                base = await delivery.get(self.p, "baselines", saved["id"])
                ref = self.source("baselines", pid, base["id"], base["name"])
                baseline = next((item for item in result["baselines"] if item["ref"] == ref), None)
                details = dict(
                    created_at=saved["created_at"],
                    frozen_target_finish=saved["snapshot"]["project"]["target_end_date"],
                )
                if baseline is None:
                    result["latest_baseline"] = dict(ref=ref, name=base["name"], **details)
                else:
                    baseline.update(details)
        return result

    @staticmethod
    def is_open(data: Input) -> bool:
        return (
            getattr(data, "status", None) not in {"done", "resolved"}
            and getattr(data, "actual_date", None) is None
        )

    async def refresh(self, source: ChatSource) -> dict | None:
        if self.scope and self.scope != source.project_id:
            return None
        try:
            await delivery.get(self.p, "projects", source.project_id, True)
            if source.kind == "document_citation":
                citation = await documents.citation(source.id, self.p)
                return {
                    "ref": self.source(
                        source.kind, source.project_id, source.id, source.name, source.document_id
                    ),
                    "excerpt": citation["text"][:480],
                }
            row = await delivery.detail(source.kind, source.id, self.p)
        except DomainError as exc:
            if exc.status_code in {403, 404, 409}:
                return None
            raise
        if (
            row["data"].archived
            or getattr(row["data"], "project_id", source.project_id) != source.project_id
        ):
            return None
        return await self.record(source.project_id, row)
