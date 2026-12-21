"use client";
import { useEffect, useRef, useState } from "react";
import type { components } from "@ppm/contracts/schema";
import { Button, DataTable, Field, Skeleton, StatePanel } from "./ui";
import { Icon, type IconName } from "./icon";
import { ScopedPicker, choiceLabel, permittedChoice } from "./scoped-picker";
import { usePilotApi } from "./pilot-api";
import { apiError } from "./api-error";
import { fetchAllActivePeople, resolveOwnerLabel } from "./people-lookup";
import { ProjectDiagnosisModal, summarizeHealth } from "./project-diagnosis";

type S = components["schemas"];
const healthStates = ["Green", "Amber", "Red", "Unknown"] as const;
type Health = (typeof healthStates)[number];
type HealthFilter = Health | "All" | "Attention";
type ChartMode = "health" | "spend";
const healthOf = (project: S["ProjectMetrics"]): Health =>
  healthStates.includes(project.computed_health as Health)
    ? (project.computed_health as Health)
    : "Unknown";
const bandRank = (health: Health): number =>
  health === "Red" ? 0 : health === "Amber" ? 1 : 2;
const metricOf = (
  project: S["ProjectMetrics"],
  key: string,
): S["Metric"] | undefined => project.metrics.find((m) => m.key === key);
const criticalCount = (project: S["ProjectMetrics"]): number | null => {
  const raw = metricOf(project, "critical")?.value;
  if (raw == null || raw === "") return null;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : null;
};
const formatNumeric = (value: string | number): string =>
  Number(value).toLocaleString(undefined, { maximumFractionDigits: 2 });
const sortReviewQueue = (items: S["ProjectMetrics"][]): S["ProjectMetrics"][] =>
  [...items].sort((a, b) => {
    const bandDiff = bandRank(healthOf(a)) - bandRank(healthOf(b));
    if (bandDiff !== 0) return bandDiff;
    const ac = criticalCount(a);
    const bc = criticalCount(b);
    const aKnown = ac != null && ac > 0;
    const bKnown = bc != null && bc > 0;
    if (aKnown && bKnown && ac !== bc) return bc - ac;
    if (aKnown !== bKnown) return aKnown ? -1 : 1;
    // Within the same band with no positive count, known 0 precedes unknown/missing.
    const aRank = ac === null ? 1 : 0;
    const bRank = bc === null ? 1 : 0;
    if (aRank !== bRank) return aRank - bRank;
    if (a.discrepancy !== b.discrepancy) return a.discrepancy ? -1 : 1;
    const byName = a.name.localeCompare(b.name, undefined, { numeric: true });
    return byName !== 0 ? byName : a.id.localeCompare(b.id);
  });
type SpendRow = {
  id: string;
  label: string;
  value: number | null;
  status: S["Metric"]["status"];
  freshness: S["Metric"]["freshness"];
};
type SpendGroup = {
  currency: string;
  rows: SpendRow[];
  total: number;
  hasMissing: boolean;
  hasPartial: boolean;
  hasNegative: boolean;
  canRing: boolean;
};
function buildSpendGroups(
  projects: S["ProjectMetrics"][],
  totals: S["Metric"][],
  portfolio: string,
  portfolioNames: Map<string, string>,
): SpendGroup[] {
  const byCurrency = new Map<string, Map<string, SpendRow>>();
  const negativeCurrencies = new Set<string>();
  for (const project of projects) {
    const spendMetrics = project.metrics.filter(
      (m) => m.key === "period_spend" || m.key.endsWith("_period_spend"),
    );
    for (const metric of spendMetrics) {
      const currency = metric.unit || "Unknown";
      const rowKey = portfolio ? project.id : project.portfolio_id;
      const rowLabel = portfolio
        ? project.name
        : portfolioNames.get(project.portfolio_id) ||
          `Portfolio ${project.portfolio_id.slice(0, 8)}`;
      const bucket = byCurrency.get(currency) ?? new Map<string, SpendRow>();
      const prev = bucket.get(rowKey);
      const val =
        metric.value == null || metric.value === ""
          ? null
          : Number(metric.value);
      if (val !== null && val < 0) negativeCurrencies.add(currency);
      const status: S["Metric"]["status"] = !prev
        ? metric.status
        : prev.status === "unknown" || metric.status === "unknown"
          ? "unknown"
          : prev.status === "partial" || metric.status === "partial"
            ? "partial"
            : "available";
      const freshness: S["Metric"]["freshness"] = !prev
        ? metric.freshness
        : prev.freshness === "missing" || metric.freshness === "missing"
          ? "missing"
          : prev.freshness === "stale" || metric.freshness === "stale"
            ? "stale"
            : "fresh";
      bucket.set(rowKey, {
        id: rowKey,
        label: rowLabel,
        value:
          val == null
            ? null
            : prev && prev.value === null
              ? null
              : (prev?.value ?? 0) + val,
        status,
        freshness,
      });
      byCurrency.set(currency, bucket);
    }
  }
  if (!byCurrency.size) {
    for (const metric of totals.filter((m) =>
      m.key.endsWith("_period_spend"),
    )) {
      const currency = metric.unit || "Unknown";
      const bucket = byCurrency.get(currency) ?? new Map<string, SpendRow>();
      const val =
        metric.value == null || metric.value === ""
          ? null
          : Number(metric.value);
      if (val !== null && val < 0) negativeCurrencies.add(currency);
      bucket.set(metric.key, {
        id: metric.key,
        label: metric.label,
        value: val,
        status: metric.status,
        freshness: metric.freshness,
      });
      byCurrency.set(currency, bucket);
    }
  }
  return Array.from(byCurrency.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([currency, bucket]) => {
      const rows = Array.from(bucket.values()).sort((a, b) =>
        a.label.localeCompare(b.label, undefined, { numeric: true }),
      );
      const hasMissing = rows.some(
        (r) => r.value === null || r.status === "unknown",
      );
      const hasPartial = rows.some((r) => r.status === "partial");
      const hasNegative =
        negativeCurrencies.has(currency) ||
        rows.some((r) => r.value !== null && r.value < 0);
      const total = rows.reduce((sum, r) => sum + (r.value ?? 0), 0);
      const canRing = !hasMissing && !hasPartial && !hasNegative && total > 0;
      return {
        currency,
        rows,
        total,
        hasMissing,
        hasPartial,
        hasNegative,
        canRing,
      };
    });
}
function dateRange(days: number, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const part = (type: string) =>
    Number(parts.find((value) => value.type === type)?.value);
  // Calendar-day arithmetic stays independent of daylight-saving hour changes.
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

export function WorkspaceHome({
  account,
  sessionCount,
  transport,
}: {
  account: S["AccountView"];
  sessionCount: number;
  transport: typeof fetch;
}) {
  const api = usePilotApi(transport);
  const [snapshot, setSnapshot] = useState<S["CommandSnapshot"] | null>(null);
  const [portfolios, setPortfolios] = useState<S["PageView"] | null>(null);
  const [portfolioError, setPortfolioError] = useState(false);
  const [portfolio, setPortfolio] = useState("");
  const [outsidePortfolio, setOutsidePortfolio] = useState<
    S["RecordView"] | null
  >(null);
  const organization = account.organization_id || "";
  const portfolioRows = portfolios?.items ?? [];
  const extraPortfolio =
    outsidePortfolio?.id === portfolio ? outsidePortfolio : null;
  const selectedPortfolio =
    portfolioRows.find((row) => row.id === portfolio) ?? extraPortfolio;
  const portfolioChoices =
    extraPortfolio && !portfolioRows.some((row) => row.id === extraPortfolio.id)
      ? [...portfolioRows, extraPortfolio]
      : portfolioRows;

  function choosePortfolio(id: string, row?: S["RecordView"]) {
    setPortfolio(id);
    setOutsidePortfolio(row ?? null);
    setFilter("All");
  }
  const [days, setDays] = useState(30);
  const [filter, setFilter] = useState<HealthFilter>("All");
  const [chartMode, setChartMode] = useState<ChartMode>("health");
  const [ownerByProject, setOwnerByProject] = useState<Map<string, string>>(
    () => new Map(),
  );
  const [diagnosing, setDiagnosing] = useState<S["ProjectMetrics"] | null>(
    null,
  );
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const timezone = useRef("UTC");
  const focusHeadingRef = useRef<HTMLHeadingElement>(null);
  const diagnosisOpenerRef = useRef<HTMLButtonElement | null>(null);
  const focusRestoreFrameRef = useRef<number | null>(null);
  useEffect(
    () => () => {
      if (focusRestoreFrameRef.current !== null) {
        window.cancelAnimationFrame(focusRestoreFrameRef.current);
      }
    },
    [],
  );
  useEffect(() => {
    let live = true;
    setPortfolioError(false);
    void api<S["PageView"]>("delivery/portfolios?limit=100")
      .then((data) => {
        if (live) setPortfolios(data);
      })
      .catch(() => {
        if (live) {
          setPortfolios(null);
          setOutsidePortfolio(null);
          setPortfolioError(true);
        }
      });
    return () => {
      live = false;
    };
  }, [api, refresh]);
  useEffect(() => {
    const controller = new AbortController();
    let live = true;
    // Paginated lookup for optional owner display; never fetch per project.
    Promise.all([
      api<S["PageView"]>("delivery/projects?limit=100").catch(() => null),
      fetchAllActivePeople(transport, controller.signal).catch(() => ({
        ok: false,
        names: new Map<string, string>(),
      })),
    ])
      .then(([projectPage, people]) => {
        if (!live) return;
        const map = new Map<string, string>();
        if (projectPage) {
          for (const item of projectPage.items) {
            if (item.data.kind === "projects") {
              map.set(
                item.id,
                resolveOwnerLabel(item.data.owner_id, people.names, people.ok),
              );
            }
          }
        }
        setOwnerByProject(map);
      })
      .catch(() => {
        if (live) setOwnerByProject(new Map());
      });
    return () => {
      live = false;
      controller.abort();
    };
  }, [api, refresh, transport]);
  useEffect(() => {
    if (
      !portfolio ||
      !portfolios ||
      portfolios.items.some((row) => row.id === portfolio)
    )
      return;
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await transport(
          new Request("/api/v1/delivery/portfolios/" + portfolio, {
            signal: controller.signal,
          }),
        );
        if (!response.ok) throw new Error(apiError(null, response.status));
        const row: S["RecordView"] = await response.json();
        if (!controller.signal.aborted)
          setOutsidePortfolio(
            row.id === portfolio &&
              permittedChoice(row, "portfolios", organization, account.id)
              ? row
              : null,
          );
      } catch {
        if (!controller.signal.aborted) setOutsidePortfolio(null);
      }
    })();
    return () => controller.abort();
  }, [account.id, organization, portfolio, portfolios, transport]);
  useEffect(() => {
    let live = true;
    setSnapshot(null);
    setError("");
    async function load() {
      const range = dateRange(days, timezone.current);
      const request = (period: typeof range) =>
        api<S["CommandSnapshot"]>(
          "command/snapshot?" +
            new URLSearchParams({
              ...period,
              ...(portfolio ? { portfolio_id: portfolio } : {}),
            }),
        );
      let data = await request(range);
      if (!live) return;
      timezone.current = data.timezone;
      const organizationRange = dateRange(days, data.timezone);
      // The first snapshot discovers the organization's calendar. Correct its
      // period once when the UTC bootstrap date differs, without an effect loop.
      if (
        organizationRange.start !== range.start ||
        organizationRange.end !== range.end
      ) {
        data = await request(organizationRange);
        if (!live) return;
        timezone.current = data.timezone;
      }
      setSnapshot(data);
    }
    void load().catch((e: Error) => {
      if (live) setError(e.message);
    });
    return () => {
      live = false;
    };
  }, [api, portfolio, days, refresh]);
  const projects = snapshot?.projects || [];
  const amber = Number(snapshot?.amber ?? 30);
  const red = Number(snapshot?.red ?? 60);
  const periodSpend =
    snapshot?.totals.filter((metric) => metric.key.endsWith("_period_spend")) ||
    [];
  const counts = Object.fromEntries(
    healthStates.map((health) => [
      health,
      projects.filter((p) => healthOf(p) === health).length,
    ]),
  ) as Record<Health, number>;
  let chartOffset = 0;
  const chartSlices = healthStates
    .filter((health) => counts[health] > 0)
    .map((health) => {
      const start = chartOffset;
      chartOffset += (counts[health] / projects.length) * 100;
      return `var(--chart-${health.toLowerCase()}) ${start}% ${chartOffset}%`;
    });
  const review = projects.filter(
    (p) =>
      p.discrepancy ||
      healthOf(p) === "Red" ||
      healthOf(p) === "Amber" ||
      (criticalCount(p) ?? 0) > 0,
  );
  const sortedReview = sortReviewQueue(review);
  const portfolioNames = new Map(
    portfolioChoices.map((row) => [row.id, choiceLabel(row, portfolioChoices)]),
  );
  const spendGroups = snapshot
    ? buildSpendGroups(projects, snapshot.totals, portfolio, portfolioNames)
    : [];
  const coverage = projects.length
    ? Math.round(((projects.length - counts.Unknown) / projects.length) * 100)
    : null;
  const visible =
    filter === "Attention"
      ? review
      : projects.filter((p) => filter === "All" || healthOf(p) === filter);
  const commandHref = (targetPortfolio?: string) => {
    const params = new URLSearchParams();
    if (snapshot) {
      params.set("start", snapshot.start);
      params.set("end", snapshot.end);
    }
    // Keep portfolio last so existing links ending in portfolio=<uuid> remain valid.
    if (targetPortfolio) params.set("portfolio", targetPortfolio);
    const query = params.toString();
    return query ? `/command-center?${query}` : "/command-center";
  };
  const metrics: {
    label: string;
    value: number | string | null;
    detail: string;
    icon: IconName;
    filter: HealthFilter;
  }[] = [
    {
      label: "Visible projects",
      value: projects.length,
      detail: "Permission-scoped snapshot",
      icon: "overview",
      filter: "All",
    },
    {
      label: "Need attention",
      value: review.length,
      detail: "Risk or health discrepancy",
      icon: "warning",
      filter: "Attention",
    },
    {
      label: "Healthy projects",
      value: counts.Green,
      detail: "Green computed health",
      icon: "check",
      filter: "Green",
    },
    {
      label: "Health coverage",
      value: coverage == null ? null : `${coverage}%`,
      detail: "Known health / visible projects",
      icon: "coverage",
      filter: "Unknown",
    },
  ];
  return (
    <>
      <section className="page-heading home-heading">
        <div>
          <h1>Welcome, {account.name.split(" ")[0]}.</h1>
          <p className="lead">
            Track project health, spending, and delivery risks in one place.
          </p>
          <div className="home-heading-actions">
            <a
              className="button primary"
              href={commandHref(portfolio || undefined)}
            >
              Open command center <Icon name="arrow" size={17} />
            </a>
            <a className="button secondary" href="/portfolios">
              View portfolios
            </a>
          </div>
        </div>
        <div className="home-heading-summary">
          <Icon name="history" size={18} />
          <div className="home-heading-context">
            <strong>
              {snapshot
                ? new Date(snapshot.computed_at).toLocaleString(undefined, {
                    timeZone: snapshot.timezone,
                  })
                : "Loading snapshot…"}
            </strong>
            <span>
              {snapshot
                ? `${snapshot.timezone} · ${portfolio ? (selectedPortfolio ? choiceLabel(selectedPortfolio, portfolioChoices) : "Selected portfolio") : "All portfolios"} · ${days}d`
                : "Permission-scoped overview"}
            </span>
          </div>
        </div>
      </section>
      <section
        className="portfolio-overview"
        aria-labelledby="portfolio-overview-title"
      >
        <div className="overview-toolbar">
          <div>
            <h2 id="portfolio-overview-title">Portfolio overview</h2>
            <p className="muted">
              Current project health · activity within the selected period.
            </p>
          </div>
          <div className="overview-filters">
            <div style={{ minWidth: 0, maxWidth: "100%" }}>
              <Field label="Portfolio scope">
                <select
                  value={portfolio}
                  style={{ maxWidth: "100%" }}
                  onChange={(event) => choosePortfolio(event.target.value)}
                >
                  <option value="">All portfolios</option>
                  {portfolio && !selectedPortfolio && (
                    <option value={portfolio}>
                      Select a permitted portfolio
                    </option>
                  )}
                  {portfolioChoices.map((row) => (
                    <option value={row.id} key={row.id}>
                      {choiceLabel(row, portfolioChoices)}
                    </option>
                  ))}
                </select>
              </Field>
              {portfolios && portfolios.total > portfolios.items.length && (
                <ScopedPicker
                  key={organization + ":" + account.id}
                  kind="portfolios"
                  organization={organization}
                  user={account.id}
                  transport={transport}
                  selected={selectedPortfolio}
                  onSelect={(row) => choosePortfolio(row.id, row)}
                />
              )}
            </div>
            <Field label="Activity period">
              <select
                value={days}
                onChange={(e) => setDays(Number(e.target.value))}
              >
                <option value={30}>Last 30 days</option>
                <option value={90}>Last 90 days</option>
                <option value={365}>Last 365 days</option>
              </select>
            </Field>
            <Button
              variant="secondary"
              onClick={() => setRefresh((r) => r + 1)}
            >
              Refresh
            </Button>
          </div>
        </div>
        {!portfolios && !portfolioError && (
          <p role="status">Loading portfolio choices…</p>
        )}
        {portfolioError && (
          <p role="alert">
            Portfolio choices are unavailable. Use Refresh to try again.
          </p>
        )}
        <div className="overview-metrics" aria-label="Portfolio statistics">
          {metrics.map((m) => (
            <button
              key={m.label}
              className="overview-metric"
              disabled={!snapshot}
              aria-pressed={filter === m.filter}
              onClick={() => {
                setFilter(m.filter);
                document
                  .getElementById("projects-in-focus")
                  ?.scrollIntoView({ block: "nearest" });
              }}
            >
              <span className="metric-symbol">
                <Icon name={m.icon} size={22} />
              </span>
              <span>
                <span className="metric-label">
                  {m.label}
                  {filter === m.filter && snapshot && (
                    <em className="metric-active-pill">Active</em>
                  )}
                </span>
                <strong>{snapshot ? (m.value ?? "Unavailable") : "—"}</strong>
                <small>
                  {m.detail}
                  {m.filter === "Unknown" ? " · View unknown" : ""}
                </small>
              </span>
            </button>
          ))}
        </div>
      </section>
      {error && (
        <StatePanel
          title="Portfolio snapshot unavailable"
          kind="error"
          action={
            <div className="actions">
              <Button onClick={() => setRefresh((r) => r + 1)}>
                Retry snapshot
              </Button>
              <a className="button secondary" href="/command-center">
                Open scope controls
              </a>
            </div>
          }
        >
          {error} Narrow the portfolio scope if the snapshot exceeds service
          limits.
        </StatePanel>
      )}
      {!snapshot && !error && <Skeleton label="Loading portfolio snapshot" />}
      <div className="overview-grid">
        <section className="panel health-panel" aria-labelledby="health-title">
          <div className="section-heading">
            <div>
              <h2 id="health-title">
                {chartMode === "health"
                  ? "Portfolio health"
                  : "Period spend breakdown"}
              </h2>
              <p className="muted">
                {chartMode === "health"
                  ? "Select a health category to explore its projects."
                  : portfolio
                    ? "Recorded period spend grouped by project; currencies stay separate."
                    : "Recorded period spend grouped by authorized portfolio; currencies stay separate."}
              </p>
            </div>
            <div className="health-panel-aside">
              <div
                className="home-chart-switch"
                role="group"
                aria-label="Portfolio chart view"
              >
                <Button
                  variant={chartMode === "health" ? "primary" : "secondary"}
                  aria-pressed={chartMode === "health"}
                  onClick={() => setChartMode("health")}
                >
                  Health
                </Button>
                <Button
                  variant={chartMode === "spend" ? "primary" : "secondary"}
                  aria-pressed={chartMode === "spend"}
                  onClick={() => setChartMode("spend")}
                >
                  Spend
                </Button>
              </div>
              {chartMode === "health" && (
                <span className="health-total">
                  {snapshot ? projects.length : "—"}
                  <small>visible projects</small>
                </span>
              )}
            </div>
          </div>
          {chartMode === "health" ? (
            <>
              <div className="home-health-layout">
                <div
                  className="home-health-ring"
                  aria-hidden="true"
                  style={{
                    background: chartSlices.length
                      ? `conic-gradient(${chartSlices.join(", ")})`
                      : "var(--surface-alt)",
                  }}
                >
                  <div>
                    <strong>
                      {snapshot && coverage != null ? `${coverage}%` : "—"}
                    </strong>
                    <span>health known</span>
                  </div>
                </div>
                <div className="health-bars">
                  {healthStates.map((health) => (
                    <div className="health-bar-row" key={health}>
                      <button
                        className="health-bar"
                        disabled={!snapshot}
                        aria-pressed={filter === health}
                        onClick={() =>
                          setFilter(filter === health ? "All" : health)
                        }
                        title={`${health}: ${snapshot ? counts[health] : "unavailable"} visible projects`}
                      >
                        <span>
                          <i
                            className={`health-dot health-${health.toLowerCase()}`}
                          />
                          {health === "Unknown"
                            ? "Unknown health"
                            : `${health} health`}
                        </span>
                        <span className="health-track">
                          <span
                            className={`health-fill health-${health.toLowerCase()}`}
                            style={{
                              transform: `scaleX(${snapshot && projects.length ? counts[health] / projects.length : 0})`,
                            }}
                          />
                        </span>
                        <b>{snapshot ? counts[health] : "—"}</b>
                      </button>
                      <span className="health-pct">
                        {snapshot && projects.length
                          ? `${((counts[health] / projects.length) * 100).toFixed(1)}%`
                          : "—"}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
              {snapshot && !projects.length && (
                <p className="muted">
                  No permitted projects in this scope. Health coverage is
                  unavailable until projects have evidence.
                </p>
              )}
              <details>
                <summary>View chart data table</summary>
                <div
                  className="table-scroll"
                  tabIndex={0}
                  role="region"
                  aria-label="Health distribution data"
                >
                  <table>
                    <caption>Computed health across visible projects</caption>
                    <thead>
                      <tr>
                        <th scope="col">Category</th>
                        <th scope="col">Projects</th>
                        <th scope="col">Share</th>
                      </tr>
                    </thead>
                    <tbody>
                      {healthStates.map((health) => (
                        <tr key={health}>
                          <th scope="row">{health}</th>
                          <td>{snapshot ? counts[health] : "Unavailable"}</td>
                          <td>
                            {snapshot && projects.length
                              ? `${((counts[health] / projects.length) * 100).toFixed(1)}%`
                              : "Unavailable"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>
            </>
          ) : (
            <div className="home-spend-view">
              {!snapshot ? (
                <p className="muted">
                  Period spend appears when the snapshot is available.
                </p>
              ) : !spendGroups.length ? (
                <p className="muted">
                  No period spend metrics are available in this scope.
                </p>
              ) : (
                spendGroups.map((group) => {
                  const palette = [
                    "var(--chart-green)",
                    "var(--chart-amber)",
                    "var(--chart-red)",
                    "var(--chart-unknown)",
                  ];
                  let offset = 0;
                  const slices = group.canRing
                    ? group.rows.map((row, idx) => {
                        const start = offset;
                        offset += ((row.value ?? 0) / group.total) * 100;
                        return `${palette[idx % palette.length]} ${start}% ${offset}%`;
                      })
                    : [];
                  return (
                    <div className="home-spend-group" key={group.currency}>
                      <div className="home-spend-group-head">
                        <h3>{group.currency}</h3>
                        <span className="muted">
                          {group.hasMissing
                            ? "Total unavailable (missing inputs)"
                            : `${formatNumeric(group.total)} ${group.currency}${group.hasPartial ? " (partial)" : ""}${group.hasNegative ? " (includes adjustment)" : ""}`}
                        </span>
                      </div>
                      {group.canRing ? (
                        <div
                          className="home-health-ring home-spend-ring"
                          aria-hidden="true"
                          style={{
                            background: `conic-gradient(${slices.join(", ")})`,
                          }}
                        >
                          <div>
                            <strong>{formatNumeric(group.total)}</strong>
                            <span>{group.currency}</span>
                          </div>
                        </div>
                      ) : (
                        <p className="muted home-spend-note">
                          Signed text shown — adjustments, missing, partial or
                          nonpositive totals do not use ring shares.
                        </p>
                      )}
                      <div
                        className="table-scroll"
                        tabIndex={0}
                        role="region"
                        aria-label={`${group.currency} period spend breakdown`}
                      >
                        <table>
                          <thead>
                            <tr>
                              <th scope="col">
                                {portfolio ? "Project" : "Portfolio"}
                              </th>
                              <th scope="col">Period spend</th>
                              <th scope="col">Status</th>
                              {group.canRing && <th scope="col">Share</th>}
                            </tr>
                          </thead>
                          <tbody>
                            {group.rows.map((row) => (
                              <tr key={row.id}>
                                <th scope="row">{row.label}</th>
                                <td>
                                  {row.value === null
                                    ? "Unavailable"
                                    : `${formatNumeric(row.value)} ${group.currency}`}
                                </td>
                                <td>
                                  {row.status === "partial"
                                    ? "Partial"
                                    : row.status === "unknown"
                                      ? "Unavailable"
                                      : "Available"}{" "}
                                  · {row.freshness}
                                </td>
                                {group.canRing && (
                                  <td>
                                    {`${(((row.value ?? 0) / group.total) * 100).toFixed(1)}%`}
                                  </td>
                                )}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}
          <a className="text-action" href="/projects">
            View underlying projects <Icon name="arrow" size={17} />
          </a>
        </section>
        <section
          className="panel home-priority"
          aria-labelledby="home-priority-title"
        >
          <div className="section-heading">
            <div>
              <h2 id="home-priority-title">Projects to review</h2>
              <p>Risk signals and differences from reported health.</p>
            </div>
            <span
              className="home-priority-count"
              aria-label={
                snapshot
                  ? `${review.length} projects to review`
                  : "Review count unavailable"
              }
            >
              {snapshot ? review.length : "—"}
            </span>
          </div>
          {snapshot && sortedReview.length > 0 ? (
            <ul>
              {sortedReview.slice(0, 3).map((project) => {
                const health = healthOf(project);
                const overdue = criticalCount(project);
                const cause =
                  overdue !== null && overdue > 0
                    ? `${health} · ${overdue} overdue critical ${overdue === 1 ? "milestone" : "milestones"}${project.discrepancy ? " · Discrepancy" : ""}`
                    : overdue === null
                      ? `${health} · Overdue count unavailable${project.discrepancy ? ` · Reported ${project.reported_health}` : ""}`
                      : project.discrepancy
                        ? `${health} · Reported ${project.reported_health} · Evidence ${health}`
                        : `${health} computed health`;
                return (
                  <li key={project.id}>
                    <a href={commandHref(project.portfolio_id)}>
                      <span className="home-priority-icon">
                        <Icon name="warning" size={17} />
                      </span>
                      <span>
                        <strong>{project.name}</strong>
                        <small>{cause}</small>
                      </span>
                      <Icon name="arrow" size={16} />
                    </a>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p>
              {snapshot
                ? "No review signals in this scope."
                : "Review items appear when the snapshot is available."}
            </p>
          )}
          <div className="home-priority-actions">
            {snapshot && review.length > 0 && (
              <button
                type="button"
                className="home-priority-action"
                onClick={() => {
                  setFilter("Attention");
                  focusHeadingRef.current?.scrollIntoView({ block: "nearest" });
                  focusHeadingRef.current?.focus();
                }}
              >
                Show all {review.length} to review
              </button>
            )}
            <a
              className="text-action"
              href={commandHref(portfolio || undefined)}
            >
              Review in command center <Icon name="arrow" size={17} />
            </a>
          </div>
        </section>
      </div>
      <section
        className="panel focus-projects"
        id="projects-in-focus"
        aria-labelledby="focus-title"
      >
        <div className="section-heading">
          <div>
            <h2 id="focus-title" ref={focusHeadingRef} tabIndex={-1}>
              Projects in focus
            </h2>
            <p className="muted" role="status">
              {snapshot
                ? `${visible.length} of ${projects.length} visible projects · ${filter === "All" ? "All health categories" : filter === "Attention" ? "Risk or health discrepancy" : `${filter} health`}`
                : "Projects appear when your snapshot is available."}
            </p>
          </div>
          {filter !== "All" && (
            <Button variant="secondary" onClick={() => setFilter("All")}>
              Show all health categories
            </Button>
          )}
        </div>
        {snapshot && (
          <DataTable
            key={portfolio}
            rows={visible}
            rowKey={(p) => p.id}
            caption="Projects in focus"
            searchText={(p) => {
              const d = summarizeHealth(p, amber, red);
              const owner = ownerByProject.get(p.id) ?? "Unavailable";
              return `${p.name} ${owner} ${healthOf(p)} ${p.reported_health} ${d.reason} ${d.solution}`;
            }}
            pageSize={5}
            columns={[
              {
                key: "name",
                label: "Project",
                sort: (p) => p.name,
                render: (p) => (
                  <a className="project-link" href={`/projects/${p.id}`}>
                    {p.name}
                    <Icon name="arrow" size={16} />
                  </a>
                ),
              },
              {
                key: "owner",
                label: "Owner",
                sort: (p) => ownerByProject.get(p.id) ?? "Unavailable",
                render: (p) => (
                  <span>{ownerByProject.get(p.id) ?? "Unavailable"}</span>
                ),
              },
              {
                key: "health",
                label: "Computed health",
                sort: (p) => healthOf(p),
                render: (p) => (
                  <span
                    className={`health-label health-label-${healthOf(p).toLowerCase()}`}
                  >
                    <i
                      className={`health-dot health-${healthOf(p).toLowerCase()}`}
                    />
                    {healthOf(p)}
                  </span>
                ),
              },
              {
                key: "evidence",
                label: "Evidence health",
                render: (p) => {
                  const m = metricOf(p, "health");
                  return (
                    <span title={m?.explanation}>
                      {m?.value == null
                        ? "Unavailable"
                        : `${Number(m.value).toLocaleString(undefined, { maximumFractionDigits: 1 })} ${m.unit}`}
                    </span>
                  );
                },
              },
              {
                key: "budget",
                label: "Budget used",
                render: (p) => {
                  const m = metricOf(p, "usage");
                  if (!m || m.value == null || m.value === "") {
                    return (
                      <span
                        className="muted"
                        title={
                          m?.explanation || "Budget denominator unavailable"
                        }
                      >
                        Unavailable
                      </span>
                    );
                  }
                  const pct = Number(m.value);
                  return (
                    <div className="budget-used-cell" title={m.explanation}>
                      <div className="budget-used-track" aria-hidden="true">
                        <span
                          className={
                            pct > 100
                              ? "budget-used-over"
                              : "budget-used-normal"
                          }
                          style={{
                            width: `${Math.min(100, Math.max(0, pct))}%`,
                          }}
                        />
                      </div>
                      <strong>{formatNumeric(pct)}%</strong>
                    </div>
                  );
                },
              },
              {
                key: "reported",
                label: "Reported health",
                render: (p) => (
                  <span>
                    {p.reported_health}
                    {p.discrepancy && (
                      <small className="discrepancy-note">
                        Review discrepancy
                      </small>
                    )}
                  </span>
                ),
              },
              {
                key: "cause",
                label: "Cause & solution",
                render: (p) => {
                  const d = summarizeHealth(p, amber, red);
                  return (
                    <div className="health-cause">
                      <strong>{d.reason}</strong>
                      <small>{d.solution}</small>
                    </div>
                  );
                },
              },
              {
                key: "diagnosis",
                label: "AI / ML",
                render: (p) => (
                  <Button
                    variant="secondary"
                    aria-label={`Diagnose ${p.name}`}
                    onClick={(event) => {
                      if (focusRestoreFrameRef.current !== null) {
                        window.cancelAnimationFrame(
                          focusRestoreFrameRef.current,
                        );
                        focusRestoreFrameRef.current = null;
                      }
                      diagnosisOpenerRef.current = event.currentTarget;
                      setDiagnosing(p);
                    }}
                  >
                    Diagnose
                  </Button>
                ),
              },
            ]}
          />
        )}
        <a className="text-action" href="/projects">
          View all projects <Icon name="arrow" size={17} />
        </a>
        {snapshot && (
          <details className="snapshot-notes">
            <summary>Sources & metric definitions</summary>
            <p>
              {snapshot.scope} Health categories use the server's versioned
              metric policy; the chart counts all visible projects. Coverage is
              the percentage with a known category. Unknown is not healthy or
              zero. Attention includes Amber or Red health and reported health
              discrepancies.
            </p>
            {snapshot.limitations.map((note) => (
              <p key={note}>{note}</p>
            ))}
            <p>
              Metric version: {snapshot.metric_version} · Policy revision:{" "}
              {snapshot.policy_revision}
            </p>
            {snapshot.totals
              .filter((m) => m.key.endsWith("_period_spend"))
              .map((m) => (
                <p key={m.key}>
                  <strong>
                    {m.label}: {m.value ?? "Unavailable"} {m.unit}
                  </strong>{" "}
                  · {m.period} · {m.status} · {m.freshness}
                  <br />
                  {m.explanation}
                  <br />
                  Source: {m.source}
                </p>
              ))}
          </details>
        )}
      </section>
      <div className="overview-grid home-details">
        {snapshot && (
          <section
            className="panel period-spend"
            aria-labelledby="period-spend-title"
          >
            <div className="period-spend-heading">
              <h2 id="period-spend-title">Recorded spend in period</h2>
              <p className="muted">
                Separate currency totals. Partial ledgers may omit spending;
                zero means no recorded spend.
              </p>
            </div>
            {periodSpend.length ? (
              <div className="period-spend-values">
                {periodSpend.map((metric) => (
                  <div className="period-spend-value" key={metric.key}>
                    <strong>
                      {metric.value == null
                        ? "Unavailable"
                        : Number(metric.value).toLocaleString(undefined, {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })}{" "}
                      {metric.unit}
                    </strong>
                    <small className="spend-quality">
                      {metric.status === "partial"
                        ? "Partial ledger"
                        : metric.status === "unknown"
                          ? "Unavailable"
                          : "Available"}{" "}
                      · Source {metric.freshness}
                    </small>
                  </div>
                ))}
              </div>
            ) : (
              <p className="muted">
                No financial totals are available in this scope. Recorded
                spending appears for permitted projects with a currency.
              </p>
            )}
          </section>
        )}
        <section className="panel access-panel">
          <h2>Workspace access</h2>
          <dl className="access-list">
            <div>
              <dt>
                <Icon name="account" size={18} />
                Account role
              </dt>
              <dd>{account.role}</dd>
            </div>
            <div>
              <dt>
                <Icon name="portfolios" size={18} />
                Connected organizations
              </dt>
              <dd>{account.organizations.length}</dd>
            </div>
            <div>
              <dt>
                <Icon name="monitor" size={18} />
                Active sessions
              </dt>
              <dd>{sessionCount}</dd>
            </div>
          </dl>
          <p className="muted">Sessions returned by the service, up to 100.</p>
          <a className="text-action" href="/account">
            Manage account <Icon name="arrow" size={17} />
          </a>
          {account.role === "Admin" && (
            <a className="text-action" href="/account#members">
              Manage members <Icon name="arrow" size={17} />
            </a>
          )}
        </section>
      </div>
      {snapshot && (
        <p className="snapshot-meta">
          Snapshot{" "}
          {new Date(snapshot.computed_at).toLocaleString(undefined, {
            timeZone: snapshot.timezone,
          })}{" "}
          · {snapshot.timezone}. Health is current, not a historical trend.
          Activity: {snapshot.start} to {snapshot.end} (end excluded).
        </p>
      )}
      <section className="panel quick-links" aria-labelledby="continue-title">
        <div>
          <h2 id="continue-title">Continue your work</h2>
          <p className="muted">Your next task, one step away.</p>
        </div>
        {(
          [
            ["Projects", "/projects", "projects", "Plan and track delivery"],
            [
              "Assessments",
              "/assessments",
              "assessments",
              "Continue an assessment",
            ],
            ["Documents", "/documents", "documents", "Find your evidence"],
            ["Resources", "/resources", "resources", "Review team capacity"],
          ] as const
        ).map(([label, href, icon, detail]) => (
          <a key={href} href={href}>
            <Icon name={icon} />
            <span>
              <b>{label}</b>
              <small>{detail}</small>
            </span>
            <Icon name="arrow" size={16} />
          </a>
        ))}
      </section>
      <ProjectDiagnosisModal
        project={diagnosing}
        organizationId={account.organization_id}
        amber={amber}
        red={red}
        transport={transport}
        onClose={() => {
          const opener = diagnosisOpenerRef.current;
          diagnosisOpenerRef.current = null;
          setDiagnosing(null);
          if (focusRestoreFrameRef.current !== null) {
            window.cancelAnimationFrame(focusRestoreFrameRef.current);
          }
          focusRestoreFrameRef.current = window.requestAnimationFrame(() => {
            focusRestoreFrameRef.current = null;
            if (!opener || !opener.isConnected) {
              focusHeadingRef.current?.focus();
            }
          });
        }}
      />
    </>
  );
}
