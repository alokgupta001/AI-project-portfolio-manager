"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { apiError } from "./api-error";
import { createApiClient } from "@ppm/contracts";
import type { components } from "@ppm/contracts/schema";
import { Badge, Button, Field, Modal, ChartFrame, StatePanel } from "./ui";
import { useLiveWorkspace } from "./live-workspace";
import { useLiveJobs } from "./live-jobs";
import { RecordEditor } from "./delivery";
import { ScopedPicker, choiceLabel, permittedChoice } from "./scoped-picker";
import { fetchAllActivePeople, resolveOwnerLabel } from "./people-lookup";
import type { Kind } from "./delivery-fields";

type S = components["schemas"];
type Snapshot = S["CommandSnapshot"];
type Metric = S["Metric"];
type Project = S["ProjectMetrics"];
type Row = S["RecordView"];
type Dashboard = "Executive" | "Delivery" | "Risk" | "Resource";

class CommandRequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}
type HealthOrder = "lowest" | "name";
type HealthFilter = "All" | "Green" | "Amber" | "Red" | "Unknown";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const HEALTH_ORDER = ["Green", "Amber", "Red", "Unknown"] as const;

const formatDecimalString = (raw: string): string => {
  const neg = raw.startsWith("-");
  const clean = neg ? raw.slice(1) : raw;
  const [intPart, fracPart] = clean.split(".");
  if (
    !/^\d+$/.test(intPart) ||
    (fracPart !== undefined && !/^\d+$/.test(fracPart))
  ) {
    return Number(raw).toLocaleString(undefined, { maximumFractionDigits: 6 });
  }
  const grouped = Number(intPart).toLocaleString(undefined, {
    maximumFractionDigits: 0,
  });
  const trimmedFrac = fracPart ? fracPart.replace(/0+$/, "") : "";
  const decimalSeparator =
    new Intl.NumberFormat(undefined)
      .formatToParts(1.1)
      .find((part) => part.type === "decimal")?.value ?? ".";
  const body = trimmedFrac
    ? `${grouped}${decimalSeparator}${trimmedFrac}`
    : grouped;
  return neg ? `-${body}` : body;
};

const number = (v: string | number | null | undefined) =>
  v == null ? "Unknown" : formatDecimalString(String(v));

function formatMetricValue(metric: Metric | undefined): string {
  if (!metric || metric.value == null) return "Unknown";
  return formatDecimalString(String(metric.value));
}

function subtractDecimals(a: string, b: string): string {
  const parse = (raw: string) => {
    const neg = raw.trim().startsWith("-");
    const abs = neg ? raw.trim().slice(1) : raw.trim();
    const [whole, frac = ""] = abs.split(".");
    return { neg, whole, frac };
  };
  const pa = parse(a);
  const pb = parse(b);
  if (!/^\d+$/.test(pa.whole) || !/^\d*$/.test(pa.frac))
    return String(Number(a) - Number(b));
  if (!/^\d+$/.test(pb.whole) || !/^\d*$/.test(pb.frac))
    return String(Number(a) - Number(b));
  const scale = Math.max(pa.frac.length, pb.frac.length);
  const factor = BigInt(10) ** BigInt(scale);
  const toScaled = (p: { neg: boolean; whole: string; frac: string }) => {
    const mag =
      BigInt(p.whole) * factor + BigInt(p.frac.padEnd(scale, "0") || "0");
    return p.neg ? -mag : mag;
  };
  const diff = toScaled(pa) - toScaled(pb);
  const neg = diff < BigInt(0);
  const abs = neg ? -diff : diff;
  const whole = abs / factor;
  const frac = (abs % factor)
    .toString()
    .padStart(scale, "0")
    .replace(/0+$/, "");
  return `${neg ? "-" : ""}${whole.toString()}${frac ? `.${frac}` : ""}`;
}

function metricByKey(project: Project, key: string): Metric | undefined {
  return project.metrics.find((m) => m.key === key);
}

function isAbortError(err: unknown): boolean {
  return (
    (err instanceof DOMException || err instanceof Error) &&
    err.name === "AbortError"
  );
}

function isValidIsoDate(raw: string): boolean {
  if (!DATE_RE.test(raw)) return false;
  const [y, m, d] = raw.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

function defaultDates() {
  return {
    start: new Date().toISOString().slice(0, 8) + "01",
    end: new Date(Date.now() + 28 * 86400000).toISOString().slice(0, 10),
  };
}

function parseInitialScope(search: string): {
  start: string;
  end: string;
  portfolio: string;
  invalidError: string;
} {
  const defaults = defaultDates();
  const params = new URLSearchParams(search);
  const portfolios = params.getAll("portfolio");
  const starts = params.getAll("start");
  const ends = params.getAll("end");

  if (portfolios.length > 1) {
    return {
      ...defaults,
      portfolio: "",
      invalidError:
        "Repeated portfolio filter in the URL. Reset filters to load your default view.",
    };
  }
  const portfolio = portfolios[0] ?? "";
  if (portfolios.length === 1 && (!portfolio || !UUID_RE.test(portfolio))) {
    return {
      ...defaults,
      portfolio: "",
      invalidError:
        "Invalid portfolio filter in the URL. Reset filters to load your default view.",
    };
  }
  if (starts.length > 1 || ends.length > 1) {
    return {
      ...defaults,
      portfolio,
      invalidError:
        "Repeated date filter in the URL. Reset filters to load your default view.",
    };
  }
  if (starts.length !== ends.length) {
    return {
      ...defaults,
      portfolio,
      invalidError:
        "Supply both start and end dates together. Reset filters to load your default view.",
    };
  }
  if (starts.length === 1) {
    const s = starts[0];
    const e = ends[0];
    if (!isValidIsoDate(s) || !isValidIsoDate(e)) {
      return {
        ...defaults,
        portfolio,
        invalidError:
          "Invalid calendar date in the URL. Reset filters to load your default view.",
      };
    }
    const days = (Date.parse(e) - Date.parse(s)) / 86_400_000;
    if (days < 1 || days > 366) {
      return {
        ...defaults,
        portfolio,
        invalidError:
          "Date range must span 1 to 366 days (end excluded). Reset filters to load your default view.",
      };
    }
    return { start: s, end: e, portfolio, invalidError: "" };
  }
  return { ...defaults, portfolio, invalidError: "" };
}

function sortProjectsForHealth(
  projects: Project[],
  order: HealthOrder,
): Project[] {
  return [...projects].sort((a, b) => {
    const av = metricByKey(a, "health")?.value;
    const bv = metricByKey(b, "health")?.value;
    const aKnown = av != null;
    const bKnown = bv != null;
    if (aKnown !== bKnown) return aKnown ? -1 : 1;
    if (order === "lowest" && aKnown && bKnown) {
      const diff = Number(av) - Number(bv);
      if (diff !== 0) return diff;
    }
    const byName = a.name.localeCompare(b.name, undefined, { numeric: true });
    return byName !== 0 ? byName : a.id.localeCompare(b.id);
  });
}

function groupCurrencyTotals(totals: Metric[]) {
  const map = new Map<
    string,
    {
      currency: string;
      budget?: Metric;
      periodSpend?: Metric;
      spend?: Metric;
      usage?: Metric;
    }
  >();
  for (const m of totals) {
    const match = m.key.match(
      /^([A-Z0-9]+)_(budget|period_spend|spend|usage)$/,
    );
    if (!match) continue;
    const [, currency, kind] = match;
    const row = map.get(currency) ?? { currency };
    if (kind === "budget") row.budget = m;
    else if (kind === "period_spend") row.periodSpend = m;
    else if (kind === "spend") row.spend = m;
    else if (kind === "usage") row.usage = m;
    map.set(currency, row);
  }
  return Array.from(map.values()).sort((a, b) =>
    a.currency.localeCompare(b.currency),
  );
}

function localIsoToday(timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === "year")?.value ?? "1970";
  const m = parts.find((p) => p.type === "month")?.value ?? "01";
  const d = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${y}-${m}-${d}`;
}

function healthClass(health: string): string {
  return ["Green", "Amber", "Red", "Unknown"].includes(health)
    ? health.toLowerCase()
    : "unknown";
}

export function CommandCenter({
  account,
  transport,
}: {
  account: S["AccountView"];
  transport: typeof fetch;
}) {
  const initialScope = useMemo(
    () => parseInitialScope(window.location.search),
    [],
  );
  const [start, setStart] = useState(initialScope.start);
  const [end, setEnd] = useState(initialScope.end);
  const [portfolio, setPortfolio] = useState(initialScope.portfolio);
  const [urlInvalidError, setUrlInvalidError] = useState(
    initialScope.invalidError,
  );
  const [dashboard, setDashboard] = useState<Dashboard>("Executive");
  const [healthOrder, setHealthOrder] = useState<HealthOrder>("lowest");
  const [riskFilter, setRiskFilter] = useState<HealthFilter>("All");
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [portfolios, setPortfolios] = useState<Row[]>([]);
  const [peopleNames, setPeopleNames] = useState<Map<string, string>>(
    () => new Map(),
  );
  const [peopleLoadedOk, setPeopleLoadedOk] = useState<boolean | null>(null);
  const [peopleSeq, setPeopleSeq] = useState(0);
  const [portfolioTotal, setPortfolioTotal] = useState(0);
  const [outsidePortfolio, setOutsidePortfolio] = useState<Row | null>(null);
  const [views, setViews] = useState<Row[]>([]);
  const [viewTotal, setViewTotal] = useState(0);
  const [viewName, setViewName] = useState("");
  const [selectedView, setSelectedView] = useState<Row | null>(null);
  const organization = account.organization_id || "";
  const currentView =
    views.find((row) => row.id === selectedView?.id) ?? selectedView;
  const currentPortfolio =
    portfolios.find((row) => row.id === portfolio) ??
    (outsidePortfolio?.id === portfolio ? outsidePortfolio : null);
  const [resetSeq, setResetSeq] = useState(0);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [evidence, setEvidence] = useState<Metric | null>(null);
  const [editor, setEditor] = useState<{
    kind: Kind;
    row: Row | null;
    projectId?: string;
  } | null>(null);

  const requestId = useRef(0);
  const exportId = useRef(0);
  const refreshAborts = useRef<Set<AbortController>>(new Set());
  const exportAbort = useRef<AbortController | null>(null);
  const activeRef = useRef(true);
  const scopeKey = `${account.organization_id ?? ""}|${start}|${end}|${portfolio}`;
  const scopeRef = useRef(scopeKey);
  scopeRef.current = scopeKey;

  useEffect(() => {
    const controller = new AbortController();
    let live = true;
    setPeopleNames(new Map());
    setPeopleLoadedOk(null);
    void fetchAllActivePeople(transport, controller.signal)
      .then((res) => {
        if (!live) return;
        setPeopleNames(res.names);
        setPeopleLoadedOk(res.ok);
      })
      .catch(() => {
        if (live) setPeopleLoadedOk(false);
      });
    return () => {
      live = false;
      controller.abort();
    };
  }, [organization, peopleSeq, transport]);

  useEffect(() => {
    activeRef.current = true;
    const controllers = refreshAborts.current;
    return () => {
      activeRef.current = false;
      requestId.current += 1;
      exportId.current += 1;
      controllers.forEach((c) => c.abort());
      controllers.clear();
      exportAbort.current?.abort();
    };
  }, []);

  useEffect(() => {
    const controllers = refreshAborts.current;
    return () => {
      requestId.current += 1;
      controllers.forEach((c) => c.abort());
      controllers.clear();
    };
  }, [account.organization_id]);

  const client = useMemo(
    () => createApiClient(window.location.origin, transport),
    [transport],
  );
  const api = useCallback(
    async <T,>(
      path: string,
      method = "GET",
      body?: unknown,
      revision?: number,
      signal?: AbortSignal,
    ): Promise<T> => {
      const r = await transport(
        new Request(window.location.origin + "/api/v1" + path, {
          method,
          signal,
          headers: {
            "content-type": "application/json",
            "idempotency-key": crypto.randomUUID(),
            ...(revision == null ? {} : { "if-match": String(revision) }),
          },
          body: body === undefined ? undefined : JSON.stringify(body),
        }),
      );
      if (!r.ok) {
        const e = await r.json().catch(() => null);
        throw new CommandRequestError(apiError(e, r.status), r.status);
      }
      return r.json();
    },
    [transport],
  );

  const refresh = useCallback(async () => {
    setPeopleSeq((n) => n + 1);
    if (urlInvalidError) {
      requestId.current += 1;
      refreshAborts.current.forEach((c) => c.abort());
      refreshAborts.current.clear();
      setSnapshot(null);
      setBusy(false);
      return;
    }
    const id = ++requestId.current;
    // Keep prior same-org requests alive on the wire and discard late responses via
    // requestId/scopeRef guards; abort all on invalid URL, org change, or unmount.
    const controller = new AbortController();
    refreshAborts.current.add(controller);
    const expectedScope = scopeRef.current;

    setBusy(true);
    setError("");
    setSnapshot(null);
    setEvidence(null);
    try {
      const query = new URLSearchParams({
        start,
        end,
        ...(portfolio ? { portfolio_id: portfolio } : {}),
      });
      const [data, p, v] = await Promise.all([
        api<Snapshot>(
          "/command/snapshot?" + query,
          "GET",
          undefined,
          undefined,
          controller.signal,
        ),
        api<S["PageView"]>(
          "/delivery/portfolios?limit=100",
          "GET",
          undefined,
          undefined,
          controller.signal,
        ),
        api<S["PageView"]>(
          "/delivery/saved_views?limit=100",
          "GET",
          undefined,
          undefined,
          controller.signal,
        ),
      ]);
      if (
        !activeRef.current ||
        id !== requestId.current ||
        scopeRef.current !== expectedScope
      ) {
        return;
      }
      let extraPortfolio: Row | null = null;
      if (
        portfolio &&
        UUID_RE.test(portfolio) &&
        !p.items.some((item) => item.id === portfolio)
      ) {
        extraPortfolio = await api<Row>(
          `/delivery/portfolios/${portfolio}`,
          "GET",
          undefined,
          undefined,
          controller.signal,
        ).catch(() => null);
        if (
          !activeRef.current ||
          id !== requestId.current ||
          scopeRef.current !== expectedScope
        ) {
          return;
        }
      }
      setSnapshot(data);
      setPortfolios(p.items);
      setPortfolioTotal(p.total);
      setOutsidePortfolio(
        extraPortfolio?.id === portfolio &&
          permittedChoice(
            extraPortfolio,
            "portfolios",
            organization,
            account.id,
          )
          ? extraPortfolio
          : null,
      );
      setViews(v.items);
      setViewTotal(v.total);
    } catch (e) {
      if (
        !activeRef.current ||
        id !== requestId.current ||
        scopeRef.current !== expectedScope ||
        isAbortError(e)
      ) {
        return;
      }
      if (
        e instanceof CommandRequestError &&
        (e.status === 401 || e.status === 403)
      ) {
        setPortfolios([]);
        setPortfolioTotal(0);
        setOutsidePortfolio(null);
        setViews([]);
        setViewTotal(0);
        setSelectedView(null);
      }
      setError((e as Error).message);
    } finally {
      refreshAborts.current.delete(controller);
      if (
        activeRef.current &&
        id === requestId.current &&
        scopeRef.current === expectedScope
      ) {
        setBusy(false);
      }
    }
  }, [account.id, api, end, organization, portfolio, start, urlInvalidError]);

  const manualFreshness = useLiveWorkspace(
    transport,
    account.organization_id || "",
    refresh,
  );
  const liveSyncStatus = useLiveJobs(refresh, transport);

  useEffect(() => {
    void refresh();
    return () => {
      requestId.current += 1;
    };
  }, [refresh, resetSeq]);

  useEffect(() => {
    return () => {
      exportId.current += 1;
      exportAbort.current?.abort();
    };
  }, [scopeKey, urlInvalidError]);

  function resetFilters() {
    const defaults = defaultDates();
    setUrlInvalidError("");
    setStart(defaults.start);
    setEnd(defaults.end);
    setPortfolio("");
    setDashboard("Executive");
    setSelectedView(null);
    setError("");
    setNotice("");
    setResetSeq((n) => n + 1);
    window.history.replaceState(null, "", "/command-center");
  }

  async function saveView(archive = false) {
    setError("");
    setNotice("");
    const expectedScope = scopeRef.current;
    const row = currentView;
    try {
      if (archive && !row) return;
      const data =
        archive && row
          ? { ...row.data, archived: true }
          : {
              kind: "saved_views",
              name: viewName,
              user_id: account.id,
              portfolio_id: portfolio || null,
              start_date: start,
              end_date: end,
              dashboard,
            };
      await api(
        "/delivery/saved_views" + (archive && row ? "/" + row.id : ""),
        archive ? "PATCH" : "POST",
        data,
        archive ? row?.revision : undefined,
      );
      if (!activeRef.current || scopeRef.current !== expectedScope) return;
      setNotice(archive ? "Saved view removed." : "Personal view saved.");
      setSelectedView(null);
      await refresh();
    } catch (e) {
      if (!activeRef.current || scopeRef.current !== expectedScope) return;
      setError((e as Error).message);
    }
  }

  const selectedViewId = selectedView?.id;
  useEffect(() => {
    if (!selectedViewId || views.some((row) => row.id === selectedViewId))
      return;
    const controller = new AbortController();
    void (async () => {
      try {
        const result = await transport(
          new Request("/api/v1/delivery/saved_views/" + selectedViewId, {
            signal: controller.signal,
          }),
        );
        let row: Row | null = null;
        if (result.ok) {
          const returned: Row = await result.json();
          if (
            returned.id === selectedViewId &&
            permittedChoice(returned, "saved_views", organization, account.id)
          )
            row = returned;
        } else if (![401, 403, 404, 410].includes(result.status)) {
          throw new Error(apiError(null, result.status));
        }
        if (!controller.signal.aborted)
          setSelectedView((current) =>
            current?.id === selectedViewId ? row : current,
          );
      } catch (problem) {
        if (!controller.signal.aborted)
          setNotice(
            problem instanceof Error
              ? problem.message
              : "Personal view could not be verified.",
          );
      }
    })();
    return () => controller.abort();
  }, [account.id, organization, selectedViewId, transport, views]);

  function choosePortfolio(id: string, row?: Row) {
    setUrlInvalidError("");
    setPortfolio(id);
    setOutsidePortfolio(row ?? null);
  }

  function chooseView(row: Row | null) {
    setSelectedView(row);
    if (row?.data.kind !== "saved_views") return;
    setUrlInvalidError("");
    setStart(row.data.start_date);
    setEnd(row.data.end_date);
    setPortfolio(row.data.portfolio_id || "");
    setDashboard(row.data.dashboard || "Executive");
  }

  async function exportSnapshot() {
    // Revalidate live authorization before generating the downloadable DTO.
    const eid = ++exportId.current;
    const expectedScope = scopeRef.current;
    exportAbort.current?.abort();
    const controller = new AbortController();
    exportAbort.current = controller;
    try {
      const query = new URLSearchParams({
        start,
        end,
        ...(portfolio ? { portfolio_id: portfolio } : {}),
      });
      const current = await api<Snapshot>(
        "/command/snapshot?" + query,
        "GET",
        undefined,
        undefined,
        controller.signal,
      );
      if (
        !activeRef.current ||
        eid !== exportId.current ||
        scopeRef.current !== expectedScope ||
        controller.signal.aborted
      ) {
        return;
      }
      setSnapshot(current);
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(current, null, 2)], {
          type: "application/json",
        }),
      );
      const a = document.createElement("a");
      a.href = url;
      a.download = "command-center.json";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      if (
        !activeRef.current ||
        eid !== exportId.current ||
        scopeRef.current !== expectedScope ||
        isAbortError(e)
      ) {
        return;
      }
      setError((e as Error).message);
      setSnapshot(null);
    }
  }

  function metricsTable(ms: Metric[]) {
    return (
      <div
        className="table-scroll"
        tabIndex={0}
        role="region"
        aria-label="Metric data"
      >
        <table>
          <thead>
            <tr>
              <th>Metric / source</th>
              <th>Value / unit</th>
              <th>Period</th>
              <th>Quality / freshness</th>
              <th>Evidence</th>
            </tr>
          </thead>
          <tbody>
            {ms.map((m) => (
              <tr key={m.key}>
                <th scope="row">
                  {m.label}
                  <small>{m.source}</small>
                </th>
                <td>
                  {number(m.value)} {m.unit}
                </td>
                <td>{m.period}</td>
                <td>
                  {m.status} · {m.freshness}
                  <small>
                    {m.source_updated_at
                      ? new Date(m.source_updated_at).toLocaleString()
                      : "No source timestamp"}{" "}
                    · coverage {number(m.coverage_percent)}%
                  </small>
                </td>
                <td>
                  <Button onClick={() => setEvidence(m)}>
                    Inspect {m.label}
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  const names = new Map(snapshot?.projects.map((p) => [p.id, p.name]) || []);
  const editable = new Set(
    snapshot?.projects.filter((p) => p.can_edit).map((p) => p.id) || [],
  );
  const filteredRecords =
    snapshot?.records.filter((r) =>
      dashboard === "Risk"
        ? r.data.kind === "risks"
        : dashboard === "Delivery"
          ? ["milestones", "blockers", "dependencies"].includes(r.data.kind)
          : r.data.kind === "benefits",
    ) || [];

  const healthTotalMetric = snapshot?.totals.find((m) => m.key === "health");
  const currencyRows = snapshot ? groupCurrencyTotals(snapshot.totals) : [];
  const criticalMetrics = snapshot
    ? snapshot.projects.map((p) => metricByKey(p, "critical")?.value)
    : [];
  const hasKnownCritical = criticalMetrics.some((v) => v != null);
  const overdueCriticalTotal = hasKnownCritical
    ? criticalMetrics.reduce((sum, v) => sum + (v == null ? 0 : Number(v)), 0)
    : null;
  const rankedProjects = snapshot
    ? sortProjectsForHealth(snapshot.projects, healthOrder)
    : [];
  const healthCounts = HEALTH_ORDER.map((h) => ({
    health: h,
    count: snapshot
      ? snapshot.projects.filter((p) => p.computed_health === h).length
      : 0,
  }));
  let ringOffset = 0;
  const ringSlices =
    snapshot && snapshot.projects.length
      ? healthCounts
          .filter((item) => item.count > 0)
          .map((item) => {
            const s = ringOffset;
            ringOffset += (item.count / snapshot.projects.length) * 100;
            return `var(--chart-${item.health.toLowerCase()}) ${s}% ${ringOffset}%`;
          })
      : [];
  const missingHealthProjects = snapshot
    ? snapshot.projects.filter((p) => p.computed_health === "Unknown")
    : [];
  const milestoneRecords = snapshot
    ? snapshot.records.filter(
        (
          r,
        ): r is Row & {
          data: Extract<S["RecordView"]["data"], { kind: "milestones" }>;
        } => r.data.kind === "milestones",
      )
    : [];
  const todayLocal = snapshot ? localIsoToday(snapshot.timezone) : "";
  const criticalGates = milestoneRecords.filter((m) => m.data.critical);
  const upcomingMilestones = milestoneRecords
    .filter((m) => !m.data.actual_date)
    .sort((a, b) => a.data.due_date.localeCompare(b.data.due_date));
  const riskProjects = snapshot
    ? snapshot.projects.filter(
        (p) => riskFilter === "All" || p.computed_health === riskFilter,
      )
    : [];
  const isRiskRuleV1 = snapshot?.risk_rule === "risk-rule-v1";
  const selectedOutsideLabel =
    currentPortfolio?.data.kind === "portfolios"
      ? choiceLabel(currentPortfolio, portfolios)
      : "Selected portfolio";

  return (
    <div className="command-workspace">
      <p role="status">{manualFreshness}</p>
      <section className="page-heading">
        <div>
          <h1>Command center</h1>
          <p className="muted" role="status">
            {liveSyncStatus}
          </p>
          <p className="lead">
            Reported progress, supporting facts and the gaps that need
            attention.
          </p>
        </div>
        <div className="command-toolbar-actions">
          <Button
            variant="secondary"
            onClick={() => void refresh()}
            disabled={busy}
          >
            Refresh
          </Button>
          <Button
            onClick={() => void exportSnapshot()}
            disabled={busy || Boolean(urlInvalidError)}
          >
            Export metric DTO
          </Button>
        </div>
      </section>
      <section className="panel command-filters" aria-label="Dashboard filters">
        <Field label="From date">
          <input
            type="date"
            value={start}
            onChange={(e) => {
              setUrlInvalidError("");
              setStart(e.target.value);
            }}
          />
        </Field>
        <Field label="To date (excluded)">
          <input
            type="date"
            value={end}
            onChange={(e) => {
              setUrlInvalidError("");
              setEnd(e.target.value);
            }}
          />
        </Field>
        <div style={{ minWidth: 0, maxWidth: "100%" }}>
          <Field label="Portfolio">
            <select
              aria-label="Portfolio"
              value={portfolio}
              style={{ maxWidth: "100%" }}
              onChange={(event) => choosePortfolio(event.target.value)}
            >
              <option value="">All authorized portfolios</option>
              {portfolio && !portfolios.some((row) => row.id === portfolio) && (
                <option value={portfolio}>{selectedOutsideLabel}</option>
              )}
              {portfolios.map((row) => (
                <option key={row.id} value={row.id}>
                  {choiceLabel(row, portfolios)}
                </option>
              ))}
            </select>
          </Field>
          {portfolioTotal > portfolios.length && (
            <ScopedPicker
              key={organization + ":" + account.id}
              kind="portfolios"
              organization={organization}
              user={account.id}
              transport={transport}
              selected={currentPortfolio}
              onSelect={(row) => choosePortfolio(row.id, row)}
            />
          )}
        </div>
        <div style={{ minWidth: 0, maxWidth: "100%" }}>
          <Field label="Personal saved view">
            <select
              aria-label="Personal saved view"
              style={{ maxWidth: "100%" }}
              value={currentView?.id ?? ""}
              onChange={(event) =>
                chooseView(
                  views.find((row) => row.id === event.target.value) ??
                    (currentView && currentView.id === event.target.value
                      ? currentView
                      : null),
                )
              }
            >
              <option value="">Select a view</option>
              {currentView &&
                !views.some((row) => row.id === currentView.id) && (
                  <option value={currentView.id}>
                    {choiceLabel(currentView, views)}
                  </option>
                )}
              {views.map((row) => (
                <option key={row.id} value={row.id}>
                  {choiceLabel(row, views)}
                </option>
              ))}
            </select>
          </Field>
          {viewTotal > views.length && (
            <ScopedPicker
              key={organization + ":" + account.id}
              kind="saved_views"
              organization={organization}
              user={account.id}
              transport={transport}
              selected={currentView}
              onSelect={chooseView}
            />
          )}
        </div>
        <Field label="New view name">
          <input
            value={viewName}
            maxLength={160}
            onChange={(e) => setViewName(e.target.value)}
          />
        </Field>
        <div className="command-filter-actions">
          <Button
            disabled={!viewName.trim() || busy || Boolean(urlInvalidError)}
            onClick={() => void saveView()}
          >
            Save view
          </Button>
          <Button
            disabled={!currentView || busy}
            onClick={() => void saveView(true)}
          >
            Remove view
          </Button>
        </div>
        <small>Saved filters never grant access.</small>
      </section>
      <div className="command-scope-bar">
        <nav className="tabs" aria-label="Dashboard">
          {(["Executive", "Delivery", "Risk", "Resource"] as Dashboard[]).map(
            (d) => (
              <Button
                key={d}
                variant={dashboard === d ? "primary" : "secondary"}
                aria-pressed={dashboard === d}
                onClick={() => setDashboard(d)}
              >
                {d}
              </Button>
            ),
          )}
        </nav>
        <p className="command-active-view" role="status">
          Active view: <strong>{dashboard}</strong>
        </p>
      </div>
      {urlInvalidError && (
        <StatePanel
          title="Invalid dashboard filter"
          kind="error"
          action={<Button onClick={resetFilters}>Reset filters</Button>}
        >
          {urlInvalidError}
        </StatePanel>
      )}
      {error && (
        <div role="alert" className="error stack">
          <p>{error}</p>
          <div className="button-row">
            {!urlInvalidError && (
              <Button
                variant="secondary"
                onClick={() => void refresh()}
                disabled={busy}
              >
                Retry
              </Button>
            )}
            <Button variant="secondary" onClick={resetFilters}>
              Reset filters
            </Button>
          </div>
        </div>
      )}
      {notice && <p role="status">{notice}</p>}
      {busy && <p role="status">Loading authorized source records…</p>}
      {snapshot && (
        <>
          <div className="section-heading">
            <p>
              {snapshot.projects.length} authorized projects · {snapshot.start}{" "}
              to {snapshot.end} (end excluded) · {snapshot.timezone} · computed{" "}
              {new Date(snapshot.computed_at).toLocaleString()} ·{" "}
              {snapshot.metric_version}
            </p>
          </div>
          <section className="command-kpis" aria-label="Command center summary">
            <article className="command-kpi">
              <span className="command-kpi-label">Health score</span>
              <strong className="command-kpi-value">
                {formatMetricValue(healthTotalMetric)}
              </strong>
              <small className="command-kpi-detail">
                {healthTotalMetric
                  ? `${number(healthTotalMetric.coverage_percent)}% covered · ${healthTotalMetric.explanation}`
                  : "Coverage unavailable"}
              </small>
            </article>
            <button
              type="button"
              className="command-kpi"
              onClick={() => setDashboard("Delivery")}
            >
              <span className="command-kpi-label">Overdue critical</span>
              <strong className="command-kpi-value">
                {overdueCriticalTotal == null
                  ? "Unknown"
                  : overdueCriticalTotal}
              </strong>
              <small className="command-kpi-detail">Open Delivery view</small>
            </button>
            <article className="command-kpi">
              <span className="command-kpi-label">Budget</span>
              <div className="command-kpi-lines">
                {currencyRows.length ? (
                  currencyRows.map((row) => (
                    <span key={row.currency}>
                      {formatMetricValue(row.budget)} {row.currency}
                      {row.budget?.status === "partial" ? " (partial)" : ""}
                    </span>
                  ))
                ) : (
                  <span>Unavailable</span>
                )}
              </div>
              <small className="command-kpi-detail">
                {snapshot.portfolio_id
                  ? "Selected portfolio · separate currencies"
                  : "All authorized portfolios · separate currencies"}
              </small>
            </article>
            <article className="command-kpi">
              <span className="command-kpi-label">Period spend</span>
              <div className="command-kpi-lines">
                {currencyRows.length ? (
                  currencyRows.map((row) => (
                    <span key={row.currency}>
                      {formatMetricValue(row.periodSpend)} {row.currency}
                      {row.periodSpend?.status === "partial"
                        ? " (partial)"
                        : ""}
                    </span>
                  ))
                ) : (
                  <span>Unavailable</span>
                )}
              </div>
              <small className="command-kpi-detail">
                {snapshot.start} to {snapshot.end} (end excluded)
              </small>
            </article>
          </section>
          {!snapshot.projects.length && (
            <section className="panel">
              <h2>No visible projects</h2>
              <p>
                Add a project or request project access. No portfolio health can
                be calculated yet.
              </p>
              <a href="/projects">Open projects</a>
            </section>
          )}
          {dashboard === "Executive" && (
            <>
              <div className="command-exec-grid">
                <section
                  className="panel stack"
                  aria-labelledby="cmd-health-title"
                >
                  <div className="section-heading">
                    <div>
                      <h2 id="cmd-health-title">Evidence health</h2>
                      <p className="muted">
                        Higher scores indicate healthier projects. Unknown
                        projects remain last.
                      </p>
                    </div>
                    <div
                      className="button-row command-sort-group"
                      role="group"
                      aria-label="Sort projects"
                    >
                      <Button
                        variant={
                          healthOrder === "lowest" ? "primary" : "secondary"
                        }
                        aria-pressed={healthOrder === "lowest"}
                        onClick={() => setHealthOrder("lowest")}
                      >
                        Lowest first
                      </Button>
                      <Button
                        variant={
                          healthOrder === "name" ? "primary" : "secondary"
                        }
                        aria-pressed={healthOrder === "name"}
                        onClick={() => setHealthOrder("name")}
                      >
                        By name
                      </Button>
                    </div>
                  </div>
                  {rankedProjects.length ? (
                    <ul className="command-health-list">
                      {rankedProjects.map((p) => {
                        const hm = metricByKey(p, "health");
                        return (
                          <li key={p.id}>
                            <div className="command-health-meta">
                              <a href={`/projects/${p.id}`}>
                                <strong>{p.name}</strong>
                              </a>
                              <small className="muted">
                                {p.computed_health}
                                {p.discrepancy
                                  ? ` · Reported ${p.reported_health}`
                                  : ""}
                              </small>
                            </div>
                            <div className="command-track" aria-hidden="true">
                              <div
                                className={`health-${healthClass(p.computed_health)}`}
                                style={{
                                  width: `${hm?.value == null ? 0 : Math.min(100, Math.max(0, Number(hm.value)))}%`,
                                }}
                              />
                            </div>
                            <span className="command-health-score">
                              {formatMetricValue(hm)}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  ) : (
                    <p className="muted">No authorized projects in scope.</p>
                  )}
                </section>
                <section
                  className="panel stack"
                  aria-labelledby="cmd-dist-title"
                >
                  <h2 id="cmd-dist-title">Portfolio health</h2>
                  <p className="muted">
                    Based on current authorized project evidence.
                  </p>
                  <div className="command-dist-layout">
                    <div
                      className="home-health-ring"
                      aria-hidden="true"
                      style={{
                        background: ringSlices.length
                          ? `conic-gradient(${ringSlices.join(", ")})`
                          : "var(--surface-alt)",
                      }}
                    >
                      <div>
                        <strong>{snapshot.projects.length}</strong>
                        <span>Projects</span>
                      </div>
                    </div>
                    <ul className="command-dist-list">
                      {healthCounts.map((item) => (
                        <li key={item.health}>
                          <span>
                            <i
                              className={`health-dot health-${item.health.toLowerCase()}`}
                            />
                            {item.health}
                          </span>
                          <strong>
                            {item.count}
                            {snapshot.projects.length
                              ? ` (${((item.count / snapshot.projects.length) * 100).toFixed(1)}%)`
                              : ""}
                          </strong>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <h3>Current reporting gaps</h3>
                    {missingHealthProjects.length ? (
                      <ul className="command-gap-list">
                        {missingHealthProjects.map((p) => (
                          <li key={p.id}>
                            <a href={`/projects/${p.id}`}>
                              <span>{p.name}</span>
                              <small>Inspect missing evidence</small>
                            </a>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="muted">No projects with Unknown health.</p>
                    )}
                  </div>
                </section>
              </div>
              <ChartFrame
                title="Portfolio evidence health"
                description="Equal-weight covered active projects; higher health points are better. Missing projects remain unknown."
                table={metricsTable(
                  snapshot.totals.filter(
                    (m) => m.key === "health" || m.key === "alignment",
                  ),
                )}
              >
                <div className="command-bars">
                  {rankedProjects.map((p) => {
                    const m = metricByKey(p, "health");
                    return (
                      <div key={p.id}>
                        <span>
                          {p.name} · {number(m?.value)}
                        </span>
                        <div className="command-track">
                          <div
                            style={{
                              width: `${m?.value == null ? 0 : Math.min(100, Math.max(0, Number(m.value)))}%`,
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </ChartFrame>
              <section className="panel command-finance-summary">
                <h2>Financial summary by currency</h2>
                <p className="muted">
                  Separate currency totals with no FX conversion. Remaining is
                  shown only when approved budget and cumulative spend are
                  complete.
                </p>
                <div
                  className="table-scroll"
                  tabIndex={0}
                  role="region"
                  aria-label="Financial summary by currency"
                >
                  <table>
                    <thead>
                      <tr>
                        <th>Currency</th>
                        <th>Approved budget</th>
                        <th>Period spend</th>
                        <th>Cumulative spend</th>
                        <th>Remaining</th>
                        <th>Budget use</th>
                      </tr>
                    </thead>
                    <tbody>
                      {currencyRows.map((row) => {
                        const complete =
                          row.budget?.value != null &&
                          row.spend?.value != null &&
                          row.budget.status !== "partial" &&
                          row.spend.status !== "partial" &&
                          row.budget.status !== "unknown" &&
                          row.spend.status !== "unknown";
                        const remaining = complete
                          ? formatDecimalString(
                              subtractDecimals(
                                String(row.budget!.value),
                                String(row.spend!.value),
                              ),
                            )
                          : "Unknown";
                        return (
                          <tr key={row.currency}>
                            <th scope="row">{row.currency}</th>
                            <td>
                              {formatMetricValue(row.budget)} {row.currency}
                            </td>
                            <td>
                              {formatMetricValue(row.periodSpend)}{" "}
                              {row.currency}
                            </td>
                            <td>
                              {formatMetricValue(row.spend)} {row.currency}
                              {row.spend?.status === "partial"
                                ? " (partial ledger)"
                                : ""}
                            </td>
                            <td>
                              {remaining === "Unknown"
                                ? "Unknown"
                                : `${remaining} ${row.currency}`}
                            </td>
                            <td>
                              {row.usage?.value == null
                                ? "Unknown"
                                : `${number(row.usage.value)}%`}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                {!currencyRows.length && (
                  <p className="muted">
                    No currency totals available in this scope.
                  </p>
                )}
              </section>
              <section className="panel">
                <h2>Financial and strategic measures</h2>
                {metricsTable(snapshot.totals)}
              </section>
            </>
          )}
          {dashboard === "Delivery" && (
            <>
              <section className="panel stack">
                <h2>Critical gates</h2>
                <p className="muted">
                  Exact milestone records when returned; aggregate counts link
                  to each project milestone register.
                </p>
                {criticalGates.length ? (
                  <div
                    className="table-scroll"
                    tabIndex={0}
                    role="region"
                    aria-label="Critical gates"
                  >
                    <table>
                      <thead>
                        <tr>
                          <th>Project</th>
                          <th>Critical milestone</th>
                          <th>Due date</th>
                          <th>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {criticalGates.map((m) => {
                          const status = m.data.actual_date
                            ? `Done (${m.data.actual_date})`
                            : m.data.due_date < todayLocal
                              ? "Overdue"
                              : "Upcoming";
                          return (
                            <tr key={m.id}>
                              <td>
                                <a href={`/projects/${m.data.project_id}`}>
                                  {names.get(m.data.project_id) ||
                                    "Open project"}
                                </a>
                              </td>
                              <th scope="row">
                                <a
                                  href={`/projects/${m.data.project_id}?kind=milestones&record=${m.id}`}
                                >
                                  {m.data.name}
                                </a>
                              </th>
                              <td>{m.data.due_date}</td>
                              <td>
                                <Badge
                                  tone={
                                    status.startsWith("Done")
                                      ? "success"
                                      : status === "Overdue"
                                        ? "warning"
                                        : "neutral"
                                  }
                                >
                                  {status}
                                </Badge>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                ) : snapshot.projects.some(
                    (p) => Number(metricByKey(p, "critical")?.value ?? 0) > 0,
                  ) ? (
                  <ul>
                    {snapshot.projects
                      .filter(
                        (p) =>
                          Number(metricByKey(p, "critical")?.value ?? 0) > 0,
                      )
                      .map((p) => (
                        <li key={p.id}>
                          <a href={`/projects/${p.id}?kind=milestones`}>
                            {p.name}
                          </a>{" "}
                          — {metricByKey(p, "critical")?.value} overdue critical
                          milestone(s)
                        </li>
                      ))}
                  </ul>
                ) : (
                  <p className="muted">No critical gates in this scope.</p>
                )}
              </section>
              <section className="panel stack">
                <h2>Upcoming unfinished milestones</h2>
                {upcomingMilestones.length ? (
                  <div
                    className="table-scroll"
                    tabIndex={0}
                    role="region"
                    aria-label="Upcoming unfinished milestones"
                  >
                    <table>
                      <thead>
                        <tr>
                          <th>Project</th>
                          <th>Milestone</th>
                          <th>Due date</th>
                          <th>Priority</th>
                          <th>Forecast</th>
                        </tr>
                      </thead>
                      <tbody>
                        {upcomingMilestones.map((m) => (
                          <tr key={m.id}>
                            <td>
                              <a href={`/projects/${m.data.project_id}`}>
                                {names.get(m.data.project_id) || "Open project"}
                              </a>
                            </td>
                            <th scope="row">
                              <a
                                href={`/projects/${m.data.project_id}?kind=milestones&record=${m.id}`}
                              >
                                {m.data.name}
                              </a>
                            </th>
                            <td>{m.data.due_date}</td>
                            <td>{m.data.critical ? "Critical" : "Standard"}</td>
                            <td>
                              <a
                                href={`/projects/${m.data.project_id}/forecasts`}
                              >
                                ML Forecasts
                              </a>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="muted">
                    No unfinished milestones in this scope.
                  </p>
                )}
              </section>
            </>
          )}
          {dashboard === "Risk" && (
            <section className="panel stack">
              <div className="section-heading">
                <div>
                  <h2>Risk drivers</h2>
                  <p className="command-risk-note">
                    Higher risk points mean greater exposure (opposite of health
                    score). Amber ≥{snapshot.amber}, Red ≥{snapshot.red} ·{" "}
                    {snapshot.risk_rule} · policy revision{" "}
                    {snapshot.policy_revision}.
                  </p>
                </div>
                <Field label="Risk health filter">
                  <select
                    aria-label="Risk health filter"
                    value={riskFilter}
                    onChange={(e) =>
                      setRiskFilter(e.target.value as HealthFilter)
                    }
                  >
                    {(["All", ...HEALTH_ORDER] as HealthFilter[]).map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
              <div
                className="table-scroll command-risk-table"
                tabIndex={0}
                role="region"
                aria-label="Risk drivers"
              >
                <table>
                  <thead>
                    <tr>
                      <th>Project</th>
                      <th>
                        {isRiskRuleV1 ? "Schedule (40%)" : "Schedule risk"}
                      </th>
                      <th>
                        {isRiskRuleV1 ? "Financial (35%)" : "Financial risk"}
                      </th>
                      <th>
                        {isRiskRuleV1 ? "Capacity (25%)" : "Capacity risk"}
                      </th>
                      <th>Total risk</th>
                      <th>Evidence</th>
                    </tr>
                  </thead>
                  <tbody>
                    {riskProjects.map((p) => {
                      const riskMetric = metricByKey(p, "risk");
                      const inspectTarget =
                        riskMetric ??
                        metricByKey(p, "health") ??
                        metricByKey(p, "critical");
                      return (
                        <tr key={p.id}>
                          <th scope="row">
                            <a href={`/projects/${p.id}`}>{p.name}</a>
                            <small>
                              Reported {p.reported_health} · Evidence{" "}
                              {p.computed_health}
                              {p.discrepancy ? " · Discrepancy" : ""}
                            </small>
                          </th>
                          <td>
                            {formatMetricValue(metricByKey(p, "schedule_risk"))}
                          </td>
                          <td>
                            {formatMetricValue(
                              metricByKey(p, "financial_risk"),
                            )}
                          </td>
                          <td>
                            {formatMetricValue(metricByKey(p, "capacity_risk"))}
                          </td>
                          <td>{formatMetricValue(riskMetric)}</td>
                          <td>
                            {inspectTarget ? (
                              <Button
                                variant="secondary"
                                onClick={() => setEvidence(inspectTarget)}
                              >
                                Inspect
                              </Button>
                            ) : (
                              "Unavailable"
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {!riskProjects.length && (
                <p className="muted">
                  No projects match the selected risk health filter.
                </p>
              )}
            </section>
          )}
          {(dashboard === "Executive" ||
            dashboard === "Risk" ||
            dashboard === "Delivery") &&
            snapshot.projects.map((p) => (
              <section className="panel" key={p.id}>
                <div className="section-heading">
                  <h2>
                    <a href={`/projects/${p.id}`}>{p.name}</a>
                  </h2>
                  <span>
                    Reported {p.reported_health} · Evidence {p.computed_health}
                  </span>
                </div>
                {p.discrepancy && (
                  <p className="command-discrepancy">
                    <strong>Health discrepancy</strong> — reported status
                    conflicts with delivery evidence. Inspect the critical
                    milestones and risk components below.
                  </p>
                )}
                {metricsTable(
                  p.metrics.filter((m) =>
                    dashboard === "Delivery"
                      ? ["variance", "critical"].includes(m.key) ||
                        m.key.startsWith("milestone_")
                      : dashboard === "Risk"
                        ? [
                            "risk",
                            "schedule_risk",
                            "financial_risk",
                            "capacity_risk",
                            "critical",
                          ].includes(m.key)
                        : ["health", "usage", "alignment", "critical"].includes(
                            m.key,
                          ),
                  ),
                )}
                {p.can_edit && (
                  <div className="button-row">
                    <Button
                      onClick={() =>
                        setEditor({
                          kind: dashboard === "Risk" ? "risks" : "benefits",
                          row: null,
                          projectId: p.id,
                        })
                      }
                    >
                      {dashboard === "Risk" ? "Record risk" : "Record benefit"}
                    </Button>
                    <a href={`/projects/${p.id}`}>
                      Edit sources and metric plan
                    </a>
                  </div>
                )}
              </section>
            ))}
          {dashboard === "Delivery" && (
            <section className="panel">
              <h2>Closed sprint velocity</h2>
              <p>
                Points at closure, grouped by team identity; no cross-team point
                ranking. Selected period: {snapshot.start} to {snapshot.end},
                end excluded.
              </p>
              <div
                className="table-scroll"
                tabIndex={0}
                role="region"
                aria-label="Velocity table"
              >
                <table>
                  <thead>
                    <tr>
                      <th>Sprint / team</th>
                      <th>Points</th>
                      <th>Closure date / source</th>
                    </tr>
                  </thead>
                  <tbody>
                    {snapshot.velocity.map((v) => (
                      <tr key={v.sprint_id}>
                        <th>
                          {v.name}
                          <small>Team {v.team_id}</small>
                        </th>
                        <td>{number(v.points)} points</td>
                        <td>
                          {v.end_date} · {v.freshness}
                          <small>
                            {v.policy} ·{" "}
                            {v.source_updated_at || "Closure snapshot missing"}
                          </small>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {!snapshot.velocity.length && (
                <p>No closed sprints in this period.</p>
              )}
            </section>
          )}
          {dashboard !== "Resource" && (
            <section className="panel">
              <h2>
                {dashboard === "Risk"
                  ? "Risk register and escalation readiness"
                  : dashboard === "Delivery"
                    ? "Milestones, blockers and dependencies"
                    : "Recorded business benefits"}
              </h2>
              {!filteredRecords.length && (
                <p>No matching records in this scope.</p>
              )}
              <div className="command-records">
                {filteredRecords.map((r) => {
                  const d = r.data;
                  return (
                    <article key={r.id}>
                      <h3>{d.name}</h3>
                      <p>
                        {"project_id" in d && d.project_id ? (
                          <a href={`/projects/${d.project_id}`}>
                            {names.get(d.project_id) ||
                              "Open authorized project"}
                          </a>
                        ) : null}
                      </p>
                      {d.kind === "risks" && (
                        <>
                          <p>
                            Severity {d.severity}/5 · Likelihood {d.likelihood}
                            /5 · {d.status}
                          </p>
                          <p>
                            Owner:{" "}
                            {resolveOwnerLabel(
                              d.owner_id,
                              peopleNames,
                              peopleLoadedOk,
                            )}{" "}
                            · Review: {d.review_on}
                          </p>
                          <p>Mitigation: {d.mitigation || "Missing"}</p>
                          <p>Resolution: {d.resolution || "Pending"}</p>
                          <strong>
                            {d.owner_id && d.mitigation
                              ? "Owner and mitigation recorded"
                              : "Escalation preparation incomplete"}
                            ; routing awaits workflow module.
                          </strong>
                        </>
                      )}
                      {d.kind === "benefits" && (
                        <p>
                          Target {number(d.target)} / realized{" "}
                          {number(d.realized)} {d.unit} · {d.period_start} to{" "}
                          {d.period_end} (end excluded)
                        </p>
                      )}
                      {d.kind === "milestones" && (
                        <p>
                          {d.critical ? "Critical" : "Standard"} · Due{" "}
                          {d.due_date} · Actual {d.actual_date || "Unfinished"}
                        </p>
                      )}
                      {d.kind === "blockers" && (
                        <p>
                          {d.status} · Owner {d.owner_id || "Unassigned"}
                        </p>
                      )}
                      {d.kind === "dependencies" && (
                        <p>
                          {names.get(d.project_id)} →{" "}
                          <a href={`/projects/${d.target_project_id}`}>
                            {names.get(d.target_project_id) ||
                              "Authorized dependency project"}
                          </a>
                          <small>
                            Predecessor → successor · source{" "}
                            {d.source_milestone_id ||
                              d.source_work_item_id ||
                              "project"}{" "}
                            · target{" "}
                            {d.target_milestone_id ||
                              d.target_work_item_id ||
                              "project"}
                          </small>
                        </p>
                      )}
                      <p>{d.description}</p>
                      <small>
                        Stored {d.kind} · updated{" "}
                        {new Date(r.updated_at).toLocaleString()} ·{" "}
                        {Date.now() - Date.parse(r.updated_at) >
                        snapshot.stale_days * 86400000
                          ? "stale"
                          : "fresh"}
                      </small>
                      {"project_id" in d &&
                        d.project_id &&
                        editable.has(d.project_id) && (
                          <Button
                            onClick={() =>
                              setEditor({
                                kind: d.kind,
                                row: r,
                                projectId: d.project_id!,
                              })
                            }
                          >
                            Edit {d.name}
                          </Button>
                        )}
                    </article>
                  );
                })}
              </div>
            </section>
          )}
          {dashboard === "Resource" && (
            <>
              <section className="panel">
                <div className="section-heading">
                  <h2>Assigned resource capacity</h2>
                  <a className="text-action" href="/resources">
                    Resource planning
                  </a>
                </div>
                <p>
                  {snapshot.start} to {snapshot.end} (end excluded). Source:
                  availability, calendars, leave, allocations and authorized
                  effort. Whole-resource scope is stated per row
                  {snapshot.portfolio_id
                    ? "; portfolio selection identifies assigned people without slicing overall utilization."
                    : "."}
                </p>
                <div
                  className="table-scroll"
                  tabIndex={0}
                  role="region"
                  aria-label="Resource capacity table"
                >
                  <table>
                    <thead>
                      <tr>
                        <th>Resource / scope</th>
                        <th>Available</th>
                        <th>Allocated</th>
                        <th>Planned / actual utilization</th>
                        <th>Freshness / source</th>
                      </tr>
                    </thead>
                    <tbody>
                      {snapshot.resources.map(
                        ({ summary: r, freshness, source_updated_at }) => (
                          <tr key={r.resource_id}>
                            <th>
                              <a href="/resources">{r.resource_name}</a>
                              <small>{r.scope}</small>
                            </th>
                            <td>{number(r.available_hours)} h</td>
                            <td>{number(r.allocated_hours)} h</td>
                            <td>
                              {number(r.planned_percent)}% /{" "}
                              {number(r.actual_percent)}%
                              <small>
                                {r.effort_complete
                                  ? "Effort complete"
                                  : "Effort incomplete or restricted"}
                              </small>
                            </td>
                            <td>
                              {freshness}
                              <small>
                                {source_updated_at || "Missing source"} ·
                                capacity-v1
                              </small>
                            </td>
                          </tr>
                        ),
                      )}
                    </tbody>
                  </table>
                </div>
                {!snapshot.resources.length && (
                  <p>
                    No assigned resources in the selected interval or next four
                    weeks.
                  </p>
                )}
              </section>
              <section className="panel">
                <h2>Team workload support signals</h2>
                {snapshot.teams.map((t) => (
                  <article key={t.summary.team_id}>
                    <h3>{t.name}</h3>
                    <p>
                      {t.summary.status} · Planned{" "}
                      {number(t.summary.planned_percent)}% · Actual{" "}
                      {number(t.summary.actual_percent)}%
                    </p>
                    <p>
                      Sustained overload:{" "}
                      {t.summary.sustained_overload == null
                        ? "Unknown"
                        : t.summary.sustained_overload
                          ? "Yes"
                          : "No"}
                      . Overtime warning:{" "}
                      {t.summary.overtime_warning == null
                        ? "Unknown"
                        : t.summary.overtime_warning
                          ? "Yes"
                          : "No"}
                      .
                    </p>
                    <small>
                      Capacity-v1 · selected period · current team sources,
                      freshness shown in resource rows. Minimum five resources
                      every day; restricted evidence remains unknown.
                    </small>
                  </article>
                ))}
                {!snapshot.teams.length && (
                  <p>No reporting teams linked to the selected projects.</p>
                )}
              </section>
            </>
          )}
          <details className="panel">
            <summary>Metric rules and limitations</summary>
            <p>
              {snapshot.risk_rule} · Amber ≥{snapshot.amber}, Red ≥
              {snapshot.red} · stale after {snapshot.stale_days} days · policy
              revision {snapshot.policy_revision}
            </p>
            {snapshot.limitations.map((l) => (
              <p key={l}>{l}</p>
            ))}
            {account.role === "Admin" && (
              <a href="/organization">Configure metric policy</a>
            )}
          </details>
        </>
      )}
      <Modal
        open={!!evidence}
        title={evidence ? `${evidence.label} evidence` : "Evidence"}
        drawer
        onClose={() => setEvidence(null)}
      >
        {evidence && (
          <div role="region" aria-label="Source facts" tabIndex={0}>
            <p>
              {number(evidence.value)} {evidence.unit} · {evidence.period}
            </p>
            <p>{evidence.explanation}</p>
            <p>
              Coverage {number(evidence.coverage_percent)}% ·{" "}
              {evidence.freshness} · source {evidence.source}
            </p>
            {!evidence.facts.length && (
              <p>No supporting records are available.</p>
            )}
            <ul>
              {evidence.facts.map((f, i) => (
                <li key={`${f.id}-${i}`}>
                  <strong>{f.name}</strong>
                  <p>{f.detail}</p>
                  <small>
                    {f.kind} · {f.id} ·{" "}
                    {new Date(f.updated_at).toLocaleString()}
                  </small>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Modal>
      <Modal
        open={!!editor}
        title={
          editor
            ? `${editor.row ? "Edit" : "Create"} ${editor.kind}`
            : "Edit record"
        }
        onClose={() => setEditor(null)}
      >
        {editor && (
          <RecordEditor
            kind={editor.kind}
            row={editor.row}
            projectId={editor.projectId}
            client={client}
            onClose={() => setEditor(null)}
            onSaved={() => {
              setEditor(null);
              void refresh();
            }}
          />
        )}
      </Modal>
    </div>
  );
}
