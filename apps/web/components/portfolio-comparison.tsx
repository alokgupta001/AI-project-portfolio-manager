"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { components } from "@ppm/contracts/schema";
import { apiError } from "./api-error";
import { Icon } from "./icon";
import { Button, Field, Skeleton } from "./ui";

type S = components["schemas"];
type Health = "Green" | "Amber" | "Red" | "Unknown";
const healthOrder: readonly Health[] = ["Green", "Amber", "Red", "Unknown"];

type Scaled = { value: bigint; scale: number };

function parseDecimal(raw: string | null | undefined): Scaled | null {
  if (raw == null) return null;
  const trimmed = raw.trim();
  const match = /^([+-]?)(\d+)(?:\.(\d+))?$/.exec(trimmed);
  if (!match) return null;
  const sign = match[1] === "-" ? -1n : 1n;
  const whole = match[2];
  const frac = match[3] ?? "";
  return { value: sign * BigInt(whole + frac), scale: frac.length };
}

function formatScaled(value: bigint, scale: number): string {
  const negative = value < 0n;
  const abs = (negative ? -value : value).toString().padStart(scale + 1, "0");
  const text =
    scale === 0
      ? abs
      : `${abs.slice(0, abs.length - scale)}.${abs.slice(abs.length - scale)}`;
  return negative ? `-${text}` : text;
}

function addDecimals(a: string, b: string): string | null {
  const sa = parseDecimal(a);
  const sb = parseDecimal(b);
  if (!sa || !sb) return null;
  const scale = Math.max(sa.scale, sb.scale);
  const va = sa.value * 10n ** BigInt(scale - sa.scale);
  const vb = sb.value * 10n ** BigInt(scale - sb.scale);
  return formatScaled(va + vb, scale);
}

export function subtractDecimals(a: string, b: string): string | null {
  const sa = parseDecimal(a);
  const sb = parseDecimal(b);
  if (!sa || !sb) return null;
  const scale = Math.max(sa.scale, sb.scale);
  const va = sa.value * 10n ** BigInt(scale - sa.scale);
  const vb = sb.value * 10n ** BigInt(scale - sb.scale);
  return formatScaled(va - vb, scale);
}

function isZeroDecimal(raw: string | null): boolean {
  const parsed = parseDecimal(raw);
  return parsed !== null && parsed.value === 0n;
}

function isNegativeDecimal(raw: string | null): boolean {
  const parsed = parseDecimal(raw);
  return parsed !== null && parsed.value < 0n;
}

/** Match Python Decimal.quantize(Decimal(".01")) ROUND_HALF_EVEN semantics. */
function usagePercentHalfEven(
  spendRaw: string,
  budgetRaw: string,
): string | null {
  const spend = parseDecimal(spendRaw);
  const budget = parseDecimal(budgetRaw);
  if (!spend || !budget || budget.value === 0n) return null;
  const scale = Math.max(spend.scale, budget.scale);
  const num = spend.value * 10n ** BigInt(scale - spend.scale) * 10_000n;
  const den = budget.value * 10n ** BigInt(scale - budget.scale);
  const negative = num < 0n !== den < 0n;
  const absNum = num < 0n ? -num : num;
  const absDen = den < 0n ? -den : den;
  let quotient = absNum / absDen;
  const twiceRem = (absNum % absDen) * 2n;
  if (twiceRem > absDen || (twiceRem === absDen && quotient % 2n === 1n)) {
    quotient += 1n;
  }
  return formatScaled(negative && quotient !== 0n ? -quotient : quotient, 2);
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

function healthOf(project: S["ProjectMetrics"]): Health {
  return healthOrder.includes(project.computed_health as Health)
    ? (project.computed_health as Health)
    : "Unknown";
}

function findMetric(project: S["ProjectMetrics"], key: string) {
  return project.metrics.find((metric) => metric.key === key);
}

type CurrencyBucket = {
  currency: string;
  approvedBudget: string | null;
  recordedSpend: string | null;
  periodSpend: string | null;
  remaining: string | null;
  usagePercent: string | null;
  usageReason: string | null;
  partial: boolean;
  periodPartial: boolean;
  budgetMissing: boolean;
  spendMissing: boolean;
  periodMissing: boolean;
  projectCount: number;
  singleUsageMetric: string | null;
};

type PortfolioStats = {
  projects: S["ProjectMetrics"][];
  counts: Record<Health, number>;
  reviewCount: number;
  currencies: CurrencyBucket[];
};

function buildPortfolioStats(projects: S["ProjectMetrics"][]): PortfolioStats {
  const counts: Record<Health, number> = {
    Green: 0,
    Amber: 0,
    Red: 0,
    Unknown: 0,
  };
  let reviewCount = 0;
  const byCurrency = new Map<string, CurrencyBucket>();

  for (const project of projects) {
    const health = healthOf(project);
    counts[health] += 1;
    if (project.discrepancy || health === "Red" || health === "Amber") {
      reviewCount += 1;
    }

    const budget = findMetric(project, "budget");
    const spend = findMetric(project, "spend");
    const periodSpend = findMetric(project, "period_spend");
    const usage = findMetric(project, "usage");
    const currency = budget?.unit || spend?.unit || periodSpend?.unit || "";
    if (!currency) continue;

    const bucket = byCurrency.get(currency) ?? {
      currency,
      approvedBudget: "0",
      recordedSpend: "0",
      periodSpend: "0",
      remaining: null,
      usagePercent: null,
      usageReason: null,
      partial: false,
      periodPartial: false,
      budgetMissing: false,
      spendMissing: false,
      periodMissing: false,
      projectCount: 0,
      singleUsageMetric: null,
    };
    bucket.projectCount += 1;

    if (budget?.value != null && budget.status !== "unknown") {
      const next =
        bucket.approvedBudget !== null
          ? addDecimals(bucket.approvedBudget, budget.value)
          : null;
      if (next === null) bucket.budgetMissing = true;
      else bucket.approvedBudget = next;
    } else {
      bucket.budgetMissing = true;
    }

    if (spend?.value != null && spend.status !== "unknown") {
      if (spend.status === "partial") bucket.partial = true;
      const next =
        bucket.recordedSpend !== null
          ? addDecimals(bucket.recordedSpend, spend.value)
          : null;
      if (next === null) bucket.spendMissing = true;
      else bucket.recordedSpend = next;
    } else {
      bucket.spendMissing = true;
    }

    if (periodSpend?.value != null && periodSpend.status !== "unknown") {
      if (periodSpend.status === "partial") bucket.periodPartial = true;
      const next =
        bucket.periodSpend !== null
          ? addDecimals(bucket.periodSpend, periodSpend.value)
          : null;
      if (next === null) bucket.periodMissing = true;
      else bucket.periodSpend = next;
    } else {
      bucket.periodMissing = true;
    }

    if (
      bucket.projectCount === 1 &&
      usage?.value != null &&
      usage.status === "available"
    ) {
      bucket.singleUsageMetric = usage.value;
    } else if (bucket.projectCount > 1) {
      bucket.singleUsageMetric = null;
    }

    byCurrency.set(currency, bucket);
  }

  const currencies = Array.from(byCurrency.values())
    .sort((a, b) => a.currency.localeCompare(b.currency))
    .map((bucket) => {
      if (bucket.budgetMissing) bucket.approvedBudget = null;
      if (bucket.spendMissing) bucket.recordedSpend = null;
      if (bucket.periodMissing) bucket.periodSpend = null;

      if (
        bucket.approvedBudget !== null &&
        bucket.recordedSpend !== null &&
        !bucket.partial
      ) {
        bucket.remaining = subtractDecimals(
          bucket.approvedBudget,
          bucket.recordedSpend,
        );
        if (isZeroDecimal(bucket.approvedBudget)) {
          bucket.usagePercent = null;
          bucket.usageReason = "zero budget";
        } else {
          bucket.usagePercent =
            bucket.singleUsageMetric ??
            usagePercentHalfEven(bucket.recordedSpend, bucket.approvedBudget);
          bucket.usageReason =
            bucket.usagePercent === null ? "unavailable" : null;
        }
      } else {
        bucket.remaining = null;
        bucket.usagePercent = null;
        bucket.usageReason = bucket.partial
          ? "partial ledger"
          : "incomplete data";
      }
      return bucket;
    });

  return { projects, counts, reviewCount, currencies };
}

function bandToneClass(health: Health): string {
  return `health-${health.toLowerCase()}`;
}

export function PortfolioComparison({
  account,
  transport,
  rows,
  total,
  offset,
  pageSize,
  loading,
  onLoadSummary,
}: {
  account: S["AccountView"];
  transport: typeof fetch;
  rows: S["RecordView"][];
  total: number;
  offset: number;
  pageSize: number;
  loading: boolean;
  onLoadSummary: (portfolioId: string) => void;
}) {
  const [days, setDays] = useState(30);
  const [refresh, setRefresh] = useState(0);
  const [snapshot, setSnapshot] = useState<S["CommandSnapshot"] | null>(null);
  const [snapshotError, setSnapshotError] = useState("");
  const [snapshotLoading, setSnapshotLoading] = useState(true);
  const timezone = useRef("UTC");
  const requestGen = useRef(0);

  const organizationName =
    account.organizations.find((o) => o.id === account.organization_id)?.name ??
    "Current organization";

  useEffect(() => {
    const gen = ++requestGen.current;
    const controller = new AbortController();
    setSnapshot(null);
    setSnapshotError("");
    setSnapshotLoading(true);

    async function fetchSnapshot(period: { start: string; end: string }) {
      const response = await transport(
        new Request(
          `${window.location.origin}/api/v1/command/snapshot?${new URLSearchParams(period)}`,
          { signal: controller.signal },
        ),
      );
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        if (response.status === 401) {
          throw new Error(
            "Your session expired. Sign in again to load portfolio analytics.",
          );
        }
        throw new Error(apiError(body, response.status));
      }
      return (await response.json()) as S["CommandSnapshot"];
    }

    async function load() {
      const initialRange = dateRange(days, timezone.current);
      let data = await fetchSnapshot(initialRange);
      if (gen !== requestGen.current || controller.signal.aborted) return;
      timezone.current = data.timezone;
      const orgRange = dateRange(days, data.timezone);
      if (
        orgRange.start !== initialRange.start ||
        orgRange.end !== initialRange.end
      ) {
        data = await fetchSnapshot(orgRange);
        if (gen !== requestGen.current || controller.signal.aborted) return;
        timezone.current = data.timezone;
      }
      setSnapshot(data);
    }

    void load()
      .catch((err: unknown) => {
        if (gen !== requestGen.current || controller.signal.aborted) return;
        setSnapshot(null);
        setSnapshotError(
          err instanceof Error
            ? err.message
            : "Portfolio analytics are unavailable.",
        );
      })
      .finally(() => {
        if (gen === requestGen.current && !controller.signal.aborted) {
          setSnapshotLoading(false);
        }
      });

    return () => {
      requestGen.current += 1;
      controller.abort();
    };
  }, [account.organization_id, days, refresh, transport]);

  const statsByPortfolio = useMemo(() => {
    const grouped = new Map<string, S["ProjectMetrics"][]>();
    if (!snapshot) return new Map<string, PortfolioStats>();
    for (const project of snapshot.projects) {
      const bucket = grouped.get(project.portfolio_id) ?? [];
      bucket.push(project);
      grouped.set(project.portfolio_id, bucket);
    }
    const result = new Map<string, PortfolioStats>();
    for (const [portfolioId, items] of grouped.entries()) {
      result.set(portfolioId, buildPortfolioStats(items));
    }
    return result;
  }, [snapshot]);

  const duplicateNames = useMemo(() => {
    const seen = new Map<string, number>();
    for (const row of rows) {
      seen.set(row.data.name, (seen.get(row.data.name) ?? 0) + 1);
    }
    return new Set(
      rows
        .filter((row) => (seen.get(row.data.name) ?? 0) > 1)
        .map((row) => row.id),
    );
  }, [rows]);

  const commandHref = (portfolioId?: string) => {
    const params = new URLSearchParams();
    if (snapshot) {
      params.set("start", snapshot.start);
      params.set("end", snapshot.end);
    }
    if (portfolioId) params.set("portfolio", portfolioId);
    const query = params.toString();
    return query ? `/command-center?${query}` : "/command-center";
  };

  const rangeLabel =
    total === 0
      ? "Showing 0 of 0 portfolios"
      : `Showing ${offset + 1}–${Math.min(offset + rows.length, total)} of ${total} ${total === 1 ? "portfolio" : "portfolios"}`;

  const snapshotUnavailableReason = snapshotError
    ? snapshotError
    : snapshotLoading
      ? "Loading snapshot"
      : "Snapshot unavailable";

  const snapshotMeta = snapshot
    ? `Snapshot ${new Date(snapshot.computed_at).toLocaleString()} (${snapshot.timezone}) · Period ${snapshot.start} to ${snapshot.end} (end excluded) · ${snapshot.projects.length} visible ${snapshot.projects.length === 1 ? "project" : "projects"}`
    : snapshotLoading
      ? "Loading authorized portfolio snapshot…"
      : "Portfolio directory remains available while analytics retry.";

  return (
    <div className="portfolio-comparison">
      <header className="page-heading portfolios-heading">
        <div>
          <p className="eyebrow">{organizationName}</p>
          <h1>Portfolios</h1>
          <p className="lead">
            Compare budgets, period activity and project health across your
            organization.
          </p>
        </div>
        <div className="portfolios-header-controls">
          <Field label="Activity period">
            <select
              value={String(days)}
              onChange={(event) => setDays(Number(event.target.value))}
            >
              <option value="30">Last 30 days</option>
              <option value="90">Last 90 days</option>
              <option value="365">Last 365 days</option>
            </select>
          </Field>
          <a className="button primary" href={commandHref()}>
            Open command center <Icon name="arrow" size={18} />
          </a>
        </div>
      </header>

      {snapshotError && (
        <div role="alert" className="notice error portfolio-snapshot-alert">
          <span>
            Portfolio snapshot unavailable: {snapshotError} Directory and
            on-demand budget totals remain usable.
          </span>
          <Button
            variant="secondary"
            onClick={() => setRefresh((count) => count + 1)}
          >
            Retry snapshot
          </Button>
        </div>
      )}

      <section aria-labelledby="portfolio-dashboard-heading">
        <div className="section-heading portfolio-section-head">
          <div>
            <h2 id="portfolio-dashboard-heading">Portfolio dashboard</h2>
            <p className="muted portfolio-meta">
              {rangeLabel} · {snapshotMeta}
            </p>
          </div>
          {total > pageSize && (
            <span className="portfolio-page-badge">
              Page {Math.floor(offset / pageSize) + 1} of{" "}
              {Math.max(1, Math.ceil(total / pageSize))}
            </span>
          )}
        </div>

        {loading ? (
          <Skeleton label="Loading portfolios" />
        ) : rows.length === 0 ? (
          <p className="muted">
            No portfolios match your current filters or organization scope.
          </p>
        ) : (
          <div className="portfolio-grid">
            {rows.map((row, index) => {
              const isArchived = Boolean(row.data.archived);
              const stats =
                snapshot && !isArchived
                  ? (statsByPortfolio.get(row.id) ?? buildPortfolioStats([]))
                  : null;
              const isDuplicate = duplicateNames.has(row.id);
              const badgeTone = `portfolio-icon-tone-${index % 3}`;
              const healthSummary = stats
                ? stats.projects.length === 0
                  ? "0 visible projects"
                  : healthOrder
                      .filter((health) => stats.counts[health] > 0)
                      .map((health) => `${stats.counts[health]} ${health}`)
                      .join(" · ")
                : isArchived
                  ? "Archived portfolio"
                  : `Unavailable · ${snapshotLoading ? "Loading" : "Snapshot unavailable"}`;

              return (
                <article
                  key={row.id}
                  className="portfolio-card"
                  data-portfolio-id={row.id}
                >
                  <div className="portfolio-card-top">
                    <span
                      className={`portfolio-card-icon ${badgeTone}`}
                      aria-hidden="true"
                    >
                      <Icon name="portfolios" size={18} />
                    </span>
                    <span className="portfolio-count-pill">
                      {stats
                        ? `${stats.projects.length} ${stats.projects.length === 1 ? "project" : "projects"}`
                        : isArchived
                          ? "Archived"
                          : "Unavailable"}
                    </span>
                  </div>

                  <div className="portfolio-card-title">
                    <h3>{row.data.name}</h3>
                    {isDuplicate && (
                      <small className="muted">ID {row.id.slice(0, 8)}</small>
                    )}
                    {!isDuplicate && row.data.description && (
                      <small className="muted portfolio-card-desc">
                        {row.data.description}
                      </small>
                    )}
                  </div>

                  <dl className="portfolio-card-money">
                    <div>
                      <dt>Approved budget</dt>
                      <dd>
                        {!stats ? (
                          <span className="muted">
                            {isArchived ? "Use summary" : "Unavailable"}
                          </span>
                        ) : stats.currencies.length === 0 ? (
                          <span className="muted">No active projects</span>
                        ) : (
                          stats.currencies.map((bucket) => (
                            <span
                              key={bucket.currency}
                              className="portfolio-money-line"
                            >
                              {bucket.approvedBudget !== null
                                ? `${bucket.currency} ${bucket.approvedBudget}`
                                : `${bucket.currency} Unavailable`}
                            </span>
                          ))
                        )}
                      </dd>
                    </div>
                    <div>
                      <dt>Spent in period</dt>
                      <dd>
                        {!stats ? (
                          <span className="muted">
                            {isArchived ? "Use summary" : "Unavailable"}
                          </span>
                        ) : stats.currencies.length === 0 ? (
                          <span className="muted">No active projects</span>
                        ) : (
                          stats.currencies.map((bucket) => (
                            <span
                              key={bucket.currency}
                              className="portfolio-money-line"
                            >
                              {bucket.periodSpend !== null
                                ? `${bucket.currency} ${bucket.periodSpend}`
                                : `${bucket.currency} Unavailable`}
                              {bucket.periodPartial && (
                                <small className="portfolio-inline-note">
                                  {" "}
                                  (partial)
                                </small>
                              )}
                            </span>
                          ))
                        )}
                      </dd>
                    </div>
                  </dl>

                  <div className="portfolio-health-block">
                    {stats && stats.projects.length > 0 ? (
                      <div
                        className="portfolio-health-bar"
                        role="img"
                        aria-label={`${row.data.name} health distribution: ${healthSummary}`}
                      >
                        {healthOrder
                          .filter((health) => stats.counts[health] > 0)
                          .map((health) => (
                            <span
                              key={health}
                              className={bandToneClass(health)}
                              style={{
                                width: `${(stats.counts[health] / stats.projects.length) * 100}%`,
                              }}
                            />
                          ))}
                      </div>
                    ) : (
                      <div
                        className="portfolio-health-bar portfolio-health-empty"
                        aria-hidden="true"
                      />
                    )}
                    <div className="portfolio-health-caption">
                      <span>{healthSummary}</span>
                      {stats && (
                        <strong>{stats.reviewCount} need review</strong>
                      )}
                    </div>
                  </div>

                  <div className="portfolio-card-actions">
                    <a
                      className="portfolio-projects-link"
                      href={`/projects?portfolio=${row.id}`}
                    >
                      View projects <Icon name="arrow" size={16} />
                    </a>
                    <a
                      className="portfolio-command-link"
                      href={commandHref(row.id)}
                      aria-label={`Open ${row.data.name}${isDuplicate ? ` (${row.id.slice(0, 8)})` : ""} in command center`}
                    >
                      <Icon name="command" size={18} />
                    </a>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <section
        className="panel portfolio-allocation"
        aria-labelledby="portfolio-allocation-heading"
      >
        <div className="section-heading">
          <div>
            <h2 id="portfolio-allocation-heading">Portfolio allocation</h2>
            <p className="muted">
              Approved budgets, lifetime recorded spend to date, remaining
              balance and review counts. Separate currencies are never combined.
            </p>
          </div>
        </div>
        {rows.length === 0 ? (
          <p className="muted">No portfolios on this page to compare.</p>
        ) : (
          <div className="table-scroll">
            <table className="portfolio-allocation-table">
              <thead>
                <tr>
                  <th scope="col">Portfolio</th>
                  <th scope="col">Approved</th>
                  <th scope="col">Recorded to date</th>
                  <th scope="col">Remaining</th>
                  <th scope="col">Need review</th>
                  <th scope="col">Summary</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const isArchived = Boolean(row.data.archived);
                  const stats =
                    snapshot && !isArchived
                      ? (statsByPortfolio.get(row.id) ??
                        buildPortfolioStats([]))
                      : null;
                  const isDuplicate = duplicateNames.has(row.id);

                  return (
                    <tr key={row.id} data-portfolio-id={row.id}>
                      <th scope="row">
                        <a href={`/projects?portfolio=${row.id}`}>
                          {row.data.name}
                        </a>
                        {isDuplicate && (
                          <small className="portfolio-row-meta">
                            ID {row.id.slice(0, 8)}
                          </small>
                        )}
                        {isArchived && (
                          <small className="portfolio-row-meta">Archived</small>
                        )}
                      </th>
                      <td>
                        {!stats ? (
                          <span className="muted">
                            {isArchived
                              ? "Use summary"
                              : `Unavailable (${snapshotUnavailableReason})`}
                          </span>
                        ) : stats.currencies.length === 0 ? (
                          <span className="muted">No active projects</span>
                        ) : (
                          stats.currencies.map((bucket) => (
                            <div
                              key={bucket.currency}
                              className="portfolio-money-line"
                            >
                              {bucket.approvedBudget !== null
                                ? `${bucket.currency} ${bucket.approvedBudget}`
                                : `${bucket.currency} Unavailable`}
                            </div>
                          ))
                        )}
                      </td>
                      <td>
                        {!stats ? (
                          <span className="muted">Unavailable</span>
                        ) : stats.currencies.length === 0 ? (
                          <span className="muted">—</span>
                        ) : (
                          stats.currencies.map((bucket) => (
                            <div
                              key={bucket.currency}
                              className="portfolio-money-line"
                            >
                              <span>
                                {bucket.recordedSpend !== null
                                  ? `${bucket.currency} ${bucket.recordedSpend}`
                                  : `${bucket.currency} Unavailable`}
                              </span>
                              <small className="portfolio-row-meta">
                                {bucket.partial
                                  ? "Partial ledger · usage Unknown"
                                  : bucket.usagePercent !== null
                                    ? `${bucket.usagePercent}% used`
                                    : `Usage Unknown (${bucket.usageReason ?? "unavailable"})`}
                              </small>
                            </div>
                          ))
                        )}
                      </td>
                      <td>
                        {!stats ? (
                          <span className="muted">Unavailable</span>
                        ) : stats.currencies.length === 0 ? (
                          <span className="muted">—</span>
                        ) : (
                          stats.currencies.map((bucket) => (
                            <div
                              key={bucket.currency}
                              className={
                                bucket.remaining !== null &&
                                isNegativeDecimal(bucket.remaining)
                                  ? "portfolio-money-line portfolio-overrun"
                                  : "portfolio-money-line"
                              }
                            >
                              {bucket.remaining !== null
                                ? `${bucket.currency} ${bucket.remaining}${isNegativeDecimal(bucket.remaining) ? " (overrun)" : ""}`
                                : `Unknown (${bucket.usageReason ?? "unavailable"})`}
                            </div>
                          ))
                        )}
                      </td>
                      <td>
                        {stats ? (
                          <span>{stats.reviewCount}</span>
                        ) : (
                          <span className="muted">Unavailable</span>
                        )}
                      </td>
                      <td>
                        <Button
                          variant="secondary"
                          onClick={() => onLoadSummary(row.id)}
                        >
                          Load summary
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
