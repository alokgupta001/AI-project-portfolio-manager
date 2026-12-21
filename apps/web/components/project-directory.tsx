"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { components } from "@ppm/contracts/schema";
import { apiError } from "./api-error";
import { Icon, type IconName } from "./icon";
import { Button, Field, Skeleton } from "./ui";
import { ScopedPicker, choiceLabel } from "./scoped-picker";

type S = components["schemas"];
type Health = "Green" | "Amber" | "Red" | "Unknown";
export type ProjectHealthFilter =
  "All" | "Needs review" | "Green" | "Amber" | "Red" | "Unknown";
export type ProjectLayout = "table" | "grid";

const healthStates: readonly Health[] = ["Green", "Amber", "Red", "Unknown"];
const cardIcons: readonly IconName[] = [
  "command",
  "pulse",
  "resources",
  "overview",
  "portfolios",
  "assessments",
];
const uuidPattern = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;

function dateRange(days: number, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const part = (type: string) =>
    Number(parts.find((value) => value.type === type)?.value);
  const end = new Date(
    Date.UTC(part("year"), part("month") - 1, part("day") + 1),
  );
  const start = new Date(end);
  start.setUTCDate(start.getUTCDate() - days);
  return {
    start: start.toISOString().slice(0, 10),
    end: end.toISOString().slice(0, 10),
  };
}

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export type ProjectDirectoryJoins = {
  portfolios: S["RecordView"][];
  portfolioTotal: number;
  extraPortfolio: S["RecordView"] | null;
  portfolioNames: Map<string, string>;
  peopleNames: Map<string, string>;
  metricsByProject: Map<string, S["ProjectMetrics"]>;
  snapshotLoading: boolean;
  snapshotError: string;
  retryHealth: () => void;
};

export function useProjectDirectoryJoins({
  enabled,
  organizationId,
  portfolioFilter,
  refresh,
  transport,
}: {
  enabled: boolean;
  organizationId: string | null;
  portfolioFilter: string;
  refresh: number;
  transport: typeof fetch;
}): ProjectDirectoryJoins {
  const [portfolios, setPortfolios] = useState<S["RecordView"][]>([]);
  const [portfolioTotal, setPortfolioTotal] = useState(0);
  const [extraPortfolio, setExtraPortfolio] = useState<S["RecordView"] | null>(
    null,
  );
  const [peopleNames, setPeopleNames] = useState<Map<string, string>>(
    () => new Map(),
  );
  const [snapshot, setSnapshot] = useState<S["CommandSnapshot"] | null>(null);
  const [snapshotLoading, setSnapshotLoading] = useState(false);
  const [snapshotError, setSnapshotError] = useState("");
  const [healthRetry, setHealthRetry] = useState(0);
  const timezone = useRef("UTC");
  const lookupGen = useRef(0);
  const snapshotGen = useRef(0);

  useEffect(() => {
    setPortfolios([]);
    setPortfolioTotal(0);
    setExtraPortfolio(null);
    setPeopleNames(new Map());
  }, [enabled, organizationId]);

  useEffect(() => {
    if (!enabled || !organizationId) return;
    const gen = ++lookupGen.current;
    const controller = new AbortController();
    setExtraPortfolio(null);

    async function loadReferences() {
      const [pfRes, peopleRes] = await Promise.all([
        transport(
          new Request(
            `${window.location.origin}/api/v1/delivery/portfolios?limit=100`,
            { signal: controller.signal },
          ),
        ).catch(() => null),
        transport(
          new Request(
            `${window.location.origin}/api/v1/delivery/people?limit=100`,
            { signal: controller.signal },
          ),
        ).catch(() => null),
      ]);
      if (gen !== lookupGen.current || controller.signal.aborted) return;

      let loadedPortfolios: S["RecordView"][] = [];
      if (pfRes?.ok) {
        const pfPage = (await pfRes.json()) as S["PageView"];
        if (gen !== lookupGen.current || controller.signal.aborted) return;
        loadedPortfolios = pfPage.items;
        setPortfolios(loadedPortfolios);
        setPortfolioTotal(pfPage.total);
      }

      if (peopleRes?.ok) {
        const people = (await peopleRes.json()) as S["PersonView"][];
        if (gen !== lookupGen.current || controller.signal.aborted) return;
        setPeopleNames(
          new Map(people.map((person) => [person.id, person.name])),
        );
      }

      if (
        portfolioFilter &&
        uuidPattern.test(portfolioFilter) &&
        !loadedPortfolios.some((item) => item.id === portfolioFilter)
      ) {
        const extraRes = await transport(
          new Request(
            `${window.location.origin}/api/v1/delivery/portfolios/${portfolioFilter}`,
            { signal: controller.signal },
          ),
        ).catch(() => null);
        if (gen !== lookupGen.current || controller.signal.aborted) return;
        if (extraRes?.ok) {
          const row = (await extraRes.json()) as S["RecordView"];
          if (
            gen === lookupGen.current &&
            !controller.signal.aborted &&
            row.id === portfolioFilter &&
            row.organization_id === organizationId &&
            row.data.kind === "portfolios"
          ) {
            setExtraPortfolio(row);
          }
        }
      }
    }

    void loadReferences();
    return () => {
      lookupGen.current += 1;
      controller.abort();
    };
  }, [enabled, organizationId, portfolioFilter, refresh, transport]);

  useEffect(() => {
    if (!enabled || !organizationId) return;
    if (portfolioFilter && !uuidPattern.test(portfolioFilter)) {
      setSnapshot(null);
      setSnapshotLoading(false);
      setSnapshotError("Invalid portfolio scope; health data unavailable.");
      return;
    }
    const gen = ++snapshotGen.current;
    const controller = new AbortController();
    setSnapshot(null);
    setSnapshotLoading(true);
    setSnapshotError("");

    async function fetchSnap(range: { start: string; end: string }) {
      const params = new URLSearchParams(range);
      if (portfolioFilter) params.set("portfolio_id", portfolioFilter);
      const response = await transport(
        new Request(
          `${window.location.origin}/api/v1/command/snapshot?${params}`,
          { signal: controller.signal },
        ),
      );
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        if (response.status === 401) {
          throw new Error(
            "Your session expired. Sign in again to load project health.",
          );
        }
        throw new Error(apiError(body, response.status));
      }
      return (await response.json()) as S["CommandSnapshot"];
    }

    async function load() {
      const initial = dateRange(30, timezone.current);
      let data = await fetchSnap(initial);
      if (gen !== snapshotGen.current || controller.signal.aborted) return;
      timezone.current = data.timezone;
      const orgRange = dateRange(30, data.timezone);
      if (orgRange.start !== initial.start || orgRange.end !== initial.end) {
        data = await fetchSnap(orgRange);
        if (gen !== snapshotGen.current || controller.signal.aborted) return;
        timezone.current = data.timezone;
      }
      setSnapshot(data);
    }

    void load()
      .catch((err: unknown) => {
        if (gen !== snapshotGen.current || controller.signal.aborted) return;
        setSnapshot(null);
        setSnapshotError(
          err instanceof Error
            ? err.message
            : "Project health snapshot unavailable.",
        );
      })
      .finally(() => {
        if (gen === snapshotGen.current && !controller.signal.aborted) {
          setSnapshotLoading(false);
        }
      });

    return () => {
      snapshotGen.current += 1;
      controller.abort();
    };
  }, [
    enabled,
    organizationId,
    portfolioFilter,
    refresh,
    healthRetry,
    transport,
  ]);

  const portfolioNames = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of portfolios) map.set(item.id, item.data.name);
    if (extraPortfolio) map.set(extraPortfolio.id, extraPortfolio.data.name);
    return map;
  }, [portfolios, extraPortfolio]);

  const metricsByProject = useMemo(() => {
    const map = new Map<string, S["ProjectMetrics"]>();
    if (snapshot) {
      for (const project of snapshot.projects) map.set(project.id, project);
    }
    return map;
  }, [snapshot]);

  return {
    portfolios,
    portfolioTotal,
    extraPortfolio,
    portfolioNames,
    peopleNames,
    metricsByProject,
    snapshotLoading,
    snapshotError,
    retryHealth: () => setHealthRetry((n) => n + 1),
  };
}

export function computedHealthOf(
  metrics: S["ProjectMetrics"] | undefined,
): Health | null {
  if (!metrics) return null;
  return healthStates.includes(metrics.computed_health as Health)
    ? (metrics.computed_health as Health)
    : "Unknown";
}

export function matchesHealthFilter(
  filter: ProjectHealthFilter,
  metrics: S["ProjectMetrics"] | undefined,
): boolean {
  if (filter === "All") return true;
  if (!metrics) return false;
  const computed = computedHealthOf(metrics) ?? "Unknown";
  if (filter === "Needs review") {
    return metrics.discrepancy || computed === "Red" || computed === "Amber";
  }
  return computed === filter;
}

export function ProjectBudgetSummary({
  metrics,
  loading,
  error,
}: {
  metrics: S["ProjectMetrics"] | undefined;
  loading: boolean;
  error: string;
}) {
  if (loading) return <span className="muted">Loading…</span>;
  if (error || !metrics) return <span className="muted">Unavailable</span>;

  const budget = metrics.metrics.find((m) => m.key === "budget");
  const spend = metrics.metrics.find((m) => m.key === "spend");
  const usage = metrics.metrics.find((m) => m.key === "usage");
  const currency = budget?.unit || spend?.unit || "";
  const isPartial = spend?.status === "partial";
  const budgetZero = budget?.value != null && Number(budget.value) === 0;
  const usageNum =
    usage?.value != null && usage.value !== "" ? Number(usage.value) : null;
  const hasUsage = usageNum !== null && Number.isFinite(usageNum);
  const isOver = hasUsage && usageNum > 100;
  const fillPercent = hasUsage ? Math.min(Math.max(usageNum, 0), 100) : 0;

  const usageLabel = hasUsage
    ? `${usage!.value}%${isOver ? " (overrun)" : ""}`
    : isPartial
      ? "Unknown (partial ledger)"
      : budgetZero
        ? "Unknown (zero budget)"
        : "Unavailable";

  const amountLine =
    spend?.value != null && budget?.value != null && currency
      ? `${currency} ${spend.value} of ${budget.value}${isPartial ? " (partial ledger)" : ""}`
      : isPartial
        ? "Partial ledger"
        : "Unavailable";

  return (
    <div className="project-budget-summary">
      <div className="project-budget-top">
        <span className="muted">Budget used</span>
        <strong className={isOver ? "portfolio-overrun" : undefined}>
          {usageLabel}
        </strong>
      </div>
      <div className="project-budget-track" aria-hidden="true">
        {hasUsage && (
          <span
            className={
              isOver
                ? "project-budget-fill project-budget-over"
                : usageNum >= 75
                  ? "project-budget-fill project-budget-amber"
                  : "project-budget-fill project-budget-normal"
            }
            style={{ width: `${fillPercent}%` }}
          />
        )}
      </div>
      <small className="muted">{amountLine}</small>
    </div>
  );
}

export function ProjectHealthBadge({
  metrics,
  loading,
  error,
  reportedHealth,
}: {
  metrics: S["ProjectMetrics"] | undefined;
  loading: boolean;
  error: string;
  reportedHealth: string;
}) {
  const computed = computedHealthOf(metrics);
  const label = loading
    ? "Loading"
    : error || !computed
      ? "Unavailable"
      : computed;
  const tone =
    computed === "Green"
      ? "project-health-green"
      : computed === "Amber"
        ? "project-health-amber"
        : computed === "Red"
          ? "project-health-red"
          : "project-health-unknown";

  return (
    <div className="project-health-stack">
      <span className={`project-health-pill ${tone}`}>
        <i aria-hidden="true" />
        {label}
      </span>
      <small className="project-reported-line">
        Reported {reportedHealth}
        {metrics?.discrepancy ? " · Discrepancy" : ""}
      </small>
    </div>
  );
}

export function ProjectsHeader({
  joins,
  portfolioFilter,
  onPortfolioChange,
  healthFilter,
  onHealthChange,
  organizationId,
  userId,
  transport,
}: {
  joins: ProjectDirectoryJoins;
  portfolioFilter: string;
  onPortfolioChange: (nextPortfolio: string) => void;
  healthFilter: ProjectHealthFilter;
  onHealthChange: (nextHealth: ProjectHealthFilter) => void;
  organizationId?: string | null;
  userId?: string | null;
  transport?: typeof fetch;
}) {
  const options =
    joins.extraPortfolio &&
    !joins.portfolios.some((item) => item.id === joins.extraPortfolio?.id)
      ? [...joins.portfolios, joins.extraPortfolio]
      : joins.portfolios;
  const selectedPortfolio =
    options.find((item) => item.id === portfolioFilter) ?? null;
  const hasUnknownFilter =
    Boolean(portfolioFilter) &&
    !options.some((item) => item.id === portfolioFilter);

  return (
    <header className="page-heading projects-heading">
      <div>
        <h1>Projects</h1>
        <p className="lead">
          Select a project to review its delivery plan and evidence.
        </p>
      </div>
      <div className="projects-header-controls">
        <Field label="Portfolio">
          <select
            value={portfolioFilter}
            onChange={(event) => onPortfolioChange(event.target.value)}
          >
            <option value="">All portfolios</option>
            {options.map((item) => (
              <option key={item.id} value={item.id}>
                {choiceLabel(item, options)}
              </option>
            ))}
            {hasUnknownFilter && (
              <option value={portfolioFilter}>
                Selected portfolio (unavailable)
              </option>
            )}
          </select>
        </Field>
        {joins.portfolioTotal > joins.portfolios.length &&
          organizationId &&
          userId &&
          transport && (
            <ScopedPicker
              kind="portfolios"
              organization={organizationId}
              user={userId}
              transport={transport}
              selected={selectedPortfolio}
              onSelect={(row) => onPortfolioChange(row.id)}
            />
          )}
        <Field label="Filter health (on this page)">
          <select
            value={healthFilter}
            onChange={(event) =>
              onHealthChange(event.target.value as ProjectHealthFilter)
            }
          >
            <option value="All">All health</option>
            <option value="Needs review">Needs review</option>
            <option value="Green">Green</option>
            <option value="Amber">Amber</option>
            <option value="Red">Red</option>
            <option value="Unknown">Unknown</option>
          </select>
        </Field>
      </div>
    </header>
  );
}

export function ProjectGrid({
  rows,
  joins,
  canWrite,
  loading,
  onEdit,
  onAudit,
}: {
  rows: S["RecordView"][];
  joins: ProjectDirectoryJoins;
  canWrite: boolean;
  loading: boolean;
  onEdit: (row: S["RecordView"]) => void;
  onAudit: (row: S["RecordView"]) => void;
}) {
  if (loading) return <Skeleton label="Loading project cards" />;
  return (
    <div className="project-grid">
      {rows.map((row, index) => {
        if (row.data.kind !== "projects") return null;
        const metrics = joins.metricsByProject.get(row.id);
        const portfolioName =
          joins.portfolioNames.get(row.data.portfolio_id) ?? "Unavailable";
        const ownerName = row.data.owner_id
          ? (joins.peopleNames.get(row.data.owner_id) ?? "Unavailable")
          : "Unassigned";
        const iconName = cardIcons[index % cardIcons.length];
        const tone = `project-icon-tone-${index % 3}`;

        return (
          <article
            key={row.id}
            className="project-card"
            data-project-id={row.id}
          >
            <div className="project-card-top">
              <span className={`project-card-icon ${tone}`} aria-hidden="true">
                <Icon name={iconName} size={18} />
              </span>
              <ProjectHealthBadge
                metrics={metrics}
                loading={joins.snapshotLoading}
                error={joins.snapshotError}
                reportedHealth={row.data.reported_health}
              />
            </div>

            <div className="project-card-head">
              <h3>
                <a href={`/projects/${row.id}`}>{row.data.name}</a>
              </h3>
              <p className="project-card-sub">Portfolio: {portfolioName}</p>
            </div>

            <ProjectBudgetSummary
              metrics={metrics}
              loading={joins.snapshotLoading}
              error={joins.snapshotError}
            />

            <div className="project-card-footer">
              <div className="project-owner">
                <span className="project-owner-avatar" aria-hidden="true">
                  {row.data.owner_id && joins.peopleNames.has(row.data.owner_id)
                    ? initialsOf(ownerName)
                    : "?"}
                </span>
                <span>
                  <small className="muted">Owner</small>
                  <strong>{ownerName}</strong>
                </span>
              </div>
              <a
                className="project-card-open"
                href={`/projects/${row.id}`}
                aria-label={`Open ${row.data.name}`}
              >
                Open <Icon name="arrow" size={16} />
              </a>
            </div>

            <div className="project-card-actions">
              {canWrite && (
                <Button variant="secondary" onClick={() => onEdit(row)}>
                  Edit {row.data.name}
                </Button>
              )}
              <Button variant="secondary" onClick={() => onAudit(row)}>
                History
              </Button>
            </div>
          </article>
        );
      })}
    </div>
  );
}
