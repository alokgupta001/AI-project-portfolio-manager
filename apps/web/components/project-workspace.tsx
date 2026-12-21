"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { components } from "@ppm/contracts/schema";
import { apiError } from "./api-error";
import { type Kind, labels } from "./delivery-fields";
import { Icon } from "./icon";
import { subtractDecimals } from "./portfolio-comparison";
import { fetchAllActivePeople, resolveOwnerLabel } from "./people-lookup";
import { Badge, Button, Skeleton, StatePanel } from "./ui";

type S = components["schemas"];
type Briefing = S["ProjectBriefing"];
type Summary = S["SummaryView"];
type DeliveryRecord = S["RecordView"];
type DocumentView = S["DocumentView"];

export type PrimarySection =
  | "overview"
  | "work_items"
  | "milestones"
  | "risks"
  | "finance"
  | "staffing"
  | "evidence";

export const PRIMARY_SECTIONS: readonly {
  id: PrimarySection;
  label: string;
  targetKind?: Kind;
}[] = [
  { id: "overview", label: "Overview", targetKind: "work_items" },
  { id: "work_items", label: "Work items", targetKind: "work_items" },
  { id: "milestones", label: "Milestones", targetKind: "milestones" },
  { id: "risks", label: "Risks", targetKind: "risks" },
  { id: "finance", label: "Finance", targetKind: "budget_lines" },
  { id: "staffing", label: "Staffing", targetKind: "allocations" },
  { id: "evidence", label: "Evidence" },
];

export function sectionGroupForKind(kind: Kind): {
  primary: PrimarySection;
  groupLabel: string;
} {
  if (kind === "work_items" || kind === "sprints" || kind === "blockers") {
    return { primary: "work_items", groupLabel: "Work items" };
  }
  if (kind === "milestones") {
    return { primary: "milestones", groupLabel: "Milestones" };
  }
  if (
    kind === "risks" ||
    kind === "dependencies" ||
    kind === "status_updates"
  ) {
    return { primary: "risks", groupLabel: "Risks" };
  }
  if (kind === "budget_lines" || kind === "expenditures") {
    return { primary: "finance", groupLabel: "Finance" };
  }
  if (kind === "allocations") {
    return { primary: "staffing", groupLabel: "Staffing" };
  }
  if (
    kind === "metric_plans" ||
    kind === "benefits" ||
    kind === "baselines" ||
    kind === "alignments"
  ) {
    return { primary: "overview", groupLabel: "Plan and value" };
  }
  if (kind === "grants") {
    return { primary: "overview", groupLabel: "Access" };
  }
  return { primary: "overview", groupLabel: "More" };
}

export type BriefingState = {
  data: Briefing | undefined;
  error: string;
  loading: boolean;
  retry: () => void;
};

export function useProjectBriefing({
  enabled,
  projectId,
  organizationId,
  refresh,
  transport,
}: {
  enabled: boolean;
  projectId: string | undefined;
  organizationId: string | null;
  refresh: number;
  transport: typeof fetch;
}): BriefingState {
  const [state, setState] = useState<{
    key: string;
    data?: Briefing;
    error: string;
    loading: boolean;
  }>({ key: "", error: "", loading: false });
  const [attempt, setAttempt] = useState(0);
  const genRef = useRef(0);
  const scopeKey = `${organizationId ?? ""}:${projectId ?? ""}:${refresh}:${attempt}`;

  const retry = useCallback(() => {
    setAttempt((n) => n + 1);
  }, []);

  useEffect(() => {
    if (!enabled || !projectId || !organizationId) return;
    const gen = ++genRef.current;
    const controller = new AbortController();
    setState({ key: scopeKey, error: "", loading: true });

    void transport(
      new Request(
        `${window.location.origin}/api/v1/command/projects/${encodeURIComponent(projectId)}/briefing`,
        { signal: controller.signal },
      ),
    )
      .then(async (response) => {
        if (!response.ok) {
          const body = await response.json().catch(() => null);
          throw new Error(apiError(body, response.status));
        }
        return (await response.json()) as Briefing;
      })
      .then((result) => {
        if (gen === genRef.current && !controller.signal.aborted) {
          setState({ key: scopeKey, data: result, error: "", loading: false });
        }
      })
      .catch((err: unknown) => {
        if (gen === genRef.current && !controller.signal.aborted) {
          setState({
            key: scopeKey,
            error:
              err instanceof Error
                ? err.message
                : "Project evidence unavailable",
            loading: false,
          });
        }
      });

    return () => {
      genRef.current += 1;
      controller.abort();
    };
  }, [enabled, organizationId, projectId, scopeKey, transport]);

  if (!enabled || !projectId || !organizationId || state.key !== scopeKey) {
    return {
      data: undefined,
      error: "",
      loading: Boolean(enabled && projectId && organizationId),
      retry,
    };
  }
  return {
    data: state.data,
    error: state.error,
    loading: state.loading,
    retry,
  };
}

export type ProjectContextData = {
  projects: DeliveryRecord[];
  projectsTotal: number;
  portfolioNames: Map<string, string>;
  peopleNames: Map<string, string>;
  peopleLoadedOk: boolean | null;
  latestUpdate: DeliveryRecord | null;
  latestUpdateTotal: number;
  latestUpdateError: string;
  milestones: DeliveryRecord[];
  milestonesTotal: number;
  milestonesError: string;
  loading: boolean;
  retry: () => void;
};

export function useProjectContextData({
  enabled,
  projectId,
  organizationId,
  refresh,
  transport,
}: {
  enabled: boolean;
  projectId: string | undefined;
  organizationId: string | null;
  refresh: number;
  transport: typeof fetch;
}): ProjectContextData {
  const [attempt, setAttempt] = useState(0);
  const genRef = useRef(0);
  const scopeKey = `${organizationId ?? ""}:${projectId ?? ""}:${refresh}:${attempt}`;
  const [state, setState] = useState<{
    key: string;
    projects: DeliveryRecord[];
    projectsTotal: number;
    portfolioNames: Map<string, string>;
    peopleNames: Map<string, string>;
    peopleLoadedOk: boolean | null;
    latestUpdate: DeliveryRecord | null;
    latestUpdateTotal: number;
    latestUpdateError: string;
    milestones: DeliveryRecord[];
    milestonesTotal: number;
    milestonesError: string;
    loading: boolean;
  }>({
    key: "",
    projects: [],
    projectsTotal: 0,
    portfolioNames: new Map(),
    peopleNames: new Map(),
    peopleLoadedOk: null,
    latestUpdate: null,
    latestUpdateTotal: 0,
    latestUpdateError: "",
    milestones: [],
    milestonesTotal: 0,
    milestonesError: "",
    loading: false,
  });

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  useEffect(() => {
    if (!enabled || !projectId || !organizationId) return;
    const gen = ++genRef.current;
    const controller = new AbortController();
    setState((prev) => ({
      ...prev,
      key: scopeKey,
      projects: [],
      projectsTotal: 0,
      portfolioNames: new Map(),
      peopleNames: new Map(),
      peopleLoadedOk: null,
      latestUpdate: null,
      latestUpdateTotal: 0,
      latestUpdateError: "",
      milestones: [],
      milestonesTotal: 0,
      milestonesError: "",
      loading: true,
    }));

    const fetchJson = async <T,>(path: string): Promise<T> => {
      const response = await transport(
        new Request(`${window.location.origin}${path}`, {
          signal: controller.signal,
        }),
      );
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(apiError(body, response.status));
      }
      return (await response.json()) as T;
    };

    const encodedProject = encodeURIComponent(projectId);
    void Promise.allSettled([
      fetchJson<S["PageView"]>("/api/v1/delivery/projects?limit=100"),
      fetchJson<S["PageView"]>("/api/v1/delivery/portfolios?limit=100"),
      fetchAllActivePeople(transport, controller.signal),
      fetchJson<S["PageView"]>(
        `/api/v1/delivery/status_updates?project_id=${encodedProject}&sort=updated&limit=1`,
      ),
      fetchJson<S["PageView"]>(
        `/api/v1/delivery/milestones?project_id=${encodedProject}&sort=name&limit=20`,
      ),
    ]).then(([projRes, pfRes, pplRes, updRes, msRes]) => {
      if (gen !== genRef.current || controller.signal.aborted) return;

      const projects =
        projRes.status === "fulfilled" ? projRes.value.items : [];
      const projectsTotal =
        projRes.status === "fulfilled" ? projRes.value.total : 0;

      const portfolioNames = new Map<string, string>();
      if (pfRes.status === "fulfilled") {
        for (const item of pfRes.value.items) {
          portfolioNames.set(item.id, item.data.name);
        }
      }

      const peopleNames =
        pplRes.status === "fulfilled"
          ? pplRes.value.names
          : new Map<string, string>();
      const peopleLoadedOk =
        pplRes.status === "fulfilled" ? pplRes.value.ok : false;

      setState({
        key: scopeKey,
        projects,
        projectsTotal,
        portfolioNames,
        peopleNames,
        peopleLoadedOk,
        latestUpdate:
          updRes.status === "fulfilled"
            ? (updRes.value.items[0] ?? null)
            : null,
        latestUpdateTotal:
          updRes.status === "fulfilled" ? updRes.value.total : 0,
        latestUpdateError:
          updRes.status === "rejected"
            ? updRes.reason instanceof Error
              ? updRes.reason.message
              : "Status updates unavailable"
            : "",
        milestones: msRes.status === "fulfilled" ? msRes.value.items : [],
        milestonesTotal: msRes.status === "fulfilled" ? msRes.value.total : 0,
        milestonesError:
          msRes.status === "rejected"
            ? msRes.reason instanceof Error
              ? msRes.reason.message
              : "Milestones unavailable"
            : "",
        loading: false,
      });
    });

    return () => {
      genRef.current += 1;
      controller.abort();
    };
  }, [enabled, organizationId, projectId, scopeKey, transport]);

  if (!enabled || !projectId || !organizationId || state.key !== scopeKey) {
    return {
      projects: [],
      projectsTotal: 0,
      portfolioNames: new Map(),
      peopleNames: new Map(),
      peopleLoadedOk: null,
      latestUpdate: null,
      latestUpdateTotal: 0,
      latestUpdateError: "",
      milestones: [],
      milestonesTotal: 0,
      milestonesError: "",
      loading: Boolean(enabled && projectId && organizationId),
      retry,
    };
  }
  return { ...state, retry };
}

export function ProjectWorkspaceHeader({
  projectId,
  summary,
  context,
  guided,
  isAdmin,
  onJumpToSections,
}: {
  projectId: string;
  summary: Summary | undefined;
  context: ProjectContextData;
  guided: boolean;
  isAdmin: boolean;
  onJumpToSections: () => void;
}) {
  const projectData =
    summary?.project.data.kind === "projects" ? summary.project.data : null;
  const projectName = projectData?.name || "Project workspace";
  const portfolioName = projectData
    ? (context.portfolioNames.get(projectData.portfolio_id) ?? "Unavailable")
    : "";
  const ownerName = projectData
    ? resolveOwnerLabel(
        projectData.owner_id,
        context.peopleNames,
        context.peopleLoadedOk,
        !guided,
      )
    : "";
  const reportedHealth = projectData?.reported_health ?? "Unknown";

  const switcherOptions = useMemo(() => {
    const items = context.projects.filter((p) => p.data.kind === "projects");
    if (!items.some((p) => p.id === projectId)) {
      return [
        { id: projectId, name: projectName },
        ...items.map((p) => ({ id: p.id, name: p.data.name })),
      ];
    }
    return items.map((p) => ({ id: p.id, name: p.data.name }));
  }, [context.projects, projectId, projectName]);

  return (
    <section className="page-heading project-ws-heading">
      <div className="project-ws-title">
        <div className="project-ws-breadcrumb">
          <a className="project-back-link" href="/projects">
            <Icon
              name="arrow"
              size={14}
              style={{ transform: "rotate(180deg)" }}
            />{" "}
            All projects
          </a>
          {!guided && (
            <label className="project-switcher">
              <span className="sr-only">Switch project</span>
              <select
                aria-label="Switch project"
                value={projectId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  if (nextId && nextId !== projectId) {
                    window.location.assign(
                      `/projects/${encodeURIComponent(nextId)}`,
                    );
                  }
                }}
              >
                {switcherOptions.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
              {context.projectsTotal > context.projects.length && (
                <small className="muted">
                  First {context.projects.length} of {context.projectsTotal}
                </small>
              )}
            </label>
          )}
        </div>
        <h1>{projectName}</h1>
        {projectData ? (
          <p className="project-ws-meta">
            <span>Portfolio: {portfolioName}</span>
            <span>Owner: {ownerName}</span>
            <Badge
              tone={
                reportedHealth === "Green"
                  ? "success"
                  : reportedHealth === "Unknown"
                    ? "neutral"
                    : "warning"
              }
            >
              Reported: {reportedHealth}
            </Badge>
          </p>
        ) : (
          <p className="lead">
            Manage delivery, preserve plans and trace every change.
          </p>
        )}
      </div>
      <div className="actions project-ws-actions">
        <a
          className="button secondary"
          href="#delivery-sections"
          onClick={(e) => {
            e.preventDefault();
            onJumpToSections();
          }}
        >
          Jump to delivery sections
        </a>
        {summary && !guided && (
          <>
            <a
              className="button secondary"
              href={`/projects/${summary.project.id}/forecasts`}
            >
              ML Forecasts
            </a>
            <a
              className="button secondary"
              href={`/ai?project=${summary.project.id}`}
            >
              AI Chat
            </a>
            <a
              className="button primary"
              href={`/present/${summary.project.id}`}
            >
              Present project
            </a>
          </>
        )}
        {isAdmin && (
          <a className="button secondary" href="/organization">
            Organization setup
          </a>
        )}
      </div>
    </section>
  );
}

export function ProjectPrimaryNav({
  projectId,
  activePrimary,
  onSelect,
}: {
  projectId: string;
  activePrimary: PrimarySection;
  onSelect: (section: PrimarySection) => void;
}) {
  return (
    <nav className="project-primary-nav" aria-label="Project sections">
      {PRIMARY_SECTIONS.map((item) => {
        const isActive = item.id === activePrimary;
        const href =
          item.id === "overview"
            ? `/projects/${projectId}`
            : item.id === "evidence"
              ? `/projects/${projectId}#project-evidence`
              : `/projects/${projectId}?kind=${item.targetKind}`;
        return (
          <a
            key={item.id}
            href={href}
            aria-current={isActive ? "true" : undefined}
            className={
              isActive ? "project-primary-link active" : "project-primary-link"
            }
            onClick={(e) => {
              e.preventDefault();
              onSelect(item.id);
            }}
          >
            {item.label}
          </a>
        );
      })}
    </nav>
  );
}

export function ProjectOverviewSummary({
  projectId,
  summary,
  briefing,
  context,
  onSelectSection,
  showInsights = true,
}: {
  projectId: string;
  summary: Summary;
  briefing: BriefingState;
  context: ProjectContextData;
  onSelectSection: (section: PrimarySection, targetKind?: Kind) => void;
  showInsights?: boolean;
}) {
  const workEntries = Object.entries(summary.work_counts);
  const totalWork = workEntries.reduce((sum, [, count]) => sum + count, 0);
  const doneWork = summary.work_counts.done ?? 0;
  const workPercent =
    totalWork > 0 ? Math.round((doneWork / totalWork) * 100) : null;

  const computedHealth = briefing.data?.project.computed_health ?? null;
  const healthMetric = briefing.data?.project.metrics.find(
    (m) => m.key === "health",
  );
  const riskMetric = briefing.data?.project.metrics.find(
    (m) => m.key === "risk",
  );
  const criticalMetric = briefing.data?.project.metrics.find(
    (m) => m.key === "critical",
  );
  const ledgerComplete =
    summary.money.length > 0 && summary.money.every((m) => m.ledger_complete);

  const updateData =
    context.latestUpdate?.data.kind === "status_updates"
      ? context.latestUpdate.data
      : null;

  const milestoneRows = context.milestones.flatMap((item) =>
    item.data.kind === "milestones" ? [{ id: item.id, data: item.data }] : [],
  );

  return (
    <>
      <section
        className="project-kpi-grid"
        aria-label="Project summary metrics"
      >
        <button
          type="button"
          className="metric-card project-kpi-card"
          onClick={() => {
            const target = document.getElementById("project-health");
            if (target)
              target.scrollIntoView({ behavior: "instant", block: "start" });
            else onSelectSection("risks", "risks");
          }}
        >
          <span className="project-kpi-label">Evidence health</span>
          <strong className="project-kpi-value">
            {briefing.loading
              ? "Loading…"
              : briefing.error
                ? "Unavailable"
                : computedHealth === "Unknown" || computedHealth === null
                  ? "Unknown health"
                  : computedHealth}
          </strong>
          <span className="project-kpi-detail">
            {briefing.error
              ? "Retry in health briefing below"
              : healthMetric?.value != null && riskMetric?.value != null
                ? `${Number(healthMetric.value).toFixed(1)} health · ${Number(riskMetric.value).toFixed(1)} risk`
                : "Computed from briefing evidence"}
          </span>
        </button>

        <button
          type="button"
          className="metric-card project-kpi-card"
          onClick={() => onSelectSection("work_items", "work_items")}
        >
          <span className="project-kpi-label">Work completed</span>
          <strong className="project-kpi-value">
            {doneWork} / {totalWork}
          </strong>
          <span className="project-kpi-detail">
            {workPercent !== null
              ? `${workPercent}% done across all statuses`
              : "No work items recorded yet"}
          </span>
        </button>

        <button
          type="button"
          className="metric-card project-kpi-card"
          onClick={() => onSelectSection("finance", "budget_lines")}
        >
          <span className="project-kpi-label">Approved budget</span>
          <strong className="project-kpi-value">
            {summary.money.length
              ? summary.money
                  .map((m) => `${m.currency} ${m.approved_budget}`)
                  .join(" · ")
              : "Unavailable"}
          </strong>
          <span className="project-kpi-detail">
            {summary.money.length === 0 ? (
              "No approved active budget lines"
            ) : (
              <>
                Recorded:{" "}
                {summary.money.map((m, idx) => (
                  <span key={m.currency}>
                    {idx > 0 ? " · " : ""}
                    <span>{`${m.currency} ${m.recorded_spend}`}</span>
                  </span>
                ))}{" "}
                ·{" "}
                {ledgerComplete
                  ? "Complete ledger"
                  : "Partial ledger · recorded entries only"}
              </>
            )}
          </span>
        </button>

        <button
          type="button"
          className="metric-card project-kpi-card"
          onClick={() => onSelectSection("milestones", "milestones")}
        >
          <span className="project-kpi-label">Critical overdue</span>
          <strong className="project-kpi-value">
            {briefing.loading
              ? "Loading…"
              : briefing.error || criticalMetric?.value == null
                ? "Unavailable"
                : String(criticalMetric.value)}
          </strong>
          <span className="project-kpi-detail">
            {briefing.error
              ? "Briefing required for critical count"
              : "Open critical milestones past due"}
          </span>
        </button>
      </section>

      {showInsights && (
        <div className="project-insight-grid">
          <section
            className="panel stack"
            aria-labelledby="latest-update-title"
          >
            <div className="section-heading">
              <h2 id="latest-update-title">Latest delivery update</h2>
              <a
                className="button secondary"
                href={`/projects/${projectId}?kind=status_updates`}
                onClick={(e) => {
                  e.preventDefault();
                  onSelectSection("risks", "status_updates");
                }}
              >
                Open status updates
              </a>
            </div>
            {context.loading ? (
              <Skeleton label="Loading latest delivery update" />
            ) : context.latestUpdateError ? (
              <StatePanel
                title="Status updates unavailable"
                kind="error"
                action={<Button onClick={context.retry}>Retry overview</Button>}
              >
                {context.latestUpdateError}
              </StatePanel>
            ) : context.latestUpdate && updateData ? (
              <div className="stack">
                <div className="project-update-head">
                  <strong>{updateData.name}</strong>
                  <Badge
                    tone={
                      updateData.reported_health === "Green"
                        ? "success"
                        : updateData.reported_health === "Unknown"
                          ? "neutral"
                          : "warning"
                    }
                  >
                    {updateData.reported_health}
                  </Badge>
                </div>
                <p>
                  {updateData.description || "No update narrative supplied."}
                </p>
                <p className="muted project-small-note">
                  Updated{" "}
                  <time dateTime={context.latestUpdate.updated_at}>
                    {new Date(context.latestUpdate.updated_at).toLocaleString()}
                  </time>{" "}
                  · Authorized subset (sorted by recently updated,{" "}
                  {context.latestUpdateTotal}{" "}
                  {context.latestUpdateTotal === 1 ? "record" : "records"}{" "}
                  visible)
                </p>
                <a
                  href={`/projects/${projectId}?kind=status_updates&record=${context.latestUpdate.id}`}
                >
                  Inspect status update record
                </a>
              </div>
            ) : (
              <p className="muted">No status updates recorded yet.</p>
            )}
          </section>

          <section
            className="panel stack"
            role="region"
            aria-label="Delivery timeline"
          >
            <div className="section-heading">
              <h2>Delivery timeline</h2>
              <a
                className="button secondary"
                href={`/projects/${projectId}?kind=milestones`}
                onClick={(e) => {
                  e.preventDefault();
                  onSelectSection("milestones", "milestones");
                }}
              >
                View milestones
              </a>
            </div>
            {context.loading ? (
              <Skeleton label="Loading milestones" />
            ) : context.milestonesError ? (
              <StatePanel
                title="Milestones unavailable"
                kind="error"
                action={<Button onClick={context.retry}>Retry overview</Button>}
              >
                {context.milestonesError}
              </StatePanel>
            ) : milestoneRows.length === 0 ? (
              <p className="muted">No milestones recorded yet.</p>
            ) : (
              <>
                <div className="project-milestone-dots" aria-hidden="true">
                  {milestoneRows.map(({ id, data }) => (
                    <span
                      key={id}
                      className={
                        data.actual_date
                          ? "milestone-dot complete"
                          : data.critical
                            ? "milestone-dot critical"
                            : "milestone-dot"
                      }
                      title={`${data.name} (${data.due_date})`}
                    />
                  ))}
                </div>
                <div className="table-scroll" tabIndex={0}>
                  <table className="project-timeline-table">
                    <thead>
                      <tr>
                        <th scope="col">Milestone</th>
                        <th scope="col">Due</th>
                        <th scope="col">Actual</th>
                        <th scope="col">Critical</th>
                      </tr>
                    </thead>
                    <tbody>
                      {milestoneRows.map(({ id, data }) => (
                        <tr key={id}>
                          <th scope="row">
                            <a
                              href={`/projects/${projectId}?kind=milestones&record=${id}`}
                            >
                              {data.name}
                            </a>
                          </th>
                          <td>{data.due_date}</td>
                          <td>{data.actual_date || "Pending"}</td>
                          <td>{data.critical ? "Yes" : "No"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {context.milestonesTotal > milestoneRows.length && (
                  <p className="muted project-small-note">
                    Showing first {milestoneRows.length} of{" "}
                    {context.milestonesTotal} milestones (sorted by name). Open
                    Milestones for full pagination.
                  </p>
                )}
              </>
            )}
          </section>
        </div>
      )}
    </>
  );
}

export function ProjectSectionContextPanel({
  activePrimary,
  projectId,
  summary,
  briefing,
  organizationId,
  refresh,
  transport,
  onSelectKind,
}: {
  activePrimary: PrimarySection;
  projectId: string;
  summary: Summary | undefined;
  briefing: BriefingState;
  organizationId: string | null;
  refresh: number;
  transport: typeof fetch;
  onSelectKind: (kind: Kind) => void;
}) {
  if (activePrimary === "finance" && summary) {
    return (
      <section className="panel stack" aria-label="Finance summary">
        <div className="section-heading">
          <h2>Finance summary</h2>
          <div className="actions">
            <a
              className="button secondary"
              href={`/projects/${projectId}?kind=budget_lines`}
              onClick={(e) => {
                e.preventDefault();
                onSelectKind("budget_lines");
              }}
            >
              Budget lines
            </a>
            <a
              className="button secondary"
              href={`/projects/${projectId}?kind=expenditures`}
              onClick={(e) => {
                e.preventDefault();
                onSelectKind("expenditures");
              }}
            >
              Expenditure
            </a>
          </div>
        </div>
        {summary.money.length === 0 ? (
          <p className="muted">
            No authorized budget or expenditure totals yet.
          </p>
        ) : (
          <div className="table-scroll" tabIndex={0}>
            <table className="project-finance-table">
              <thead>
                <tr>
                  <th scope="col">Currency</th>
                  <th scope="col">Approved</th>
                  <th scope="col">Recorded</th>
                  <th scope="col">Remaining</th>
                  <th scope="col">Usage</th>
                  <th scope="col">Ledger</th>
                </tr>
              </thead>
              <tbody>
                {summary.money.map((m) => {
                  const remaining = m.ledger_complete
                    ? subtractDecimals(m.approved_budget, m.recorded_spend)
                    : null;
                  const overrun =
                    remaining !== null && remaining.trim().startsWith("-");
                  return (
                    <tr key={m.currency}>
                      <th scope="row">{m.currency}</th>
                      <td>{m.approved_budget}</td>
                      <td>{m.recorded_spend}</td>
                      <td className={overrun ? "portfolio-overrun" : undefined}>
                        {remaining !== null
                          ? `${remaining}${overrun ? " (overrun)" : ""}`
                          : "Unknown (partial ledger)"}
                      </td>
                      <td>
                        {m.usage_percent !== null
                          ? `${m.usage_percent}%`
                          : m.ledger_complete
                            ? "Unknown (zero budget)"
                            : "Unknown (partial ledger)"}
                      </td>
                      <td>
                        <Badge tone={m.ledger_complete ? "success" : "warning"}>
                          {m.ledger_complete
                            ? "Complete ledger"
                            : "Partial ledger"}
                        </Badge>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <p className="muted project-small-note">
          Currencies are never combined. Recorded spend reflects project-level
          ledger totals; line-level expenditure attribution is unavailable.
        </p>
      </section>
    );
  }

  if (activePrimary === "staffing") {
    return (
      <section className="panel stack" aria-label="Staffing summary">
        <div className="section-heading">
          <h2>Staffing summary</h2>
          <a className="button secondary" href="/resources">
            Open Resource planning
          </a>
        </div>
        <p>
          <strong>Project-only scope.</strong> Allocations below cover this
          project only and cannot show cross-project overload or leave. Check{" "}
          <a href="/resources">Resource planning</a> for full availability.
        </p>
      </section>
    );
  }

  if (activePrimary === "risks") {
    const metrics = briefing.data?.project.metrics ?? [];
    const riskFactors = [
      { key: "schedule_risk", label: "Schedule risk (40%)" },
      { key: "financial_risk", label: "Financial risk (35%)" },
      { key: "capacity_risk", label: "Capacity risk (25%)" },
    ];
    return (
      <section className="panel stack" aria-label="Risk factors summary">
        <div className="section-heading">
          <h2>Risk factors summary</h2>
          <div className="actions">
            <a
              className="button secondary"
              href={`/projects/${projectId}?kind=risks`}
              onClick={(e) => {
                e.preventDefault();
                onSelectKind("risks");
              }}
            >
              Risk register
            </a>
            <a
              className="button secondary"
              href={`/projects/${projectId}?kind=dependencies`}
              onClick={(e) => {
                e.preventDefault();
                onSelectKind("dependencies");
              }}
            >
              Dependencies
            </a>
            <a
              className="button secondary"
              href={`/projects/${projectId}?kind=status_updates`}
              onClick={(e) => {
                e.preventDefault();
                onSelectKind("status_updates");
              }}
            >
              Status updates
            </a>
          </div>
        </div>
        {briefing.loading ? (
          <Skeleton label="Loading risk factors" />
        ) : briefing.error ? (
          <StatePanel
            title="Risk factors unavailable"
            kind="error"
            action={<Button onClick={briefing.retry}>Retry briefing</Button>}
          >
            {briefing.error}
          </StatePanel>
        ) : (
          <dl className="briefing-facts">
            {riskFactors.map(({ key, label }) => {
              const m = metrics.find((entry) => entry.key === key);
              return (
                <div key={key}>
                  <dt>{label}</dt>
                  <dd>
                    {m?.value != null
                      ? `${Number(m.value).toFixed(1)} risk points`
                      : "Missing evidence"}
                  </dd>
                  <dd className="muted">
                    {m?.explanation || "No detail supplied."}
                  </dd>
                </div>
              );
            })}
          </dl>
        )}
      </section>
    );
  }

  if (activePrimary === "evidence") {
    return (
      <ProjectEvidencePanel
        projectId={projectId}
        organizationId={organizationId}
        refresh={refresh}
        transport={transport}
      />
    );
  }

  return null;
}

function ProjectEvidencePanel({
  projectId,
  organizationId,
  refresh,
  transport,
}: {
  projectId: string;
  organizationId: string | null;
  refresh: number;
  transport: typeof fetch;
}) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<{
    key: string;
    items: DocumentView[];
    total: number;
    error: string;
    loading: boolean;
  }>({ key: "", items: [], total: 0, error: "", loading: true });
  const genRef = useRef(0);
  const scopeKey = `${organizationId ?? ""}:${projectId}:${refresh}:${attempt}`;

  useEffect(() => {
    if (!organizationId) return;
    const gen = ++genRef.current;
    const controller = new AbortController();
    setState({ key: scopeKey, items: [], total: 0, error: "", loading: true });

    void transport(
      new Request(
        `${window.location.origin}/api/v1/documents?project_id=${encodeURIComponent(projectId)}&limit=20`,
        { signal: controller.signal },
      ),
    )
      .then(async (response) => {
        if (!response.ok) {
          const body = await response.json().catch(() => null);
          throw new Error(apiError(body, response.status));
        }
        return (await response.json()) as S["DocumentPage"];
      })
      .then((page) => {
        if (gen === genRef.current && !controller.signal.aborted) {
          setState({
            key: scopeKey,
            items: page.items,
            total: page.total,
            error: "",
            loading: false,
          });
        }
      })
      .catch((err: unknown) => {
        if (gen === genRef.current && !controller.signal.aborted) {
          setState({
            key: scopeKey,
            items: [],
            total: 0,
            error:
              err instanceof Error
                ? err.message
                : "Project documents unavailable",
            loading: false,
          });
        }
      });

    return () => {
      genRef.current += 1;
      controller.abort();
    };
  }, [organizationId, projectId, scopeKey, transport]);

  const current = state.key === scopeKey;
  return (
    <section
      id="project-evidence"
      className="panel stack"
      aria-label="Project evidence"
    >
      <div className="section-heading">
        <h2>Project evidence</h2>
        <a
          className="button primary"
          href={`/documents?project=${encodeURIComponent(projectId)}`}
        >
          Open Document library
        </a>
      </div>
      <p className="muted">
        Read-only view of authorized documents attached to this project. Upload,
        governance and citation search live in the Document library.
      </p>
      {!current || state.loading ? (
        <Skeleton label="Loading project documents" />
      ) : state.error ? (
        <StatePanel
          title="Documents unavailable"
          kind="error"
          action={
            <Button onClick={() => setAttempt((n) => n + 1)}>
              Retry documents
            </Button>
          }
        >
          {state.error}
        </StatePanel>
      ) : state.items.length === 0 ? (
        <p className="muted">
          No authorized documents linked to this project yet.
        </p>
      ) : (
        <>
          <div className="table-scroll" tabIndex={0}>
            <table className="project-evidence-table">
              <thead>
                <tr>
                  <th scope="col">Title</th>
                  <th scope="col">Category</th>
                  <th scope="col">Versions</th>
                  <th scope="col">Retain until</th>
                </tr>
              </thead>
              <tbody>
                {state.items.map((doc) => (
                  <tr key={doc.id}>
                    <th scope="row">
                      <a
                        href={`/documents?project=${encodeURIComponent(projectId)}`}
                      >
                        {doc.title}
                      </a>
                    </th>
                    <td>{doc.category}</td>
                    <td>{doc.versions.length}</td>
                    <td>{doc.retain_until.slice(0, 10)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {state.total > state.items.length && (
            <p className="muted project-small-note">
              Showing first {state.items.length} of {state.total} documents.
              Open Document library for search and full pagination.
            </p>
          )}
        </>
      )}
    </section>
  );
}

export function DeliverySectionsMeta({
  kind,
  projectId,
}: {
  kind: Kind;
  projectId: string | undefined;
}) {
  if (!projectId) return null;
  const info = sectionGroupForKind(kind);
  return (
    <div className="delivery-sections-meta" aria-label="Section groups">
      <div className="delivery-group-row">
        {[
          "Work items",
          "Milestones",
          "Risks",
          "Finance",
          "Staffing",
          "Plan and value",
          "Access",
        ].map((group) => (
          <span
            key={group}
            className={
              info.groupLabel === group
                ? "delivery-group-chip active"
                : "delivery-group-chip"
            }
          >
            {group}
          </span>
        ))}
      </div>
      <p className="delivery-active-indicator muted">
        Active section: <strong>{labels[kind]}</strong> · Group:{" "}
        <strong>{info.groupLabel}</strong>
      </p>
    </div>
  );
}
