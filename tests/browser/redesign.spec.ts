import { completeGuides, test, expect, type Page } from "./test";
import AxeBuilder from "@axe-core/playwright";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { components } from "@ppm/contracts/schema";

type S = components["schemas"];
type Snapshot = S["CommandSnapshot"];
const evidenceDirectory = "artifacts/local/frontend-redesign";
const widths = [360, 768, 1024, 1440, 1920];

test.beforeAll(() => mkdirSync(evidenceDirectory, { recursive: true }));
test.beforeEach(async ({ page }) => {
  // This suite tests the application beneath the independently tested welcome tour.
  await page.addInitScript(() => {
    const original = Storage.prototype.getItem;
    Storage.prototype.getItem = function (key: string) {
      return key.startsWith("ppm-tutorial-v1:")
        ? JSON.stringify({ version: 1, status: "completed", step: 7 })
        : original.call(this, key);
    };
  });
});

async function login(page: Page, account: "command" | "document" = "command") {
  test.skip(!process.env.PPM_IDENTITY_FIXTURE, "Use isolated browser runner");
  const f = JSON.parse(readFileSync(process.env.PPM_IDENTITY_FIXTURE!, "utf8"));
  const email = account === "document" ? f.document_email : f.command_email;
  const org = account === "document" ? f.document_org : f.command_org;
  await page.goto("/login");
  await page.getByLabel("Email address", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(f.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page
    .getByRole("combobox", { name: "Organization", exact: true })
    .selectOption(org);
  await expect(
    page.getByRole("heading", { name: "Organization members" }),
  ).toBeVisible();
  const csrf = (await page.context().cookies()).find(
    (c) => c.name === "ppm_csrf",
  )!.value;
  const headers = {
    origin: process.env.PPM_WEB_URL!,
    "x-csrf-token": csrf,
    "x-organization-id": org,
  };
  return { f, headers };
}

function calendarDate(timeZone: string, offset = 0) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "numeric",
    day: "numeric",
  }).formatToParts(new Date());
  const part = (type: string) =>
    Number(parts.find((value) => value.type === type)?.value);
  return new Date(
    Date.UTC(part("year"), part("month") - 1, part("day") + offset),
  )
    .toISOString()
    .slice(0, 10);
}

async function theme(page: Page, value: "light" | "dark") {
  if ((await page.locator("html").getAttribute("data-theme")) !== value)
    await page
      .getByRole("button", { name: `Switch to ${value} theme` })
      .click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", value);
}

async function captureMatrix(page: Page, state: "populated" | "empty") {
  for (const color of ["light", "dark"] as const) {
    await theme(page, color);
    for (const width of widths) {
      await page.setViewportSize({ width, height: 1000 });
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
      const result = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
        .analyze();
      expect(
        result.violations.map((v) => ({
          id: v.id,
          nodes: v.nodes.map((n) => n.target),
        })),
      ).toEqual([]);
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({
        path: `${evidenceDirectory}/home-${state}-${color}-${width}.png`,
        fullPage: true,
        animations: "disabled",
      });
    }
  }
}

test("redesign: live snapshot, scoped filters, complete server pages and project deep links", async ({
  page,
}) => {
  test.setTimeout(180000);
  const { headers } = await login(page);
  async function create(kind: string, values: Record<string, unknown>) {
    const r = await page.request.post(`/api/v1/delivery/${kind}`, {
      headers: { ...headers, "idempotency-key": crypto.randomUUID() },
      data: { kind, name: `Redesign ${kind}`, ...values },
    });
    expect(r.status(), await r.text()).toBe(201);
    return r.json();
  }
  const settingsResponse = await page.request.get(
    "/api/v1/delivery/settings?limit=100",
    { headers },
  );
  expect(settingsResponse.ok()).toBe(true);
  const settings: S["PageView"] = await settingsResponse.json();
  const savedSettings = settings.items.find((s) => s.data.kind === "settings");
  const timezone =
    savedSettings?.data.kind === "settings"
      ? savedSettings.data.timezone
      : "Asia/Kolkata";
  if (!savedSettings) await create("settings", { timezone, currency: "INR" });
  const portfolio = await create("portfolios", {
    name: `Redesign verification ${crypto.randomUUID().slice(0, 8)}`,
  });
  const projects: { id: string }[] = [];
  for (let i = 1; i <= 7; i++)
    projects.push(
      await create("projects", {
        name: `Redesign project ${i}`,
        portfolio_id: portfolio.id,
        currency: "INR",
        status: "active",
      }),
    );
  await create("expenditures", {
    project_id: projects[0].id,
    amount: "125.00",
    currency: "INR",
    spent_on: calendarDate(timezone, -10),
  });
  await create("expenditures", {
    project_id: projects[0].id,
    amount: "375.00",
    currency: "INR",
    spent_on: calendarDate(timezone, -60),
  });
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /Welcome,/ })).toBeVisible();
  await page
    .getByRole("combobox", { name: "Portfolio scope", exact: true })
    .selectOption(portfolio.id);
  await expect(
    page.getByRole("button", { name: /^Visible projects/ }).locator("strong"),
  ).toHaveText("7");
  await expect(
    page.getByRole("button", { name: /^Health coverage/ }).locator("strong"),
  ).toHaveText("0%");
  await expect(page.locator(".period-spend-value strong")).toHaveText(
    "125.00 INR",
  );
  await expect(page.locator(".snapshot-meta")).toContainText(
    `${calendarDate(timezone, -29)} to ${calendarDate(timezone, 1)} (end excluded)`,
  );
  await page
    .getByRole("button", { name: "Unknown health 7", exact: true })
    .click();
  await expect(page.locator("#projects-in-focus [role=status]")).toHaveText(
    "7 of 7 visible projects · Unknown health",
  );
  await page.getByLabel("Filter Projects in focus").fill("Redesign project 7");
  await expect(
    page.getByRole("link", { name: "Redesign project 7", exact: true }),
  ).toBeVisible();
  const updated = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return (
      url.pathname === "/api/v1/command/snapshot" &&
      url.searchParams.get("portfolio_id") === portfolio.id &&
      url.searchParams.get("start") === calendarDate(timezone, -89) &&
      url.searchParams.get("end") === calendarDate(timezone, 1)
    );
  });
  await page
    .getByRole("combobox", { name: "Activity period", exact: true })
    .selectOption("90");
  const updatedResponse = await updated;
  expect(updatedResponse.ok()).toBe(true);
  const snapshot: Snapshot = await updatedResponse.json();
  expect(snapshot.projects).toHaveLength(7);
  expect(snapshot.projects.every((p) => p.computed_health === "Unknown")).toBe(
    true,
  );
  expect(snapshot.totals.find((m) => m.key === "INR_period_spend")?.value).toBe(
    "500.00",
  );
  await expect(page.locator(".period-spend-value strong")).toHaveText(
    "500.00 INR",
  );
  await expect(page.locator(".snapshot-meta")).toContainText(
    `${snapshot.start} to ${snapshot.end} (end excluded)`,
  );
  await page.setViewportSize({ width: 1440, height: 1000 });
  await theme(page, "light");
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({
    path: `${evidenceDirectory}/home-live-light-1440.png`,
    fullPage: true,
    animations: "disabled",
  });
  await page.goto("/projects");
  await page
    .getByRole("searchbox", { name: "Search records", exact: true })
    .fill("Redesign project");
  await expect(
    page.getByRole("cell", { name: "Redesign project 7", exact: true }),
  ).toBeVisible();
  await expect(page.locator(".data-table tbody tr")).toHaveCount(7);
  await page
    .getByRole("button", { name: "Create projects", exact: true })
    .click();
  const editor = page.getByRole("dialog", {
    name: "Create Projects",
    exact: true,
  });
  await editor
    .getByRole("textbox", { name: "Name", exact: true })
    .fill("Unsaved regression record");
  page.once("dialog", (dialog) => dialog.dismiss());
  await page.keyboard.press("Escape");
  await expect(editor).toBeVisible();
  await expect(
    editor.getByRole("textbox", { name: "Name", exact: true }),
  ).toHaveValue("Unsaved regression record");
  page.once("dialog", (dialog) => dialog.accept());
  await editor.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(editor).not.toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({
    path: `${evidenceDirectory}/projects-list-live-light-1440.png`,
    fullPage: true,
    animations: "disabled",
  });
  await page.goto(`/projects/${projects[0].id}`);
  await expect(
    page
      .getByRole("navigation", { name: "Primary navigation" })
      .getByRole("link", { name: "Projects", exact: true }),
  ).toHaveAttribute("aria-current", "page");
  await expect(
    page.locator(".metric-card").filter({ hasText: "Approved budget" }),
  ).not.toContainText("undefined");
  await expect(
    page.getByRole("heading", { name: "Project overview", exact: true }),
  ).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({
    path: `${evidenceDirectory}/project-detail-live-light-1440.png`,
    fullPage: true,
    animations: "disabled",
  });
  expect(errors).toEqual([]);
});

test("redesign: snapshot categories reconcile, accessible filters and recoverable unavailable/empty states", async ({
  page,
}) => {
  test.setTimeout(300000);
  await page.clock.setFixedTime(new Date("2026-10-29T19:00:00Z"));
  const { f } = await login(page);
  // These complete, explicitly synthetic browser fixtures are independent of the
  // preceding live test. Only browser responses are mocked; no tenant records change.
  const stamp = "2026-10-29T19:00:00Z";
  const portfolio: S["RecordView"] = {
    id: "synthetic-portfolio",
    organization_id: f.command_org,
    revision: 1,
    created_at: stamp,
    updated_at: stamp,
    data: {
      kind: "portfolios",
      name: "Example browser scope",
      archived: false,
      description: "Synthetic browser fixture only",
    },
  };
  const synthetic: Snapshot = {
    amber: "30",
    red: "60",
    compute_ms: 0,
    computed_at: stamp,
    start: "2026-10-01",
    end: "2026-10-31",
    limitations: [
      "Synthetic browser state only; no organization records changed.",
    ],
    metric_version: "command-v1",
    risk_rule: "risk-rule-v1",
    policy_revision: 1,
    portfolio_id: null,
    scope: "Synthetic browser-only permitted project scope",
    stale_days: 7,
    timezone: "Asia/Kolkata",
    records: [],
    resources: [],
    teams: [],
    totals: [],
    velocity: [],
    projects: ["Green", "Amber", "Red", "Unknown"].map((health, i) => ({
      id: `synthetic-${i}`,
      name: `Example ${health} project`,
      portfolio_id: portfolio.id,
      computed_health: health,
      reported_health: health,
      discrepancy: false,
      can_edit: false,
      metrics: [
        {
          key: "health",
          label: "Evidence health",
          value: ["90", "50", "20", null][i],
          unit: "health points",
          period: "Current snapshot 2026-10-30",
          source: "Synthetic browser fixture only",
          source_updated_at: health === "Unknown" ? null : stamp,
          freshness: health === "Unknown" ? "missing" : "fresh",
          status: health === "Unknown" ? "unknown" : "available",
          coverage_percent: health === "Unknown" ? "0" : "100",
          explanation: "Browser-only category state; no inference or live data",
          facts: [],
        },
      ],
    })),
  };
  let mode: "populated" | "error" | "empty" = "populated";
  const queries: URLSearchParams[] = [];
  await page.route("**/api/v1/delivery/portfolios?*", async (route) => {
    const viewer =
      route.request().headers()["x-organization-id"] === f.viewer_org;
    const data: S["PageView"] = {
      as_of: stamp,
      items: viewer ? [] : [portfolio],
      limit: 100,
      offset: 0,
      total: viewer ? 0 : 1,
    };
    await route.fulfill({ json: data });
  });
  await page.route("**/api/v1/command/snapshot?*", async (route) => {
    const query = new URL(route.request().url()).searchParams;
    queries.push(query);
    const viewer =
      route.request().headers()["x-organization-id"] === f.viewer_org;
    if (mode === "error" && !viewer) {
      await route.fulfill({
        status: 503,
        json: { detail: "Snapshot temporarily unavailable" },
      });
      return;
    }
    const empty = mode === "empty" || viewer;
    const period = `${query.get("start")} to ${query.get("end")} (end excluded)`;
    const days =
      (Date.parse(query.get("end")!) - Date.parse(query.get("start")!)) /
      86400000;
    const totals: S["Metric"][] = ["INR", "USD"].map((currency) => ({
      key: `${currency}_period_spend`,
      label: `${currency} Period recorded spend`,
      value:
        currency === "INR"
          ? days === 90
            ? "500.00"
            : "125.00"
          : days === 90
            ? "100.00"
            : "25.00",
      unit: currency,
      period,
      source: "Synthetic browser fixture only",
      source_updated_at: stamp,
      freshness: currency === "INR" ? "fresh" : "stale",
      status: currency === "INR" ? "available" : "partial",
      coverage_percent: "100",
      explanation: "No FX conversion; browser-only example",
      facts: [],
    }));
    const data: Snapshot = {
      ...synthetic,
      start: query.get("start")!,
      end: query.get("end")!,
      portfolio_id: query.get("portfolio_id"),
      projects: empty ? [] : synthetic.projects,
      totals: empty ? [] : totals,
    };
    await route.fulfill({ json: data });
  });
  await page.goto("/");
  const stats = page.locator(".overview-metric strong");
  await expect(stats).toHaveText(["4", "2", "1", "75%"]);
  expect(queries.at(-1)?.get("start")).toBe("2026-10-01");
  expect(queries.at(-1)?.get("end")).toBe("2026-10-31");
  await expect(page.locator(".snapshot-meta")).toContainText("10/30/2026");
  await expect(page.locator(".period-spend-value strong")).toHaveText([
    "125.00 INR",
    "25.00 USD",
  ]);
  await expect(page.locator(".spend-quality")).toHaveText([
    "Available · Source fresh",
    "Partial ledger · Source stale",
  ]);
  await page
    .getByRole("combobox", { name: "Activity period", exact: true })
    .selectOption("90");
  await expect(page.locator(".period-spend-value strong")).toHaveText([
    "500.00 INR",
    "100.00 USD",
  ]);
  expect(queries.at(-1)?.get("start")).toBe("2026-08-02");
  expect(queries.at(-1)?.get("end")).toBe("2026-10-31");
  await page
    .getByRole("combobox", { name: "Portfolio scope", exact: true })
    .selectOption(portfolio.id);
  await expect(
    page.getByRole("button", { name: /^Visible projects/ }).locator("strong"),
  ).toHaveText("4");
  await page.getByRole("button", { name: /^Need attention/ }).click();
  await expect(page.locator("#projects-in-focus tbody tr")).toHaveCount(2);
  const amberProject = page
    .getByRole("region", { name: "Projects in focus", exact: true })
    .getByRole("link", { name: "Example Amber project", exact: true });
  await expect(amberProject).toBeVisible();
  await expect(amberProject).toHaveAttribute("href", "/projects/synthetic-1");
  await page
    .getByRole("button", { name: "Unknown health 1", exact: true })
    .click();
  await expect(page.locator("#projects-in-focus tbody tr")).toHaveCount(1);
  await page
    .getByRole("button", { name: "Show all health categories" })
    .click();
  await page.getByText("View chart data table", { exact: true }).click();
  await expect(
    page
      .getByRole("region", { name: "Health distribution data" })
      .locator("tbody tr"),
  ).toHaveCount(4);
  await captureMatrix(page, "populated");
  mode = "error";
  await page.getByRole("button", { name: "Refresh", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Portfolio snapshot unavailable" }),
  ).toBeVisible();
  await expect(stats).toHaveText(["—", "—", "—", "—"]);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({
    path: `${evidenceDirectory}/home-unavailable-dark-1920.png`,
    fullPage: true,
    animations: "disabled",
  });
  mode = "empty";
  await page.getByRole("button", { name: "Retry snapshot" }).click();
  await expect(stats).toHaveText(["0", "0", "0", "Unavailable"]);
  await expect(
    page.getByText("No permitted projects in this scope.", { exact: false }),
  ).toBeVisible();
  await expect(
    page.getByText("No financial totals are available in this scope.", {
      exact: false,
    }),
  ).toBeVisible();
  await captureMatrix(page, "empty");
  // A genuine organization switch must remount all scope, period and health state.
  mode = "populated";
  await page.getByRole("button", { name: "Refresh", exact: true }).click();
  await expect(stats).toHaveText(["4", "2", "1", "75%"]);
  await page
    .getByRole("button", { name: "Unknown health 1", exact: true })
    .click();
  await page
    .getByRole("combobox", { name: "Organization", exact: true })
    .selectOption(f.viewer_org);
  await expect(page.locator(".access-list")).toContainText("Viewer");
  await expect(
    page.getByRole("combobox", { name: "Portfolio scope", exact: true }),
  ).toHaveValue("");
  await expect(
    page.getByRole("combobox", { name: "Activity period", exact: true }),
  ).toHaveValue("30");
  await expect(stats).toHaveText(["0", "0", "0", "Unavailable"]);
  await expect(page.locator("#projects-in-focus [role=status]")).toHaveText(
    "0 of 0 visible projects · All health categories",
  );
  await expect(
    page.getByRole("link", { name: /^Example .* project$/ }),
  ).toHaveCount(0);
  await expect(
    page
      .getByRole("combobox", { name: "Portfolio scope", exact: true })
      .locator("option"),
  ).toHaveCount(1);
});

type DiagFixtureOptions = {
  organizationId: string;
  stamp?: string;
};

const DIAG_IDS = {
  portfolio: "00000000-0000-4000-8000-00000000d001",
  projectA: "00000000-0000-4000-8000-00000000d101",
  projectB: "00000000-0000-4000-8000-00000000d102",
  milestoneA: "00000000-0000-4000-8000-00000000d201",
  riskA: "00000000-0000-4000-8000-00000000d301",
  riskB: "00000000-0000-4000-8000-00000000d302",
  docA: "00000000-0000-4000-8000-00000000d401",
  citationA: "00000000-0000-4000-8000-00000000d402",
  turnA: "00000000-0000-4000-8000-00000000d501",
  turnB: "00000000-0000-4000-8000-00000000d502",
  turnBeta: "00000000-0000-4000-8000-00000000d503",
} as const;

const LONG_PROJECT_A_NAME =
  "Alpha Settlement Platform Modernization Across Regional Clearing Windows";

function buildDiagnosisFixtures({
  organizationId,
  stamp = "2026-10-29T19:00:00Z",
}: DiagFixtureOptions) {
  const portfolio: S["RecordView"] = {
    id: DIAG_IDS.portfolio,
    organization_id: organizationId,
    revision: 1,
    created_at: stamp,
    updated_at: stamp,
    data: {
      kind: "portfolios",
      name: "Diagnosis test portfolio",
      archived: false,
      description: "Disposable typed browser fixture",
    },
  };
  const metricBase = (
    key: string,
    label: string,
    value: string | null,
    unit: string,
    explanation: string,
    sourceUpdatedAt: string | null,
  ): S["Metric"] => ({
    key,
    label,
    value,
    unit,
    period: "Current snapshot 2026-10-30",
    source: "Disposable diagnosis fixture",
    source_updated_at: sourceUpdatedAt,
    freshness: sourceUpdatedAt ? "fresh" : "missing",
    status: value === null ? "unknown" : "available",
    coverage_percent: value === null ? "0" : "100",
    explanation,
    facts: [
      {
        id: DIAG_IDS.riskA,
        kind: "risks",
        name: "Clearing window slippage",
        detail: "Disposable supporting evidence fact",
        updated_at: sourceUpdatedAt ?? stamp,
      },
    ],
  });
  const projectA: S["ProjectMetrics"] = {
    id: DIAG_IDS.projectA,
    name: LONG_PROJECT_A_NAME,
    portfolio_id: portfolio.id,
    computed_health: "Amber",
    reported_health: "Green",
    discrepancy: true,
    can_edit: false,
    metrics: [
      metricBase(
        "health",
        "Evidence health",
        "58",
        "health points",
        "Weighted health below Green threshold.",
        "2026-10-29T18:15:00Z",
      ),
      metricBase(
        "risk",
        "Weighted risk",
        "42",
        "risk points",
        "Weighted risk across schedule, financial and capacity.",
        "2026-10-29T18:15:00Z",
      ),
      metricBase(
        "schedule_risk",
        "Schedule risk",
        "50",
        "risk points",
        "Schedule forecast trails baseline by 12 days.",
        "2026-10-29T18:10:00Z",
      ),
      metricBase(
        "financial_risk",
        "Financial risk",
        "40",
        "risk points",
        "Forecast spend exceeds approved baseline by 8%.",
        "2026-10-29T18:05:00Z",
      ),
      metricBase(
        "capacity_risk",
        "Capacity risk",
        "20",
        "risk points",
        "Core settlement team allocated at 112% next 28 days.",
        "2026-10-29T18:00:00Z",
      ),
      metricBase(
        "critical",
        "Overdue critical milestones",
        "2",
        "milestones",
        "Two critical milestones are past target date.",
        "2026-10-29T18:20:00Z",
      ),
    ],
  };
  const projectB: S["ProjectMetrics"] = {
    id: DIAG_IDS.projectB,
    name: "Bravo Ledger Onboarding",
    portfolio_id: portfolio.id,
    computed_health: "Unknown",
    reported_health: "Unknown",
    discrepancy: false,
    can_edit: false,
    metrics: [
      metricBase(
        "health",
        "Evidence health",
        null,
        "health points",
        "Missing schedule, financial and capacity inputs.",
        null,
      ),
      metricBase(
        "schedule_risk",
        "Schedule risk",
        null,
        "risk points",
        "Baseline dates are missing for Bravo.",
        null,
      ),
      metricBase(
        "financial_risk",
        "Financial risk",
        null,
        "risk points",
        "Approved budget is missing for Bravo.",
        null,
      ),
      metricBase(
        "capacity_risk",
        "Capacity risk",
        null,
        "risk points",
        "No 28-day allocations recorded for Bravo.",
        null,
      ),
    ],
  };
  const snapshot: Snapshot = {
    amber: "30",
    red: "60",
    compute_ms: 0,
    computed_at: stamp,
    start: "2026-10-01",
    end: "2026-10-31",
    limitations: ["Disposable diagnosis browser fixture only."],
    metric_version: "command-v1",
    risk_rule: "risk-rule-v1",
    policy_revision: 1,
    portfolio_id: null,
    scope: "Disposable permitted project scope",
    stale_days: 7,
    timezone: "Asia/Kolkata",
    records: [],
    resources: [],
    teams: [],
    totals: [projectA.metrics[0]],
    velocity: [],
    projects: [projectA, projectB],
  };
  const briefingA: S["ProjectBriefing"] = {
    amber: "30",
    red: "60",
    computed_at: "2026-10-29T18:45:00Z",
    project: projectA,
    forecast: {
      status: "available",
      milestone_id: DIAG_IDS.milestoneA,
      milestone_name: "Regional clearing cutover",
      due_date: "2026-11-12",
      probability: 0.72,
      baseline_brier: 0.24,
      model_brier: 0.18,
      model_version: "milestone-miss-demo-v1",
      generated_at: "2026-10-29T18:45:00Z",
      train_size: 400,
      test_size: 100,
      features: {
        days_remaining: 14,
        overdue_work: 3,
        blocked_work: 1,
        completion_fraction: 0.65,
      },
    },
  };
  const briefingB: S["ProjectBriefing"] = {
    amber: "30",
    red: "60",
    computed_at: "2026-10-29T18:50:00Z",
    project: projectB,
    forecast: {
      status: "insufficient",
      reason: "Add an unfinished milestone due within 30 days.",
    },
  };
  const models: S["ChatModelOption"][] = [
    {
      id: "model-alpha",
      label: "Alpha Local Model",
      mode: "local",
      model: "alpha-local:1b",
      provider: "ollama",
    },
    {
      id: "model-beta",
      label: "Beta Local Model",
      mode: "local",
      model: "beta-local:2b",
      provider: "ollama",
    },
  ];
  const answerA: S["ChatAnswer"] = {
    answer: "ALPHA_ANSWER_TOKEN: Schedule and budget drive Amber health.",
    provider: "ollama",
    model: "alpha-local:1b",
    model_id: "model-alpha",
    project_name: projectA.name,
    turn: DIAG_IDS.turnA,
    forecasts: [],
    claims: [
      {
        text: "ALPHA_CLAIM_TOKEN: Clearing window slippage raised schedule risk.",
        sources: [
          {
            id: DIAG_IDS.riskA,
            kind: "risks",
            name: "Risk record A",
            project_id: projectA.id,
          },
          {
            id: DIAG_IDS.citationA,
            kind: "document_citation",
            name: "Cutover charter citation",
            project_id: projectA.id,
            document_id: DIAG_IDS.docA,
          },
        ],
      },
    ],
  };
  const answerBeta: S["ChatAnswer"] = {
    answer: "BETA_MODEL_ANSWER_TOKEN: Reconcile forecast cost and milestones.",
    provider: "ollama",
    model: "beta-local:2b",
    model_id: "model-beta",
    project_name: projectA.name,
    turn: DIAG_IDS.turnBeta,
    forecasts: [],
    claims: [
      {
        text: "BETA_MODEL_CLAIM_TOKEN: Budget variance confirmed by plan.",
        sources: [
          {
            id: DIAG_IDS.riskA,
            kind: "budget_lines",
            name: "Budget line A",
            project_id: projectA.id,
          },
        ],
      },
    ],
  };
  const answerB: S["ChatAnswer"] = {
    answer: "BRAVO_ANSWER_TOKEN: Missing baselines keep health Unknown.",
    provider: "groq",
    model: "bravo-cloud-fixture",
    model_id: "model-alpha",
    project_name: projectB.name,
    turn: DIAG_IDS.turnB,
    forecasts: [],
    claims: [
      {
        text: "BRAVO_CLAIM_TOKEN: Add approved budget and 28-day allocations.",
        sources: [
          {
            id: DIAG_IDS.riskB,
            kind: "risks",
            name: "Risk record B",
            project_id: projectB.id,
          },
        ],
      },
    ],
  };
  return {
    portfolio,
    projectA,
    projectB,
    snapshot,
    briefingA,
    briefingB,
    models,
    answerA,
    answerBeta,
    answerB,
  };
}

const diagnosisViewports = [
  { width: 320, height: 800, name: "320x800" },
  { width: 360, height: 800, name: "360x800" },
  { width: 720, height: 470, name: "720x470" },
  { width: 768, height: 1000, name: "768x1000" },
  { width: 1040, height: 900, name: "1040x900" },
  { width: 1440, height: 940, name: "1440x940" },
] as const;

async function captureDiagnosisMatrix(
  page: Page,
  prefix: string,
  reopen: () => Promise<void>,
) {
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const color of ["light", "dark"] as const) {
    if ((await page.locator("html").getAttribute("data-theme")) !== color) {
      await page.keyboard.press("Escape");
      await expect(page.locator("dialog[open]")).toHaveCount(0);
      await theme(page, color);
      await reopen();
    }
    for (const vp of diagnosisViewports) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await expect(page.locator("dialog[open]")).toBeVisible();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
        `Document overflow for ${prefix} ${color} ${vp.name}`,
      ).toBeLessThanOrEqual(vp.width);
      expect(
        await page.evaluate(() => {
          const dialog = document.querySelector("dialog[open]");
          return dialog ? dialog.scrollWidth <= dialog.clientWidth + 1 : true;
        }),
        `Drawer overflow for ${prefix} ${color} ${vp.name}`,
      ).toBe(true);
      const result = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
        .analyze();
      expect(
        result.violations.map((v) => ({
          id: v.id,
          nodes: v.nodes.map((n) => n.target),
        })),
        `Axe violations for ${prefix} ${color} ${vp.name}`,
      ).toEqual([]);
      await page.evaluate(() => {
        const dialog = document.querySelector("dialog[open]");
        if (dialog) dialog.scrollTop = 0;
      });
      await page.screenshot({
        path: `${evidenceDirectory}/${prefix}-${color}-${vp.name}.png`,
        animations: "disabled",
      });
      if (vp.name === "1440x940") {
        await page.evaluate(() => {
          const dialog = document.querySelector("dialog[open]");
          if (dialog) dialog.scrollTop = dialog.scrollHeight;
        });
        await page.screenshot({
          path: `${evidenceDirectory}/${prefix}-${color}-ai-1440x940.png`,
          animations: "disabled",
        });
      }
    }
  }
}

async function waitFrames(page: Page, count = 3) {
  await page.evaluate(
    (n) =>
      new Promise<void>((resolve) => {
        let left = n;
        function tick() {
          if (--left <= 0) resolve();
          else requestAnimationFrame(tick);
        }
        requestAnimationFrame(tick);
      }),
    count,
  );
}

type TrapEntry = {
  id: number;
  method: string;
  path: string;
  org: string | null;
  projectId: string | null;
  modelId: string | null;
  previousTurn: string | null;
  question: string;
  hadSignal: boolean;
  aborted: boolean;
};

type TrapController = {
  calls: TrapEntry[];
  resolve(
    id: number,
    options: {
      status: number;
      body: unknown;
      delayJson?: boolean;
    },
  ): void;
  resolveJson(id: number): void;
  reject(id: number, message: string, name?: string): void;
};

declare global {
  interface Window {
    __sol62DiagTrap?: TrapController;
  }
}

test("redesign: diagnosis drawer preserves deterministic evidence, model controls, attribution, links and keyboard focus", async ({
  page,
}) => {
  test.setTimeout(240000);
  await page.clock.setFixedTime(new Date("2026-10-29T19:00:00Z"));
  const origin = process.env.PPM_WEB_URL!;
  const errors: string[] = [];
  const consoleErrors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  await page.route(/^https?:\/\//, async (route) => {
    if (new URL(route.request().url()).origin === origin)
      await route.continue();
    else await route.abort();
  });
  const { f } = await login(page, "document");
  const fx = buildDiagnosisFixtures({ organizationId: f.document_org });
  let statusMode: S["ChatStatus"]["state"] = "disabled";
  let briefingMode: "ok" | "error" = "ok";
  let chatMode: "alpha" | "beta" | "503" | "401" = "alpha";
  const chatPosts: S["ChatInput"][] = [];

  await page.route("**/api/v1/delivery/portfolios?*", async (route) => {
    const data: S["PageView"] = {
      as_of: fx.snapshot.computed_at,
      items: [fx.portfolio],
      limit: 100,
      offset: 0,
      total: 1,
    };
    await route.fulfill({ json: data });
  });
  await page.route("**/api/v1/command/snapshot?*", async (route) => {
    await route.fulfill({ json: fx.snapshot });
  });
  await page.route("**/api/v1/command/projects/*/briefing", async (route) => {
    if (briefingMode === "error") {
      await route.fulfill({
        status: 503,
        json: { error: { message: "Briefing temporarily unavailable." } },
      });
      return;
    }
    const url = new URL(route.request().url());
    const data = url.pathname.includes(fx.projectB.id)
      ? fx.briefingB
      : fx.briefingA;
    await route.fulfill({ json: data });
  });
  await page.route("**/api/v1/ai/chat/status*", async (route) => {
    const data: S["ChatStatus"] =
      statusMode === "ready"
        ? {
            state: "ready",
            model: fx.models[0].model,
            default_model_id: fx.models[0].id,
            models: fx.models,
          }
        : { state: statusMode, model: null, models: [] };
    await route.fulfill({ json: data });
  });
  await page.route("**/api/v1/ai/chat", async (route) => {
    const body = route.request().postDataJSON() as S["ChatInput"];
    chatPosts.push(body);
    if (chatMode === "503") {
      await route.fulfill({
        status: 503,
        json: { error: { message: "Model service returned 503." } },
      });
      return;
    }
    if (chatMode === "401") {
      await route.fulfill({
        status: 401,
        json: { error: { message: "Session expired." } },
      });
      return;
    }
    await route.fulfill({
      json: chatMode === "beta" ? fx.answerBeta : fx.answerA,
    });
  });

  await page.goto("/");
  await expect(
    page.getByRole("button", { name: /^Visible projects/ }).locator("strong"),
  ).toHaveText("2");

  // 1) Disabled status: zero chat POSTs, deterministic evidence + Reported vs Computed + timestamps + Escape focus return
  const diagnoseA = page.getByRole("button", {
    name: `Diagnose ${fx.projectA.name}`,
    exact: true,
  });
  await diagnoseA.click();
  const dialogA = page.getByRole("dialog", {
    name: `Health, ML & AI diagnosis · ${fx.projectA.name}`,
    exact: true,
  });
  await expect(dialogA).toBeVisible();
  await expect(dialogA.getByText("Disabled", { exact: true })).toBeVisible();
  await expect(
    dialogA.getByText(
      "AI Chat is disabled in this deployment; deterministic evidence breakdown above remains active.",
      { exact: true },
    ),
  ).toBeVisible();
  await expect(
    dialogA.getByRole("button", { name: "Ask AI again", exact: true }),
  ).toBeDisabled();
  await expect(dialogA).toContainText("Reported: Green");
  await expect(dialogA).toContainText("Computed: Amber");
  await expect(dialogA).toContainText("Discrepancy");
  await expect(dialogA).toContainText("2 overdue critical milestones");
  await expect(dialogA).toContainText("Evidence computed:");
  await expect(dialogA).not.toContainText("Loading…");
  await expect(dialogA).toContainText("72%");
  await expect(dialogA).toContainText("Regional clearing cutover");
  await expect(
    dialogA.getByRole("link", { name: "Open Metric plans", exact: true }),
  ).toHaveAttribute("href", `/projects/${fx.projectA.id}?kind=metric_plans`);
  await expect(
    dialogA.getByRole("link", { name: "Open Budget lines", exact: true }),
  ).toHaveAttribute("href", `/projects/${fx.projectA.id}?kind=budget_lines`);
  await expect(
    dialogA.getByRole("link", { name: "Open Resource planning", exact: true }),
  ).toHaveAttribute("href", "/resources");
  await expect(
    dialogA.getByRole("link", { name: "Open project", exact: true }),
  ).toHaveAttribute("href", `/projects/${fx.projectA.id}`);
  await expect(
    dialogA.getByRole("link", { name: "Open milestones", exact: true }),
  ).toHaveAttribute("href", `/projects/${fx.projectA.id}?kind=milestones`);
  await expect(
    dialogA.getByRole("link", { name: "Open ML Forecasts", exact: true }),
  ).toHaveAttribute("href", `/projects/${fx.projectA.id}/forecasts`);
  await expect(
    dialogA.getByRole("link", { name: "Open AI Chat", exact: true }),
  ).toHaveAttribute("href", `/ai?project=${fx.projectA.id}`);
  expect(chatPosts).toHaveLength(0);
  await expect(
    dialogA.getByRole("button", {
      name: `Close Health, ML & AI diagnosis · ${fx.projectA.name}`,
      exact: true,
    }),
  ).toBeFocused();
  // Verify Tab containment stays inside dialog
  await page.keyboard.press("Shift+Tab");
  expect(
    await page.evaluate(() =>
      Boolean(document.activeElement?.closest("dialog[open]")),
    ),
  ).toBe(true);
  await page.keyboard.press("Escape");
  await expect(dialogA).not.toBeVisible();
  await expect(diagnoseA).toBeFocused();

  // 2) Unavailable status on missing-risk project B: zero chat POSTs, truthful Missing state
  statusMode = "unavailable";
  const diagnoseB = page.getByRole("button", {
    name: `Diagnose ${fx.projectB.name}`,
    exact: true,
  });
  await diagnoseB.click();
  const dialogB = page.getByRole("dialog", {
    name: `Health, ML & AI diagnosis · ${fx.projectB.name}`,
    exact: true,
  });
  await expect(dialogB).toBeVisible();
  await expect(dialogB.getByText("Unavailable", { exact: true })).toBeVisible();
  await expect(
    dialogB.getByText(
      "AI models are currently unavailable; deterministic cause and ML forecast above remain active.",
      { exact: true },
    ),
  ).toBeVisible();
  await expect(dialogB).toContainText("Missing");
  await expect(dialogB).toContainText("More project data needed.");
  await expect(dialogB).toContainText("Reported: Unknown");
  await expect(dialogB).toContainText("Computed: Unknown");
  expect(chatPosts).toHaveLength(0);
  await page.keyboard.press("Escape");
  await expect(dialogB).not.toBeVisible();
  await expect(diagnoseB).toBeFocused();

  // 3) Ready status: automatic single diagnosis, exact payload, attribution, exact citation URLs, full viewport/theme/Axe matrix
  statusMode = "ready";
  chatMode = "alpha";
  await diagnoseA.click();
  await expect(dialogA).toBeVisible();
  await expect(dialogA).toContainText(fx.answerA.answer);
  await expect(dialogA).toContainText("ollama · alpha-local:1b");
  await expect(
    dialogA.getByRole("link", { name: "Risk record A", exact: true }),
  ).toHaveAttribute(
    "href",
    `/projects/${fx.projectA.id}?kind=risks&record=${DIAG_IDS.riskA}`,
  );
  await expect(
    dialogA.getByRole("link", {
      name: "Cutover charter citation",
      exact: true,
    }),
  ).toHaveAttribute(
    "href",
    `/documents?project=${fx.projectA.id}&citation=${DIAG_IDS.citationA}&document=${DIAG_IDS.docA}`,
  );
  expect(chatPosts).toHaveLength(1);
  expect(chatPosts[0]).toEqual({
    project_id: fx.projectA.id,
    previous_turn: null,
    model_id: "model-alpha",
    question:
      "Why does this project have its current health status, what are the missing inputs or risks, and what should we fix next?",
  });
  await captureDiagnosisMatrix(page, "diagnosis", async () => {
    await diagnoseA.click();
    await expect(dialogA).toContainText(fx.answerA.answer);
  });

  // 4) Model change -> 503 clears old answer/claims, preserves deterministic evidence & links, retry succeeds
  // Matrix reopened the drawer once to toggle dark theme outside the modal inert layer.
  expect(chatPosts).toHaveLength(2);
  chatMode = "503";
  await dialogA
    .getByRole("combobox", { name: "AI model", exact: true })
    .selectOption("model-beta");
  await expect(dialogA.getByRole("alert")).toContainText(
    "Model service returned 503.",
  );
  await expect(dialogA).not.toContainText(fx.answerA.answer);
  await expect(dialogA).not.toContainText("ALPHA_CLAIM_TOKEN");
  await expect(dialogA).toContainText("Schedule (40%)");
  await expect(dialogA).toContainText("72%");
  expect(chatPosts).toHaveLength(3);
  expect(chatPosts[2].model_id).toBe("model-beta");

  chatMode = "beta";
  await dialogA
    .getByRole("button", { name: "Ask AI again", exact: true })
    .click();
  await expect(dialogA).toContainText(fx.answerBeta.answer);
  await expect(dialogA).toContainText("ollama · beta-local:2b");
  await expect(dialogA.getByRole("alert")).toHaveCount(0);
  await expect(
    dialogA.getByRole("link", { name: "Budget line A", exact: true }),
  ).toHaveAttribute(
    "href",
    `/projects/${fx.projectA.id}?kind=budget_lines&record=${DIAG_IDS.riskA}`,
  );
  expect(chatPosts).toHaveLength(4);
  await page.keyboard.press("Escape");
  await expect(diagnoseA).toBeFocused();

  // 5) Briefing 503 + AI 503 still preserves deterministic causes and action links
  briefingMode = "error";
  chatMode = "503";
  await diagnoseA.click();
  await expect(dialogA).toContainText("Briefing temporarily unavailable.");
  await expect(dialogA).toContainText("Model service returned 503.");
  await expect(dialogA).toContainText("Schedule (40%)");
  await expect(
    dialogA.getByRole("link", { name: "Open project", exact: true }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  briefingMode = "ok";

  // 6) Expired session (401) shows explicit error while deterministic briefing stays active
  chatMode = "401";
  await page.route("**/api/v1/auth/refresh", async (route) => {
    await route.fulfill({
      status: 401,
      json: { error: { message: "Session expired." } },
    });
  });
  await diagnoseA.click();
  await expect(dialogA.getByRole("alert")).toContainText("Session expired.");
  await expect(dialogA).toContainText("Schedule (40%)");
  await expect(dialogA).toContainText("72%");
  await page.unroute("**/api/v1/auth/refresh");
  await page.keyboard.press("Escape");
  chatMode = "alpha";

  // 7) Detached opener returns focus to stable #focus-title heading
  // (With native modal inerting and synchronous snapshot clearing on Refresh,
  // detach the opener button directly while open to verify the fallback.)
  await page.setViewportSize({ width: 1440, height: 940 });
  await diagnoseA.click();
  await expect(dialogA).toBeVisible();
  await diagnoseA.evaluate((el) => el.remove());
  await page.keyboard.press("Escape");
  await expect(dialogA).not.toBeVisible();
  await expect(page.locator("#focus-title")).toBeFocused();

  // 8) Command center keeps its separate read-only evidence drawer
  await page.goto("/command-center");
  const inspectBtn = page
    .getByRole("button", {
      name: "Inspect Evidence health",
      exact: true,
    })
    .first();
  await expect(inspectBtn).toBeVisible();
  await page.setViewportSize({ width: 1440, height: 940 });
  const cmdDrawer = page.getByRole("dialog", {
    name: "Evidence health evidence",
    exact: true,
  });
  for (const color of ["light", "dark"] as const) {
    await theme(page, color);
    await inspectBtn.click();
    await expect(cmdDrawer).toBeVisible();
    await expect(cmdDrawer).toContainText("58 health points");
    await expect(cmdDrawer).toContainText("Clearing window slippage");
    await page.screenshot({
      path: `${evidenceDirectory}/command-evidence-${color}-1440x940.png`,
      animations: "disabled",
    });
    await page.keyboard.press("Escape");
    await expect(cmdDrawer).not.toBeVisible();
    await expect(inspectBtn).toBeFocused();
  }

  expect(errors).toEqual([]);
  expect(
    consoleErrors.filter(
      (line) => !line.includes("503") && !line.includes("401"),
    ),
  ).toEqual([]);
});

test("redesign: diagnosis isolates late responses, aborts stale runs, clears prior output and scopes organization switches", async ({
  page,
}) => {
  test.setTimeout(180000);
  await page.clock.setFixedTime(new Date("2026-10-29T19:00:00Z"));
  const origin = process.env.PPM_WEB_URL!;
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route(/^https?:\/\//, async (route) => {
    if (new URL(route.request().url()).origin === origin)
      await route.continue();
    else await route.abort();
  });

  // Wrap window.fetch strictly for POST /api/v1/ai/chat so our test transport
  // records AbortSignal state AND deliberately ignores cancellation.
  await page.addInitScript(() => {
    const originalFetch = window.fetch.bind(window);
    const pending = new Map<
      number,
      {
        resolve: (response: Response) => void;
        reject: (err: Error) => void;
        resolveJson?: () => void;
      }
    >();
    const calls: TrapEntry[] = [];
    let nextId = 1;
    window.__sol62DiagTrap = {
      calls,
      resolve(id, { status, body, delayJson }) {
        const entry = pending.get(id);
        if (!entry) return;
        pending.delete(id);
        const headers = new Headers({ "content-type": "application/json" });
        if (delayJson) {
          const jsonPromise = new Promise<unknown>((resJson) => {
            entry.resolveJson = () => resJson(body);
          });
          pending.set(id, entry);
          const fakeResponse = {
            ok: status >= 200 && status < 300,
            status,
            statusText: status === 200 ? "OK" : "Error",
            headers,
            json: () => jsonPromise,
          } as unknown as Response;
          entry.resolve(fakeResponse);
          return;
        }
        entry.resolve(new Response(JSON.stringify(body), { status, headers }));
      },
      resolveJson(id) {
        const entry = pending.get(id);
        if (!entry?.resolveJson) return;
        pending.delete(id);
        entry.resolveJson();
      },
      reject(id, message, name = "Error") {
        const entry = pending.get(id);
        if (!entry) return;
        pending.delete(id);
        const err = new Error(message);
        err.name = name;
        entry.reject(err);
      },
    };
    window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      const url =
        typeof input === "string"
          ? input
          : input instanceof URL
            ? input.href
            : input.url;
      const method = (
        init?.method ?? (input instanceof Request ? input.method : "GET")
      ).toUpperCase();
      if (
        method === "POST" &&
        new URL(url, window.location.origin).pathname === "/api/v1/ai/chat"
      ) {
        const req = input instanceof Request ? input : new Request(input, init);
        const signal = init?.signal ?? req.signal;
        const parsed = JSON.parse(await req.clone().text()) as {
          project_id?: string | null;
          model_id?: string | null;
          previous_turn?: string | null;
          question?: string;
        };
        const id = nextId++;
        const record: TrapEntry = {
          id,
          method,
          path: "/api/v1/ai/chat",
          org: req.headers.get("x-organization-id"),
          projectId: parsed.project_id ?? null,
          modelId: parsed.model_id ?? null,
          previousTurn: parsed.previous_turn ?? null,
          question: parsed.question ?? "",
          hadSignal: Boolean(signal),
          aborted: Boolean(signal?.aborted),
        };
        if (signal) {
          signal.addEventListener("abort", () => {
            record.aborted = true;
          });
        }
        calls.push(record);
        return new Promise<Response>((resolve, reject) => {
          pending.set(id, { resolve, reject });
        });
      }
      return originalFetch(input, init);
    };
  });

  const { f } = await login(page, "document");
  const fx = buildDiagnosisFixtures({ organizationId: f.document_org });
  await page.route("**/api/v1/delivery/portfolios?*", async (route) => {
    const viewer =
      route.request().headers()["x-organization-id"] === f.viewer_org;
    await route.fulfill({
      json: {
        as_of: fx.snapshot.computed_at,
        items: viewer ? [] : [fx.portfolio],
        limit: 100,
        offset: 0,
        total: viewer ? 0 : 1,
      },
    });
  });
  await page.route("**/api/v1/command/snapshot?*", async (route) => {
    const viewer =
      route.request().headers()["x-organization-id"] === f.viewer_org;
    await route.fulfill({
      json: viewer ? { ...fx.snapshot, projects: [] } : fx.snapshot,
    });
  });
  await page.route("**/api/v1/command/projects/*/briefing", async (route) => {
    const url = new URL(route.request().url());
    await route.fulfill({
      json: url.pathname.includes(fx.projectB.id) ? fx.briefingB : fx.briefingA,
    });
  });
  await page.route("**/api/v1/ai/chat/status*", async (route) => {
    await route.fulfill({
      json: {
        state: "ready",
        model: fx.models[0].model,
        default_model_id: fx.models[0].id,
        models: fx.models,
      } satisfies S["ChatStatus"],
    });
  });

  await page.goto("/");
  await expect(
    page.getByRole("button", { name: /^Visible projects/ }).locator("strong"),
  ).toHaveText("2");

  // Record any leak of A text while B dialog is open
  await page.evaluate((projectBName) => {
    const leaks: string[] = [];
    const obs = new MutationObserver(() => {
      const dialog = document.querySelector("dialog[open]");
      if (dialog?.getAttribute("aria-label")?.includes(projectBName)) {
        const text = dialog.textContent ?? "";
        if (
          text.includes("ALPHA_ANSWER_TOKEN") ||
          text.includes("ALPHA_CLAIM_TOKEN") ||
          text.includes("alpha-local:1b")
        ) {
          leaks.push(text.slice(0, 200));
        }
      }
    });
    obs.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
    });
    (window as unknown as { __sol62Leaks?: string[] }).__sol62Leaks = leaks;
  }, fx.projectB.name);

  const diagnoseA = page.getByRole("button", {
    name: `Diagnose ${fx.projectA.name}`,
    exact: true,
  });
  const diagnoseB = page.getByRole("button", {
    name: `Diagnose ${fx.projectB.name}`,
    exact: true,
  });
  const dialogA = page.getByRole("dialog", {
    name: `Health, ML & AI diagnosis · ${fx.projectA.name}`,
    exact: true,
  });
  const dialogB = page.getByRole("dialog", {
    name: `Health, ML & AI diagnosis · ${fx.projectB.name}`,
    exact: true,
  });

  // Scenario 1: Hold A (delayed JSON too), close, open B, release B then late A (transport ignores abort!)
  await diagnoseA.click();
  await expect
    .poll(() => page.evaluate(() => window.__sol62DiagTrap?.calls.length ?? 0))
    .toBe(1);
  await page.keyboard.press("Escape");
  await expect(dialogA).not.toBeVisible();
  await expect(diagnoseA).toBeFocused();
  // Verify A's signal was passed and aborted on close
  const call1 = await page.evaluate(() => window.__sol62DiagTrap!.calls[0]);
  expect(call1.hadSignal).toBe(true);
  expect(call1.aborted).toBe(true);
  expect(call1.projectId).toBe(fx.projectA.id);
  expect(call1.org).toBe(f.document_org);

  await diagnoseB.click();
  await expect(dialogB).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => window.__sol62DiagTrap?.calls.length ?? 0))
    .toBe(2);
  // No stale answer visible while B is loading
  await expect(dialogB).toContainText("Analyzing project evidence with AI");
  await expect(dialogB).not.toContainText("ALPHA_ANSWER_TOKEN");
  await expect(dialogB).not.toContainText("ALPHA_CLAIM_TOKEN");

  // Resolve B first, then late A (both fetch and JSON parsing)
  await page.evaluate(
    ({ ansB, ansA }) => {
      window.__sol62DiagTrap!.resolve(2, { status: 200, body: ansB });
      window.__sol62DiagTrap!.resolve(1, {
        status: 200,
        body: ansA,
        delayJson: true,
      });
    },
    { ansB: fx.answerB, ansA: fx.answerA },
  );
  await expect(dialogB).toContainText(fx.answerB.answer);
  await page.evaluate(() => window.__sol62DiagTrap!.resolveJson(1));
  await waitFrames(page);
  await expect(dialogB).toContainText(fx.answerB.answer);
  await expect(dialogB).toContainText("groq · bravo-cloud-fixture");
  await expect(dialogB).not.toContainText("ALPHA_ANSWER_TOKEN");
  await expect(dialogB).not.toContainText("ALPHA_CLAIM_TOKEN");
  await expect(
    dialogB.getByRole("link", { name: "Risk record B", exact: true }),
  ).toHaveAttribute(
    "href",
    `/projects/${fx.projectB.id}?kind=risks&record=${DIAG_IDS.riskB}`,
  );
  await expect(dialogB.getByRole("alert")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(diagnoseB).toBeFocused();

  // Scenario 2: Late A error + late finally while B is still pending must keep B busy and silent
  await diagnoseA.click();
  await expect
    .poll(() => page.evaluate(() => window.__sol62DiagTrap?.calls.length ?? 0))
    .toBe(3);
  await page.keyboard.press("Escape");
  await diagnoseB.click();
  await expect
    .poll(() => page.evaluate(() => window.__sol62DiagTrap?.calls.length ?? 0))
    .toBe(4);
  await page.evaluate(() => {
    window.__sol62DiagTrap!.reject(3, "STALE_A_FAILURE");
  });
  await waitFrames(page);
  await expect(dialogB).toContainText("Analyzing project evidence with AI");
  await expect(
    dialogB.getByRole("button", { name: "Analyzing…", exact: true }),
  ).toBeDisabled();
  await expect(dialogB.getByRole("alert")).toHaveCount(0);
  await page.evaluate((ansB) => {
    window.__sol62DiagTrap!.resolve(4, { status: 200, body: ansB });
  }, fx.answerB);
  await expect(dialogB).toContainText(fx.answerB.answer);
  await page.keyboard.press("Escape");

  // Scenario 3: Replacement while pending (switch model before alpha resolves)
  await diagnoseA.click();
  await expect
    .poll(() => page.evaluate(() => window.__sol62DiagTrap?.calls.length ?? 0))
    .toBe(5);
  await dialogA
    .getByRole("combobox", { name: "AI model", exact: true })
    .selectOption("model-beta");
  await expect
    .poll(() => page.evaluate(() => window.__sol62DiagTrap?.calls.length ?? 0))
    .toBe(6);
  const replaced = await page.evaluate(() => ({
    first: window.__sol62DiagTrap!.calls[4],
    second: window.__sol62DiagTrap!.calls[5],
  }));
  expect(replaced.first.aborted).toBe(true);
  expect(replaced.first.modelId).toBe("model-alpha");
  expect(replaced.second.modelId).toBe("model-beta");
  await page.evaluate(
    ({ ansBeta, ansAlpha }) => {
      window.__sol62DiagTrap!.resolve(6, { status: 200, body: ansBeta });
      window.__sol62DiagTrap!.resolve(5, { status: 200, body: ansAlpha });
    },
    { ansBeta: fx.answerBeta, ansAlpha: fx.answerA },
  );
  await waitFrames(page);
  await expect(dialogA).toContainText(fx.answerBeta.answer);
  await expect(dialogA).toContainText("ollama · beta-local:2b");
  await expect(dialogA).not.toContainText("ALPHA_ANSWER_TOKEN");
  await page.keyboard.press("Escape");

  // Scenario 4: Organization switch after closing while A is pending leaks nothing into viewer org
  await diagnoseA.click();
  await expect
    .poll(() => page.evaluate(() => window.__sol62DiagTrap?.calls.length ?? 0))
    .toBe(7);
  await page.keyboard.press("Escape");
  await page
    .getByRole("combobox", { name: "Organization", exact: true })
    .selectOption(f.viewer_org);
  await expect(page.locator(".access-list")).toContainText("Viewer");
  await page.evaluate((ansA) => {
    window.__sol62DiagTrap!.resolve(7, { status: 200, body: ansA });
  }, fx.answerA);
  await waitFrames(page);
  await expect(page.locator("dialog[open]")).toHaveCount(0);
  await expect(page.locator("body")).not.toContainText("ALPHA_ANSWER_TOKEN");
  // Exclude Next.js's empty built-in #__next-route-announcer__ element.
  await expect(
    page.locator("main [role=alert], dialog [role=alert]"),
  ).toHaveCount(0);
  expect(
    await page.evaluate(() => window.__sol62DiagTrap!.calls[6].aborted),
  ).toBe(true);
  expect(
    await page.evaluate(
      () =>
        (window as unknown as { __sol62Leaks?: string[] }).__sol62Leaks ?? [],
    ),
  ).toEqual([]);
  expect(errors).toEqual([]);
});

test("redesign: diagnosis drawer reflows and preserves keyboard focus at native 200 percent zoom", async ({
  browser,
}, info) => {
  test.setTimeout(180000);
  const origin = process.env.PPM_WEB_URL;
  if (!origin) throw new Error("Missing disposable browser origin");
  test.skip(!process.env.PPM_IDENTITY_FIXTURE, "Use isolated browser runner");
  const f = JSON.parse(readFileSync(process.env.PPM_IDENTITY_FIXTURE!, "utf8"));
  const fx = buildDiagnosisFixtures({ organizationId: f.document_org });

  const extensionPath = info.outputPath("diagnosis-zoom-control");
  mkdirSync(extensionPath, { recursive: true });
  writeFileSync(
    join(extensionPath, "manifest.json"),
    JSON.stringify({
      name: "Disposable diagnosis zoom check",
      manifest_version: 3,
      version: "1.0.0",
      permissions: ["tabs"],
      background: { service_worker: "worker.js" },
    }),
  );
  writeFileSync(
    join(extensionPath, "worker.js"),
    "chrome.runtime.onInstalled.addListener(() => {});\n",
  );

  const context = await browser.browserType().launchPersistentContext("", {
    channel: "chromium",
    baseURL: origin,
    viewport: { width: 1440, height: 940 },
    reducedMotion: "reduce",
    ignoreDefaultArgs: ["--disable-extensions"],
    args: [
      "--disable-extensions-except=" + extensionPath,
      "--load-extension=" + extensionPath,
    ],
  });
  try {
    await completeGuides(context);
    await context.route(/^https?:\/\//, async (route) => {
      if (new URL(route.request().url()).origin === origin)
        await route.continue();
      else await route.abort();
    });
    const page = context.pages()[0];
    await page.goto("/login");
    await page
      .getByLabel("Email address", { exact: true })
      .fill(f.document_email);
    await page.getByLabel("Password", { exact: true }).fill(f.password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await page
      .getByRole("combobox", { name: "Organization", exact: true })
      .selectOption(f.document_org);
    await expect(
      page.getByRole("heading", { name: "Organization members" }),
    ).toBeVisible();
    await page.route("**/api/v1/delivery/portfolios?*", async (route) => {
      await route.fulfill({
        json: {
          as_of: fx.snapshot.computed_at,
          items: [fx.portfolio],
          limit: 100,
          offset: 0,
          total: 1,
        },
      });
    });
    await page.route("**/api/v1/command/snapshot?*", async (route) => {
      await route.fulfill({ json: fx.snapshot });
    });
    await page.route("**/api/v1/command/projects/*/briefing", async (route) => {
      await route.fulfill({ json: fx.briefingA });
    });
    await page.route("**/api/v1/ai/chat/status*", async (route) => {
      await route.fulfill({
        json: {
          state: "ready",
          model: fx.models[0].model,
          default_model_id: fx.models[0].id,
          models: fx.models,
        } satisfies S["ChatStatus"],
      });
    });
    await page.route("**/api/v1/ai/chat", async (route) => {
      await route.fulfill({ json: fx.answerA });
    });
    const extension =
      context.serviceWorkers()[0] ??
      (await context.waitForEvent("serviceworker"));
    const zoom = await extension.evaluate(async (testOrigin) => {
      const { tabs } = (
        globalThis as typeof globalThis & {
          chrome: {
            tabs: {
              query(query: { url: string }): Promise<{ id?: number }[]>;
              setZoom(id: number, factor: number): Promise<void>;
              getZoom(id: number): Promise<number>;
            };
          };
        }
      ).chrome;
      const [tab] = await tabs.query({ url: testOrigin + "/*" });
      if (tab?.id === undefined) throw new Error("Disposable PPM tab missing");
      await tabs.setZoom(tab.id, 2);
      return tabs.getZoom(tab.id);
    }, origin);
    expect(zoom).toBe(2);
    await page.goto("/");
    const diagnoseA = page.getByRole("button", {
      name: `Diagnose ${fx.projectA.name}`,
      exact: true,
    });
    const dialogA = page.getByRole("dialog", {
      name: `Health, ML & AI diagnosis · ${fx.projectA.name}`,
      exact: true,
    });
    await expect.poll(() => page.evaluate(() => window.innerWidth)).toBe(720);
    for (const color of ["light", "dark"] as const) {
      await theme(page, color);
      await diagnoseA.click();
      await expect(dialogA).toContainText(fx.answerA.answer);
      await waitFrames(page, 4);
      const overflow = await page.evaluate(() => {
        const dialog = document.querySelector("dialog[open]");
        return {
          width: window.innerWidth,
          docScroll: document.documentElement.scrollWidth,
          docClient: document.documentElement.clientWidth,
          dialogScroll: dialog?.scrollWidth ?? 0,
          dialogClient: dialog?.clientWidth ?? 0,
        };
      });
      expect(overflow.width).toBe(720);
      expect(overflow.docScroll).toBeLessThanOrEqual(overflow.docClient + 1);
      expect(overflow.dialogScroll).toBeLessThanOrEqual(
        overflow.dialogClient + 1,
      );
      await page.evaluate(() => {
        const dialog = document.querySelector("dialog[open]");
        if (dialog) dialog.scrollTop = 0;
      });
      await page.screenshot({
        path: `${evidenceDirectory}/diagnosis-zoom200-${color}-1440x940.png`,
        animations: "disabled",
      });
      await page.keyboard.press("Escape");
      await expect(dialogA).not.toBeVisible();
      await expect(diagnoseA).toBeFocused();
    }
  } finally {
    await context.close();
  }
});

const OV_IDS = {
  portfolioA: "aaaa0000-0000-4000-8000-00000000a001",
  portfolioB: "aaaa0000-0000-4000-8000-00000000b002",
  ownerMira: "bbbb0000-0000-4000-8000-000000000101",
  pFlagGreen: "cccc0000-0000-4000-8000-000000000101",
  pAmberLow: "cccc0000-0000-4000-8000-000000000102",
  pRedMissing: "cccc0000-0000-4000-8000-000000000103",
  pRedTwo: "cccc0000-0000-4000-8000-000000000104",
  pAmberDisc: "cccc0000-0000-4000-8000-000000000105",
  pUnknownClean: "cccc0000-0000-4000-8000-000000000106",
  pGreenClean: "cccc0000-0000-4000-8000-000000000107",
} as const;

const overviewEvidenceDir = "artifacts/local/overview-priority";

function buildOverviewFixtures(orgId: string) {
  const stamp = "2026-10-29T19:00:00Z";
  const portfolios: S["RecordView"][] = [
    {
      id: OV_IDS.portfolioA,
      organization_id: orgId,
      revision: 1,
      created_at: stamp,
      updated_at: stamp,
      data: {
        kind: "portfolios",
        name: "Core Payments",
        archived: false,
        description: "",
      },
    },
    {
      id: OV_IDS.portfolioB,
      organization_id: orgId,
      revision: 1,
      created_at: stamp,
      updated_at: stamp,
      data: {
        kind: "portfolios",
        name: "Regional Expansion",
        archived: false,
        description: "",
      },
    },
  ];
  const mkMetric = (
    key: string,
    label: string,
    value: string | null,
    unit: string,
    status: S["Metric"]["status"] = value === null ? "unknown" : "available",
    freshness: S["Metric"]["freshness"] = value === null ? "missing" : "fresh",
    explanation = `${label} fixture metric`,
  ): S["Metric"] => ({
    key,
    label,
    value,
    unit,
    period: "Current snapshot 2026-10-30",
    source: "Disposable overview fixture",
    source_updated_at: value === null ? null : stamp,
    freshness,
    status,
    coverage_percent: value === null ? "0" : "100",
    explanation,
    facts: [],
  });
  // Intentionally shuffled order to prove the charcoal card sorts a copy deterministically:
  // Expected top 3: pRedTwo (Red, 2 overdue), pRedMissing (Red, missing overdue LAST in Red), pAmberDisc (Amber, 1 overdue, discrepancy)
  // Full Attention (5): pRedTwo, pRedMissing, pAmberDisc, pAmberLow, pFlagGreen
  const projects: S["ProjectMetrics"][] = [
    {
      id: OV_IDS.pGreenClean,
      name: "Unflagged Green Harbor",
      portfolio_id: OV_IDS.portfolioA,
      reported_health: "Green",
      computed_health: "Green",
      discrepancy: false,
      can_edit: false,
      metrics: [
        mkMetric("health", "Evidence health", "92.00", "health points"),
        mkMetric("usage", "Budget use", "64.00", "%"),
        mkMetric("critical", "Overdue critical milestones", "0", "milestones"),
        mkMetric("period_spend", "Period recorded spend", "400.00", "INR"),
      ],
    },
    {
      id: OV_IDS.pFlagGreen,
      name: "Flagged Green Cutover",
      portfolio_id: OV_IDS.portfolioA,
      reported_health: "Green",
      computed_health: "Green",
      discrepancy: true,
      can_edit: false,
      metrics: [
        mkMetric("health", "Evidence health", "84.00", "health points"),
        mkMetric("usage", "Budget use", "125.00", "%"),
        mkMetric("critical", "Overdue critical milestones", "1", "milestones"),
        mkMetric("period_spend", "Period recorded spend", "-50.00", "INR"),
      ],
    },
    {
      id: OV_IDS.pAmberLow,
      name: "Amber Ledger Review",
      portfolio_id: OV_IDS.portfolioB,
      reported_health: "Amber",
      computed_health: "Amber",
      discrepancy: false,
      can_edit: false,
      metrics: [
        mkMetric("health", "Evidence health", "55.00", "health points"),
        mkMetric(
          "usage",
          "Budget use",
          null,
          "%",
          "unknown",
          "missing",
          "Zero approved budget",
        ),
        mkMetric("critical", "Overdue critical milestones", "0", "milestones"),
        mkMetric(
          "period_spend",
          "Period recorded spend",
          "200.00",
          "USD",
          "partial",
          "stale",
        ),
      ],
    },
    {
      id: OV_IDS.pUnknownClean,
      name: "Unflagged Unknown Pilot",
      portfolio_id: OV_IDS.portfolioB,
      reported_health: "Unknown",
      computed_health: "Unknown",
      discrepancy: false,
      can_edit: false,
      metrics: [
        mkMetric("health", "Evidence health", null, "health points"),
        mkMetric("usage", "Budget use", null, "%"),
        mkMetric("critical", "Overdue critical milestones", null, "milestones"),
      ],
    },
    {
      id: OV_IDS.pRedMissing,
      name: "Red Missing Overdue",
      portfolio_id: OV_IDS.portfolioA,
      reported_health: "Red",
      computed_health: "Red",
      discrepancy: false,
      can_edit: false,
      metrics: [
        mkMetric("health", "Evidence health", "22.00", "health points"),
        mkMetric("usage", "Budget use", "88.00", "%"),
        mkMetric("critical", "Overdue critical milestones", null, "milestones"),
        mkMetric("period_spend", "Period recorded spend", "300.00", "INR"),
      ],
    },
    {
      id: OV_IDS.pAmberDisc,
      name: "Amber Discrepancy Bridge",
      portfolio_id: OV_IDS.portfolioA,
      reported_health: "Green",
      computed_health: "Amber",
      discrepancy: true,
      can_edit: false,
      metrics: [
        mkMetric("health", "Evidence health", "48.00", "health points"),
        mkMetric("usage", "Budget use", "71.50", "%"),
        mkMetric("critical", "Overdue critical milestones", "1", "milestones"),
        mkMetric("period_spend", "Period recorded spend", "150.00", "INR"),
      ],
    },
    {
      id: OV_IDS.pRedTwo,
      name: "Red Two Overdue Gate",
      portfolio_id: OV_IDS.portfolioB,
      reported_health: "Amber",
      computed_health: "Red",
      discrepancy: true,
      can_edit: false,
      metrics: [
        mkMetric("health", "Evidence health", "18.00", "health points"),
        mkMetric("usage", "Budget use", "108.00", "%"),
        mkMetric("critical", "Overdue critical milestones", "2", "milestones"),
        mkMetric("period_spend", "Period recorded spend", "100.00", "USD"),
      ],
    },
  ];
  const projectRecords: S["RecordView"][] = [
    {
      id: OV_IDS.pRedTwo,
      organization_id: orgId,
      revision: 1,
      created_at: stamp,
      updated_at: stamp,
      data: {
        kind: "projects",
        name: "Red Two Overdue Gate",
        portfolio_id: OV_IDS.portfolioB,
        owner_id: OV_IDS.ownerMira,
        currency: "USD",
        status: "active",
        ledger_complete: true,
        reported_health: "Amber",
        description: "",
        archived: false,
      },
    },
    {
      id: OV_IDS.pFlagGreen,
      organization_id: orgId,
      revision: 1,
      created_at: stamp,
      updated_at: stamp,
      data: {
        kind: "projects",
        name: "Flagged Green Cutover",
        portfolio_id: OV_IDS.portfolioA,
        owner_id: null,
        currency: "INR",
        status: "active",
        ledger_complete: true,
        reported_health: "Green",
        description: "",
        archived: false,
      },
    },
  ];
  const people: S["PersonView"][] = [
    { id: OV_IDS.ownerMira, name: "Mira Shah" },
  ];
  const makeSnapshot = (
    start: string,
    end: string,
    pid: string | null,
    overrideProjects?: S["ProjectMetrics"][],
  ): Snapshot => {
    const list =
      overrideProjects ??
      (pid ? projects.filter((p) => p.portfolio_id === pid) : projects);
    const period = `${start} to ${end} (end excluded)`;
    return {
      metric_version: "command-v1",
      risk_rule: "risk-rule-v1",
      computed_at: stamp,
      start,
      end,
      timezone: "Asia/Kolkata",
      portfolio_id: pid,
      scope: "Disposable overview fixture scope",
      policy_revision: 2,
      amber: "30",
      red: "60",
      stale_days: 7,
      compute_ms: 8,
      limitations: ["Disposable overview fixture only."],
      projects: list,
      totals: [
        {
          ...mkMetric(
            "INR_period_spend",
            "INR Period recorded spend",
            "800.00",
            "INR",
            "available",
            "fresh",
          ),
          period,
        },
        {
          ...mkMetric(
            "USD_period_spend",
            "USD Period recorded spend",
            "300.00",
            "USD",
            "partial",
            "stale",
          ),
          period,
        },
      ],
      records: [],
      velocity: [],
      resources: [],
      teams: [],
    };
  };
  return { portfolios, projects, projectRecords, people, makeSnapshot };
}

test("redesign: dashboard prioritizes review queue, compacts header, switches Health/Spend and bounds owner lookups", async ({
  page,
}) => {
  test.setTimeout(180000);
  await page.clock.setFixedTime(new Date("2026-10-29T19:00:00Z"));
  const { f } = await login(page, "document");
  const fx = buildOverviewFixtures(f.document_org);
  let projectCountMode: "seven" | "fifty" = "seven";
  let holdPeriod90 = false;
  let release90: (() => void) | null = null;
  const projectListCalls: string[] = [];
  const peopleCalls: string[] = [];

  await page.route("**/api/v1/delivery/portfolios?*", async (route) => {
    await route.fulfill({
      json: {
        as_of: "2026-10-29T19:00:00Z",
        items: fx.portfolios,
        limit: 100,
        offset: 0,
        total: fx.portfolios.length,
      },
    });
  });
  await page.route("**/api/v1/delivery/projects?*", async (route) => {
    projectListCalls.push(route.request().url());
    await route.fulfill({
      json: {
        as_of: "2026-10-29T19:00:00Z",
        items: fx.projectRecords,
        limit: 100,
        offset: 0,
        total: fx.projectRecords.length,
      },
    });
  });
  await page.route("**/api/v1/delivery/people?*", async (route) => {
    peopleCalls.push(route.request().url());
    await route.fulfill({ json: fx.people });
  });
  await page.route("**/api/v1/command/snapshot?*", async (route) => {
    const q = new URL(route.request().url()).searchParams;
    const start = q.get("start") ?? "2026-10-01";
    const end = q.get("end") ?? "2026-10-31";
    const pid = q.get("portfolio_id");
    const days = (Date.parse(end) - Date.parse(start)) / 86400000;
    if (holdPeriod90 && days === 90) {
      holdPeriod90 = false;
      await new Promise<void>((res) => {
        release90 = res;
      });
    }
    const list =
      projectCountMode === "fifty"
        ? Array.from({ length: 50 }, (_, i) => ({
            ...fx.projects[i % fx.projects.length],
            id: `cccc0000-0000-4000-8000-${String(i + 1).padStart(12, "0")}`,
            name: `Scale Project ${i + 1}`,
          }))
        : undefined;
    await route
      .fulfill({ json: fx.makeSnapshot(start, end, pid, list) })
      .catch(() => {});
  });

  await page.goto("/");
  // Compact header replaces duplicate project count with snapshot date/timezone/scope
  await expect(page.locator(".home-heading-summary")).not.toContainText(
    "Projects in your current scope",
  );
  await expect(page.locator(".home-heading-summary")).toContainText(
    "Asia/Kolkata",
  );
  // Shuffled snapshot -> deterministic priority order in charcoal card (Red 2 -> Red missing -> Amber 1 discrepancy)
  const queueItems = page.locator(".home-priority ul li strong");
  await expect(queueItems).toHaveText([
    "Red Two Overdue Gate",
    "Red Missing Overdue",
    "Amber Discrepancy Bridge",
  ]);
  await expect(page.locator(".home-priority ul li").nth(1)).not.toContainText(
    "0 overdue",
  );
  await expect(page.locator(".home-priority ul li").nth(1)).toContainText(
    "Overdue count unavailable",
  );
  // Exact membership count matches KPI (5 flagged: 2 Red, 2 Amber, 1 flagged Green)
  await expect(
    page.getByRole("button", { name: /^Need attention/ }).locator("strong"),
  ).toHaveText("5");
  await expect(page.locator(".home-priority-count")).toHaveText("5");

  // "Show all 5 to review" applies Attention filter & moves focus to #focus-title
  await page
    .getByRole("button", { name: "Show all 5 to review", exact: true })
    .click();
  await expect(page.locator("#focus-title")).toBeFocused();
  await expect(page.locator("#projects-in-focus [role=status]")).toHaveText(
    "5 of 7 visible projects · Risk or health discrepancy",
  );
  await expect(page.locator("#projects-in-focus tbody tr")).toHaveCount(5);

  // Over-budget >100%, owner name, and unavailable owner/budget
  await expect(page.locator("#projects-in-focus")).toContainText("Mira Shah");
  await expect(page.locator("#projects-in-focus")).toContainText("125%");
  await expect(page.locator("#projects-in-focus")).toContainText("108%");
  await expect(page.locator("#projects-in-focus")).toContainText("Unavailable");

  // Toggle Health <-> Spend (refund -50 INR, partial USD -> table text, no fake ring shares)
  const projectCallsBeforeToggle = projectListCalls.length;
  const peopleCallsBeforeToggle = peopleCalls.length;
  await page.getByRole("button", { name: "Spend", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Spend", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  const spendRegion = page.locator(".health-panel");
  await expect(spendRegion).toContainText("INR");
  await expect(spendRegion).toContainText("includes adjustment");
  await expect(spendRegion.locator(".home-spend-ring")).toHaveCount(0);
  await expect(spendRegion).toContainText("USD");
  await expect(spendRegion).toContainText("Partial");
  await expect(spendRegion).toContainText("Signed text shown");
  expect(projectListCalls.length).toBe(projectCallsBeforeToggle);
  expect(peopleCalls.length).toBe(peopleCallsBeforeToggle);
  // Drilling into Core Payments shows the -50 INR refund row directly with no ring
  await page
    .getByRole("combobox", { name: "Portfolio scope", exact: true })
    .selectOption(OV_IDS.portfolioA);
  await expect(spendRegion).toContainText("-50 INR");
  await expect(spendRegion.locator(".home-spend-ring")).toHaveCount(0);
  await page
    .getByRole("combobox", { name: "Portfolio scope", exact: true })
    .selectOption("");
  await page.getByRole("button", { name: "Health", exact: true }).click();

  // Bounded O(1) owner lookups even with 50 projects
  projectListCalls.length = 0;
  peopleCalls.length = 0;
  projectCountMode = "fifty";
  await page.getByRole("button", { name: "Refresh", exact: true }).click();
  await expect(
    page.getByRole("button", { name: /^Visible projects/ }).locator("strong"),
  ).toHaveText("50");
  expect(projectListCalls.length).toBeLessThanOrEqual(1);
  expect(peopleCalls.length).toBeLessThanOrEqual(1);
  projectCountMode = "seven";

  // Reversed period responses: change 30 -> 90 (held) -> 365 (fast); 90 must NOT overwrite 365
  holdPeriod90 = true;
  release90 = null;
  await page
    .getByRole("combobox", { name: "Activity period", exact: true })
    .selectOption("90");
  await expect.poll(() => release90 !== null).toBe(true);
  await page
    .getByRole("combobox", { name: "Activity period", exact: true })
    .selectOption("365");
  await expect(page.locator(".snapshot-meta")).toContainText("2025-10-31");
  if (release90) (release90 as () => void)();
  await page.waitForTimeout(200);
  await expect(page.locator(".snapshot-meta")).toContainText("2025-10-31");
  await expect(
    page.getByRole("link", { name: "Open command center", exact: true }),
  ).toHaveAttribute("href", "/command-center?start=2025-10-31&end=2026-10-31");
});

test("redesign: dashboard overview matrix, above-the-fold at 1440x900, Axe and native 200 percent zoom", async ({
  browser,
}, info) => {
  test.setTimeout(240000);
  mkdirSync(overviewEvidenceDir, { recursive: true });
  const origin = process.env.PPM_WEB_URL;
  if (!origin) throw new Error("Missing disposable browser origin");
  test.skip(!process.env.PPM_IDENTITY_FIXTURE, "Use isolated browser runner");
  const f = JSON.parse(readFileSync(process.env.PPM_IDENTITY_FIXTURE!, "utf8"));
  const fx = buildOverviewFixtures(f.assessment_org);

  const context = await browser.newContext({
    baseURL: origin,
    viewport: { width: 1440, height: 900 },
    reducedMotion: "reduce",
  });
  try {
    await completeGuides(context);
    const page = await context.newPage();
    await page.addInitScript(() => {
      const original = Storage.prototype.getItem;
      Storage.prototype.getItem = function (key: string) {
        return key.startsWith("ppm-tutorial-v1:")
          ? JSON.stringify({ version: 1, status: "completed", step: 7 })
          : original.call(this, key);
      };
    });
    await page.clock.setFixedTime(new Date("2026-10-29T19:00:00Z"));
    await page.goto("/login");
    await page
      .getByLabel("Email address", { exact: true })
      .fill(f.assessment_email);
    await page.getByLabel("Password", { exact: true }).fill(f.password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await page
      .getByRole("combobox", { name: "Organization", exact: true })
      .selectOption(f.assessment_org);
    await expect(
      page.getByRole("heading", { name: "Organization members" }),
    ).toBeVisible();
    await page.route("**/api/v1/delivery/portfolios?*", async (route) => {
      await route.fulfill({
        json: {
          as_of: "2026-10-29T19:00:00Z",
          items: fx.portfolios,
          limit: 100,
          offset: 0,
          total: fx.portfolios.length,
        },
      });
    });
    await page.route("**/api/v1/delivery/projects?*", async (route) => {
      await route.fulfill({
        json: {
          as_of: "2026-10-29T19:00:00Z",
          items: fx.projectRecords,
          limit: 100,
          offset: 0,
          total: fx.projectRecords.length,
        },
      });
    });
    await page.route("**/api/v1/delivery/people?*", async (route) => {
      await route.fulfill({ json: fx.people });
    });
    await page.route("**/api/v1/command/snapshot?*", async (route) => {
      const q = new URL(route.request().url()).searchParams;
      await route.fulfill({
        json: fx.makeSnapshot(
          q.get("start") ?? "2026-10-01",
          q.get("end") ?? "2026-10-31",
          q.get("portfolio_id"),
        ),
      });
    });
    await page.goto("/");
    await expect(page.locator(".home-priority ul li").first()).toBeVisible();
    // Above-the-fold at 1440x900: first review row and scope selector fit within viewport height
    const firstRowBox = await page
      .locator(".home-priority ul li")
      .first()
      .boundingBox();
    expect(firstRowBox).not.toBeNull();
    expect(firstRowBox!.y + firstRowBox!.height).toBeLessThanOrEqual(900);

    for (const color of ["light", "dark"] as const) {
      await theme(page, color);
      await page.setViewportSize({ width: 1440, height: 940 });
      const axe = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
        .analyze();
      expect(
        axe.violations.map((v) => ({
          id: v.id,
          nodes: v.nodes.map((n) => n.target),
        })),
        `Axe home ${color} 1440x940`,
      ).toEqual([]);
      await page.screenshot({
        path: `${overviewEvidenceDir}/overview-health-${color}-1440x940.png`,
        animations: "disabled",
      });
      await page.screenshot({
        path: `${overviewEvidenceDir}/overview-health-${color}-1440x940-full.png`,
        fullPage: true,
        animations: "disabled",
      });
      await page.getByRole("button", { name: "Spend", exact: true }).click();
      await page.screenshot({
        path: `${overviewEvidenceDir}/overview-spend-${color}-1440x940.png`,
        animations: "disabled",
      });
      await page.getByRole("button", { name: "Health", exact: true }).click();
      for (const vp of [
        { width: 320, height: 800, name: "320x800" },
        { width: 360, height: 800, name: "360x800" },
        { width: 720, height: 470, name: "720x470" },
        { width: 768, height: 1000, name: "768x1000" },
        { width: 1040, height: 900, name: "1040x900" },
      ]) {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth),
          `Overflow ${color} ${vp.name}`,
        ).toBeLessThanOrEqual(vp.width);
        await page.screenshot({
          path: `${overviewEvidenceDir}/overview-health-${color}-${vp.name}.png`,
          animations: "disabled",
        });
      }
    }
    // Keyboard reset & focus check at 360x800
    await page.setViewportSize({ width: 360, height: 800 });
    await page.getByRole("button", { name: /^Need attention/ }).click();
    const showAll = page.getByRole("button", {
      name: "Show all health categories",
      exact: true,
    });
    await showAll.focus();
    await page.keyboard.press("Enter");
    await expect(page.locator("#projects-in-focus [role=status]")).toHaveText(
      "7 of 7 visible projects · All health categories",
    );
  } finally {
    await context.close();
  }

  // Native 200% zoom DOM check with disposable Chromium extension
  const extensionPath = info.outputPath("overview-zoom-control");
  mkdirSync(extensionPath, { recursive: true });
  writeFileSync(
    join(extensionPath, "manifest.json"),
    JSON.stringify({
      name: "Disposable overview zoom check",
      manifest_version: 3,
      version: "1.0.0",
      permissions: ["tabs"],
      background: { service_worker: "worker.js" },
    }),
  );
  writeFileSync(
    join(extensionPath, "worker.js"),
    "chrome.runtime.onInstalled.addListener(() => {});\n",
  );
  const zctx = await browser.browserType().launchPersistentContext("", {
    channel: "chromium",
    baseURL: origin,
    viewport: { width: 1440, height: 940 },
    reducedMotion: "reduce",
    ignoreDefaultArgs: ["--disable-extensions"],
    args: [
      "--disable-extensions-except=" + extensionPath,
      "--load-extension=" + extensionPath,
    ],
  });
  try {
    await completeGuides(zctx);
    const zpage = zctx.pages()[0];
    await zpage.addInitScript(() => {
      const original = Storage.prototype.getItem;
      Storage.prototype.getItem = function (key: string) {
        return key.startsWith("ppm-tutorial-v1:")
          ? JSON.stringify({ version: 1, status: "completed", step: 7 })
          : original.call(this, key);
      };
    });
    await zpage.goto("/login");
    await zpage
      .getByLabel("Email address", { exact: true })
      .fill(f.assessment_email);
    await zpage.getByLabel("Password", { exact: true }).fill(f.password);
    await zpage.getByRole("button", { name: "Sign in", exact: true }).click();
    await zpage
      .getByRole("combobox", { name: "Organization", exact: true })
      .selectOption(f.assessment_org);
    await expect(
      zpage.getByRole("heading", { name: "Organization members" }),
    ).toBeVisible();
    await zpage.route("**/api/v1/command/snapshot?*", async (route) => {
      const q = new URL(route.request().url()).searchParams;
      await route.fulfill({
        json: fx.makeSnapshot(
          q.get("start") ?? "2026-10-01",
          q.get("end") ?? "2026-10-31",
          q.get("portfolio_id"),
        ),
      });
    });
    const extension =
      zctx.serviceWorkers()[0] ?? (await zctx.waitForEvent("serviceworker"));
    const zoom = await extension.evaluate(async (testOrigin) => {
      const { tabs } = (
        globalThis as typeof globalThis & {
          chrome: {
            tabs: {
              query(query: { url: string }): Promise<{ id?: number }[]>;
              setZoom(id: number, factor: number): Promise<void>;
              getZoom(id: number): Promise<number>;
            };
          };
        }
      ).chrome;
      const [tab] = await tabs.query({ url: testOrigin + "/*" });
      if (tab?.id === undefined) throw new Error("Disposable PPM tab missing");
      await tabs.setZoom(tab.id, 2);
      return tabs.getZoom(tab.id);
    }, origin);
    expect(zoom).toBe(2);
    await zpage.goto("/");
    await expect.poll(() => zpage.evaluate(() => window.innerWidth)).toBe(720);
    await expect(zpage.locator(".home-priority ul li").first()).toBeVisible();
    for (const color of ["light", "dark"] as const) {
      await theme(zpage, color);
      const dims = await zpage.evaluate(() => ({
        w: window.innerWidth,
        scroll: document.documentElement.scrollWidth,
        client: document.documentElement.clientWidth,
      }));
      expect(dims.w).toBe(720);
      expect(dims.scroll).toBeLessThanOrEqual(dims.client + 1);
    }
  } finally {
    await zctx.close();
  }
});

test("P18 projects grid and table expose truthful joins, missing analytics, Axe, light/dark matrix and native 200 percent zoom", async ({
  page,
  browser,
}, info) => {
  test.setTimeout(180000);
  // The one-request case uses a date shared by UTC and the fixture's Asia/Kolkata calendar.
  await page.clock.setFixedTime(new Date("2026-10-20T09:30:00Z"));
  const f = JSON.parse(
    readFileSync(process.env.PPM_IDENTITY_FIXTURE!, "utf8"),
  ) as {
    password: string;
    capacity_org: string;
    capacity_email: string;
    viewer_org: string;
  };
  await completeGuides(page.context());
  await page.goto("/login");
  await page
    .getByLabel("Email address", { exact: true })
    .fill(f.capacity_email);
  await page.getByLabel("Password", { exact: true }).fill(f.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page
    .getByRole("combobox", { name: "Organization", exact: true })
    .selectOption(f.capacity_org);
  await expect(
    page.getByRole("heading", { name: "Organization members", exact: true }),
  ).toBeVisible();

  const origin = process.env.PPM_WEB_URL!;
  const pfId = "20000000-0000-4000-8000-000000000001";
  const hiddenOwner = "30000000-0000-4000-8000-000000000099";
  const visibleOwner = "30000000-0000-4000-8000-000000000001";
  const ids = {
    discrepancy: "40000000-0000-4000-8000-000000000001",
    unknown: "40000000-0000-4000-8000-000000000002",
    overrun: "40000000-0000-4000-8000-000000000003",
    partial: "40000000-0000-4000-8000-000000000004",
    zeroBudget: "40000000-0000-4000-8000-000000000005",
    zeroSpend: "40000000-0000-4000-8000-000000000006",
    dupA: "40000000-0000-4000-8000-000000000007",
    dupB: "40000000-0000-4000-8000-000000000008",
  };
  const makeRow = (
    id: string,
    name: string,
    currency: string,
    ownerId: string | null,
    reportedHealth: "Unknown" | "Green" | "Amber" | "Red",
    ledgerComplete = true,
  ): S["RecordView"] => ({
    id,
    organization_id: f.capacity_org,
    revision: 1,
    created_at: "2026-10-01T00:00:00Z",
    updated_at: "2026-10-15T00:00:00Z",
    data: {
      kind: "projects",
      name,
      description: "",
      archived: false,
      portfolio_id: pfId,
      program_id: null,
      owner_id: ownerId,
      currency,
      industry: "technology",
      status: "active",
      reported_health: reportedHealth,
      ledger_complete: ledgerComplete,
      start_date: "2026-10-01",
      target_end_date: "2026-12-31",
      forecast_end_date: null,
      actual_start_date: null,
      actual_end_date: null,
    },
  });
  const rows: S["RecordView"][] = [
    makeRow(
      ids.discrepancy,
      "Green Discrepancy Project",
      "INR",
      visibleOwner,
      "Red",
    ),
    makeRow(
      ids.unknown,
      "Unknown Evidence Project",
      "INR",
      hiddenOwner,
      "Unknown",
    ),
    makeRow(ids.overrun, "Over Budget Project", "INR", visibleOwner, "Amber"),
    makeRow(
      ids.partial,
      "Partial Ledger USD",
      "USD",
      visibleOwner,
      "Green",
      false,
    ),
    makeRow(ids.zeroBudget, "Zero Budget Project", "INR", null, "Green"),
    makeRow(ids.zeroSpend, "Zero Spend Project", "INR", visibleOwner, "Green"),
    makeRow(ids.dupA, "Duplicate Project", "INR", visibleOwner, "Green"),
    makeRow(ids.dupB, "Duplicate Project", "USD", hiddenOwner, "Unknown"),
  ];
  const makeMetric = (
    key: string,
    label: string,
    value: string | null,
    unit: string,
    status: S["Metric"]["status"] = value === null ? "unknown" : "available",
  ): S["Metric"] => ({
    key,
    label,
    value,
    unit,
    period: "Current",
    source: "P18 fixture",
    source_updated_at: "2026-10-15T09:00:00Z",
    freshness: value === null ? "missing" : "fresh",
    status,
    coverage_percent: value === null ? "0" : "100",
    explanation: "",
    facts: [],
  });
  const makeProj = (
    id: string,
    name: string,
    currency: string,
    budget: string,
    spend: string,
    usage: string | null,
    computed: "Green" | "Amber" | "Red" | "Unknown",
    reported: "Green" | "Amber" | "Red" | "Unknown",
    discrepancy: boolean,
    partial = false,
  ): S["ProjectMetrics"] => ({
    id,
    name,
    portfolio_id: pfId,
    can_edit: true,
    computed_health: computed,
    reported_health: reported,
    discrepancy,
    metrics: [
      makeMetric("budget", "Approved budget", budget, currency),
      makeMetric(
        "spend",
        "Recorded spend",
        spend,
        currency,
        partial ? "partial" : "available",
      ),
      makeMetric(
        "period_spend",
        "Period recorded spend",
        spend,
        currency,
        partial ? "partial" : "available",
      ),
      makeMetric("usage", "Budget use", usage, "%"),
    ],
  });

  let projectCalls = 0;
  let portfolioCalls = 0;
  let peopleCalls = 0;
  let snapshotCalls = 0;
  let snapshotMode: "ok" | "fail" | "expired" = "ok";
  const nonLocal: string[] = [];
  const consoleErrors: string[] = [];

  await page.context().route(/^https?:\/\//, async (route) => {
    const dest = new URL(route.request().url());
    if (dest.origin !== origin) {
      nonLocal.push(dest.host);
      await route.abort();
    } else {
      await route.continue();
    }
  });
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  await page.route("**/api/v1/delivery/settings*", async (route) => {
    await route.fulfill({
      json: {
        items: [
          {
            id: "10000000-0000-4000-8000-000000000099",
            organization_id: f.capacity_org,
            revision: 1,
            created_at: "2026-10-01T00:00:00Z",
            updated_at: "2026-10-01T00:00:00Z",
            data: {
              kind: "settings",
              name: "P18 workspace settings",
              description: "",
              archived: false,
              timezone: "Asia/Kolkata",
              currency: "INR",
            },
          },
        ],
        total: 1,
        offset: 0,
        limit: 20,
        as_of: "2026-10-20T09:30:00Z",
      },
    });
  });
  await page.route("**/api/v1/delivery/projects?*", async (route) => {
    projectCalls++;
    await route.fulfill({
      json: {
        items: rows,
        total: rows.length,
        offset: 0,
        limit: 20,
        as_of: "2026-10-20T09:30:00Z",
      },
    });
  });
  await page.route("**/api/v1/delivery/portfolios?*", async (route) => {
    portfolioCalls++;
    await route.fulfill({
      json: {
        items: [
          {
            id: pfId,
            organization_id: f.capacity_org,
            revision: 1,
            created_at: "2026-10-01T00:00:00Z",
            updated_at: "2026-10-15T00:00:00Z",
            data: {
              kind: "portfolios",
              name: "Platform Delivery",
              description: "",
              archived: false,
              owner_id: null,
            },
          },
        ],
        total: 1,
        offset: 0,
        limit: 100,
        as_of: "2026-10-20T09:30:00Z",
      },
    });
  });
  await page.route("**/api/v1/delivery/people?*", async (route) => {
    peopleCalls++;
    await route.fulfill({
      json: [{ id: visibleOwner, name: "Mira Shah" }],
    });
  });
  await page.route("**/api/v1/command/snapshot?*", async (route) => {
    snapshotCalls++;
    if (snapshotMode === "fail") {
      await route.fulfill({
        status: 503,
        json: { detail: "Snapshot temporarily unavailable" },
      });
      return;
    }
    if (snapshotMode === "expired") {
      await route.fulfill({ status: 401, json: { detail: "Session expired" } });
      return;
    }
    const q = new URL(route.request().url()).searchParams;
    await route.fulfill({
      json: {
        start: q.get("start") ?? "2026-09-20",
        end: q.get("end") ?? "2026-10-21",
        portfolio_id: q.get("portfolio_id"),
        computed_at: "2026-10-20T09:30:00Z",
        compute_ms: 9,
        timezone: "Asia/Kolkata",
        policy_revision: 1,
        amber: "30",
        red: "60",
        stale_days: 7,
        metric_version: "command-v1",
        risk_rule: "risk-rule-v1",
        scope: "Current authorized projects only",
        limitations: [],
        projects: [
          makeProj(
            ids.discrepancy,
            "Green Discrepancy Project",
            "INR",
            "100.00",
            "40.00",
            "40.00",
            "Green",
            "Red",
            true,
          ),
          makeProj(
            ids.unknown,
            "Unknown Evidence Project",
            "INR",
            "100.00",
            "10.00",
            "10.00",
            "Unknown",
            "Unknown",
            false,
          ),
          makeProj(
            ids.overrun,
            "Over Budget Project",
            "INR",
            "100.00",
            "125.50",
            "125.50",
            "Amber",
            "Amber",
            false,
          ),
          makeProj(
            ids.partial,
            "Partial Ledger USD",
            "USD",
            "200.00",
            "50.25",
            null,
            "Green",
            "Green",
            false,
            true,
          ),
          makeProj(
            ids.zeroBudget,
            "Zero Budget Project",
            "INR",
            "0.00",
            "0.00",
            null,
            "Green",
            "Green",
            false,
          ),
          makeProj(
            ids.zeroSpend,
            "Zero Spend Project",
            "INR",
            "300.00",
            "0.00",
            "0.00",
            "Green",
            "Green",
            false,
          ),
          makeProj(
            ids.dupA,
            "Duplicate Project",
            "INR",
            "50.00",
            "10.00",
            "20.00",
            "Green",
            "Green",
            false,
          ),
          makeProj(
            ids.dupB,
            "Duplicate Project",
            "USD",
            "80.00",
            "20.00",
            "25.00",
            "Unknown",
            "Unknown",
            false,
          ),
        ],
        records: [],
        resources: [],
        teams: [],
        totals: [],
        velocity: [],
      },
    });
  });

  await page.goto("/projects");
  await expect(page.locator(".data-table tbody tr")).toHaveCount(8);
  // Bounded joins: strictly <=1 call each, zero per-card fan-out!
  expect(projectCalls).toBe(1);
  expect(portfolioCalls).toBe(1);
  expect(peopleCalls).toBe(1);
  expect(snapshotCalls).toBe(1);

  // Switch to Grid and verify truthful labels across all edge cases.
  await page.getByRole("button", { name: "Grid", exact: true }).click();
  await expect(page.locator(".project-card")).toHaveCount(8);
  await expect(
    page.locator(`.project-card[data-project-id="${ids.discrepancy}"]`),
  ).toContainText(/Green.*Reported Red/is);
  await expect(
    page.locator(`.project-card[data-project-id="${ids.unknown}"]`),
  ).toContainText(/Owner.*Unavailable/is);
  await expect(
    page.locator(`.project-card[data-project-id="${ids.overrun}"]`),
  ).toContainText("125.50%");
  await expect(
    page.locator(`.project-card[data-project-id="${ids.overrun}"]`),
  ).toContainText(/overrun/i);
  await expect(
    page.locator(`.project-card[data-project-id="${ids.partial}"]`),
  ).toContainText(/Partial ledger/i);
  await expect(
    page.locator(`.project-card[data-project-id="${ids.zeroBudget}"]`),
  ).toContainText(/zero budget/i);
  await expect(
    page.locator(`.project-card[data-project-id="${ids.zeroSpend}"]`),
  ).toContainText("0.00%");
  await expect(
    page.locator(`.project-card[data-project-id="${ids.dupA}"]`),
  ).toContainText("INR");
  await expect(
    page.locator(`.project-card[data-project-id="${ids.dupB}"]`),
  ).toContainText("USD");

  // Needs review matches Green discrepancy + Amber overrun (= 2).
  await page
    .getByRole("combobox", { name: /Filter health/i })
    .selectOption("Needs review");
  await expect(page.locator(".project-card")).toHaveCount(2);
  await page
    .getByRole("combobox", { name: /Filter health/i })
    .selectOption("All");
  await expect(page.locator(".project-card")).toHaveCount(8);

  // Responsive light/dark captures (Grid + Table), Axe at 360 & 1440, zero document overflow.
  await page.emulateMedia({ reducedMotion: "reduce" });
  const vps = [
    { width: 320, height: 800, snap: true },
    { width: 360, height: 800, snap: true, axe: true },
    { width: 720, height: 470, snap: true },
    { width: 768, height: 940, snap: true },
    { width: 1040, height: 940, snap: true },
    { width: 1440, height: 940, snap: true, axe: true, full: true },
  ];
  for (const vp of vps) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    for (const color of ["light", "dark"] as const) {
      await theme(page, color);
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
        .toBeLessThanOrEqual(vp.width);
      if (vp.snap) {
        await page.screenshot({
          path: info.outputPath(
            `p18-projects-grid-${vp.width}x${vp.height}-${color}.png`,
          ),
          animations: "disabled",
        });
      }
      if (vp.full) {
        await page.screenshot({
          path: info.outputPath(
            `p18-projects-grid-${vp.width}x${vp.height}-${color}-full.png`,
          ),
          fullPage: true,
          animations: "disabled",
        });
        await page.getByRole("button", { name: "Table", exact: true }).click();
        await page.screenshot({
          path: info.outputPath(
            `p18-projects-table-${vp.width}x${vp.height}-${color}-full.png`,
          ),
          fullPage: true,
          animations: "disabled",
        });
        await page.getByRole("button", { name: "Grid", exact: true }).click();
      }
      if (vp.axe) {
        const result = await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
          .analyze();
        expect(
          result.violations.map(({ id, impact, nodes }) => ({
            id,
            impact,
            targets: nodes.map((n) => n.target),
          })),
          `Axe grid ${vp.width} ${color}`,
        ).toEqual([]);
      }
    }
  }

  expect(nonLocal).toEqual([]);
  expect(consoleErrors).toEqual([]);

  // Snapshot 503 leaves directory usable + Retry health recovers; 401 clears prior joins.
  snapshotMode = "fail";
  await page.goto("/projects");
  await expect(
    page
      .getByRole("alert")
      .filter({ hasText: /unavailable/i })
      .first(),
  ).toBeVisible();
  await expect(page.locator(".data-table tbody tr")).toHaveCount(8);
  snapshotMode = "ok";
  await page.getByRole("button", { name: "Retry health", exact: true }).click();
  await page.getByRole("button", { name: "Grid", exact: true }).click();
  await expect(
    page.locator(`.project-card[data-project-id="${ids.overrun}"]`),
  ).toContainText("125.50%");

  snapshotMode = "expired";
  await page.goto("/projects");
  await expect(
    page
      .getByRole("alert")
      .filter({ hasText: /sign in|expired/i })
      .first(),
  ).toBeVisible();
  await page.getByRole("button", { name: "Grid", exact: true }).click();
  await expect(
    page.locator(`.project-card[data-project-id="${ids.overrun}"]`),
  ).not.toContainText("125.50%");

  // Native 200% zoom via disposable MV3 extension (no setZoom PNG capture because headless renders blank).
  const extensionPath = info.outputPath("projects-zoom-control");
  mkdirSync(extensionPath, { recursive: true });
  writeFileSync(
    join(extensionPath, "manifest.json"),
    JSON.stringify({
      name: "Disposable projects zoom check",
      manifest_version: 3,
      version: "1.0.0",
      permissions: ["tabs"],
      background: { service_worker: "worker.js" },
    }),
  );
  writeFileSync(
    join(extensionPath, "worker.js"),
    "chrome.runtime.onInstalled.addListener(() => {});\n",
  );
  const zctx = await browser.browserType().launchPersistentContext("", {
    channel: "chromium",
    baseURL: origin,
    viewport: { width: 1440, height: 940 },
    reducedMotion: "reduce",
    ignoreDefaultArgs: ["--disable-extensions"],
    args: [
      "--disable-extensions-except=" + extensionPath,
      "--load-extension=" + extensionPath,
    ],
  });
  try {
    await completeGuides(zctx);
    const zpage = zctx.pages()[0];
    await zpage.goto("/login");
    await zpage
      .getByLabel("Email address", { exact: true })
      .fill(f.capacity_email);
    await zpage.getByLabel("Password", { exact: true }).fill(f.password);
    await zpage.getByRole("button", { name: "Sign in", exact: true }).click();
    let releaseAudit: () => void = () => {};
    const pendingAudit = new Promise<void>((resolve) => {
      releaseAudit = resolve;
    });
    await zpage.route("**/api/v1/organization/audit", async (route) => {
      await pendingAudit;
      await route.continue();
    });
    try {
      const organization = zpage.getByRole("combobox", {
        name: "Organization",
        exact: true,
      });
      await organization.selectOption(f.capacity_org);
      await expect(organization).toHaveValue(f.capacity_org);
      await expect(
        zpage.getByRole("heading", {
          name: "Organization members",
          exact: true,
        }),
      ).toBeVisible();
    } finally {
      releaseAudit();
    }
    await zpage.route("**/api/v1/delivery/projects?*", async (route) => {
      await route.fulfill({
        json: {
          items: rows,
          total: rows.length,
          offset: 0,
          limit: 20,
          as_of: "2026-10-20T09:30:00Z",
        },
      });
    });
    const ext =
      zctx.serviceWorkers()[0] ?? (await zctx.waitForEvent("serviceworker"));
    const zoom = await ext.evaluate(async (testOrigin) => {
      const { tabs } = (
        globalThis as typeof globalThis & {
          chrome: {
            tabs: {
              query(q: { url: string }): Promise<{ id?: number }[]>;
              setZoom(id: number, factor: number): Promise<void>;
              getZoom(id: number): Promise<number>;
            };
          };
        }
      ).chrome;
      const [tab] = await tabs.query({ url: testOrigin + "/*" });
      if (tab?.id === undefined) throw new Error("Disposable tab missing");
      await tabs.setZoom(tab.id, 2);
      return tabs.getZoom(tab.id);
    }, origin);
    expect(zoom).toBe(2);
    await zpage.goto("/projects");
    await expect.poll(() => zpage.evaluate(() => window.innerWidth)).toBe(720);
    await zpage.getByRole("button", { name: "Grid", exact: true }).click();
    await expect(zpage.locator(".project-card").first()).toBeVisible();
    for (const color of ["light", "dark"] as const) {
      await theme(zpage, color);
      const dims = await zpage.evaluate(() => ({
        w: window.innerWidth,
        scroll: document.documentElement.scrollWidth,
        client: document.documentElement.clientWidth,
      }));
      expect(dims.w).toBe(720);
      expect(dims.scroll).toBeLessThanOrEqual(dims.client + 1);
    }
  } finally {
    await zctx.close();
  }
});

test("P14 forecast labels distinguish available 0/44/100, insufficient, unavailable, invalid, transport error, project switch, Axe and native 200 percent zoom", async ({
  page,
  browser,
}) => {
  test.setTimeout(240000);
  test.skip(!process.env.PPM_IDENTITY_FIXTURE, "Use isolated browser runner");
  const outDir = join("artifacts", "local", "p14-forecasts");
  mkdirSync(outDir, { recursive: true });
  const isDefectBaseline = process.env.P14_DEFECT_BASELINE === "1";
  const reqLog: string[] = [];
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));

  const { f } = await login(page, "command");
  const projA = "14141414-1414-4141-8141-000000000001";
  const projB = "14141414-1414-4141-8141-000000000002";
  const portfolioId = "14141414-1414-4141-8141-000000000010";
  const msId = "14141414-1414-4141-8141-000000000020";

  function makeProject(id: string, name: string): S["ProjectMetrics"] {
    return {
      id,
      name,
      portfolio_id: portfolioId,
      reported_health: "Amber",
      computed_health: "Amber",
      discrepancy: false,
      can_edit: true,
      metrics: [
        {
          key: "health",
          label: "Health score",
          value: "62",
          unit: "points",
          period: "Current",
          source: "Delivery records",
          source_updated_at: "2026-12-20T09:00:00Z",
          freshness: "fresh",
          status: "available",
          coverage_percent: "100",
          explanation: "Weighted risk 38 points.",
          facts: [],
        },
        {
          key: "schedule_risk",
          label: "Schedule risk",
          value: "45",
          unit: "points",
          period: "Current",
          source: "Milestones",
          source_updated_at: "2026-12-20T09:00:00Z",
          freshness: "fresh",
          status: "available",
          coverage_percent: "100",
          explanation: "One milestone close to due date.",
          facts: [],
        },
        {
          key: "financial_risk",
          label: "Financial risk",
          value: "30",
          unit: "points",
          period: "Current",
          source: "Budget",
          source_updated_at: "2026-12-20T09:00:00Z",
          freshness: "fresh",
          status: "available",
          coverage_percent: "100",
          explanation: "Spend within approved line.",
          facts: [],
        },
        {
          key: "capacity_risk",
          label: "Capacity risk",
          value: "38",
          unit: "points",
          period: "Current",
          source: "Resources",
          source_updated_at: "2026-12-20T09:00:00Z",
          freshness: "fresh",
          status: "available",
          coverage_percent: "100",
          explanation: "Next 28 days allocated.",
          facts: [],
        },
        {
          key: "risk",
          label: "Weighted risk",
          value: "38",
          unit: "points",
          period: "Current",
          source: "Composite",
          source_updated_at: "2026-12-20T09:00:00Z",
          freshness: "fresh",
          status: "available",
          coverage_percent: "100",
          explanation: "Composite risk score.",
          facts: [],
        },
        {
          key: "critical",
          label: "Overdue critical",
          value: "0",
          unit: "milestones",
          period: "Current",
          source: "Milestones",
          source_updated_at: "2026-12-20T09:00:00Z",
          freshness: "fresh",
          status: "available",
          coverage_percent: "100",
          explanation: "None overdue.",
          facts: [],
        },
      ],
    };
  }

  const metricA = makeProject(projA, "Harbor Forecast Alpha");
  const metricB = makeProject(projB, "Orion Forecast Beta");

  function availForecast(prob: number): S["ForecastAvailable"] {
    return {
      status: "available",
      generated_at: "2026-12-20T22:30:00Z",
      milestone_id: msId,
      milestone_name: "Regional launch cutover",
      due_date: "2026-12-30",
      probability: prob,
      features: {
        days_remaining: 9,
        overdue_work: 2,
        blocked_work: 1,
        completion_fraction: 0.65,
        critical: 1,
      },
      model_version: "milestone-miss-demo-v1",
      model_brier: 0.162,
      baseline_brier: 0.241,
      train_size: 480,
      test_size: 120,
    };
  }

  type Mode =
    | "p0"
    | "p437"
    | "p1"
    | "insufficient"
    | "unavailable"
    | "invalid"
    | "error"
    | "delayed";
  let modeA: Mode = "p437";
  let releaseDelayed: (() => void) | null = null;

  function makeBriefing(
    p: S["ProjectMetrics"],
    mode: Mode,
  ): S["ProjectBriefing"] {
    let forecast: S["ProjectBriefing"]["forecast"];
    if (mode === "p0") forecast = availForecast(0);
    else if (mode === "p437" || mode === "delayed")
      forecast = availForecast(0.437);
    else if (mode === "p1") forecast = availForecast(1);
    else if (mode === "insufficient") {
      forecast = {
        status: "insufficient",
        reason: "Add an unfinished milestone due within 30 days.",
      };
    } else if (mode === "unavailable") {
      forecast = {
        status: "unavailable",
        reason: "The saved milestone model is unavailable.",
      };
    } else {
      forecast = availForecast(1.5);
    }
    return {
      computed_at: "2026-12-20T22:30:00Z",
      amber: "30",
      red: "60",
      project: p,
      forecast,
    };
  }

  const snapshot: Snapshot = {
    metric_version: "command-v1",
    risk_rule: "risk-rule-v1",
    computed_at: "2026-12-20T22:30:00Z",
    start: "2026-12-01",
    end: "2026-12-31",
    timezone: "Asia/Kolkata",
    portfolio_id: portfolioId,
    scope: "Disposable forecast scope",
    policy_revision: 1,
    amber: "30",
    red: "60",
    stale_days: 7,
    projects: [metricA, metricB],
    totals: [metricA.metrics[0]],
    records: [],
    velocity: [],
    resources: [],
    teams: [],
    limitations: [],
    compute_ms: 4.2,
  };

  function makeSummary(id: string, name: string): S["SummaryView"] {
    return {
      project: {
        id,
        organization_id: f.command_org,
        revision: 1,
        created_at: "2026-10-01T09:00:00Z",
        updated_at: "2026-12-20T09:00:00Z",
        data: {
          kind: "projects",
          name,
          archived: false,
          portfolio_id: portfolioId,
          currency: "INR",
          status: "active",
          ledger_complete: true,
          start_date: "2026-10-01",
          target_end_date: "2027-03-31",
          reported_health: "Amber",
          description: "Disposable forecast test project.",
        },
      },
      can_edit: true,
      can_manage: true,
      money: [],
      alignment_percent: null,
      alignment_complete: false,
      computed_health: null,
      baselines: [],
      work_counts: { backlog: 1, ready: 1, in_progress: 2, done: 4 },
      as_of: "2026-12-20T09:00:00Z",
      metric_version: "delivery-v1",
    };
  }

  await page.route("**/api/v1/command/snapshot**", async (route) => {
    reqLog.push("GET /api/v1/command/snapshot");
    await route.fulfill({ json: snapshot });
  });
  await page.route("**/api/v1/delivery/portfolios**", async (route) => {
    await route.fulfill({
      json: {
        items: [
          {
            id: portfolioId,
            organization_id: f.command_org,
            revision: 1,
            created_at: "2026-10-01T09:00:00Z",
            updated_at: "2026-12-20T09:00:00Z",
            data: {
              kind: "portfolios",
              name: "Core Delivery",
              description: "",
              archived: false,
            },
          },
        ],
        total: 1,
        offset: 0,
        limit: 100,
        as_of: "2026-12-20T09:00:00Z",
      },
    });
  });
  await page.route("**/api/v1/delivery/projects?*", async (route) => {
    await route.fulfill({
      json: {
        items: [
          makeSummary(projA, metricA.name).project,
          makeSummary(projB, metricB.name).project,
        ],
        total: 2,
        offset: 0,
        limit: 100,
        as_of: "2026-12-20T09:00:00Z",
      },
    });
  });
  await page.route("**/api/v1/delivery/people?*", async (route) => {
    await route.fulfill({
      json: {
        items: [],
        total: 0,
        offset: 0,
        limit: 100,
        as_of: "2026-12-20T09:00:00Z",
      },
    });
  });
  await page.route("**/api/v1/delivery/projects/*", async (route) => {
    const id = route.request().url().includes(projB) ? projB : projA;
    const name = id === projB ? metricB.name : metricA.name;
    reqLog.push(`GET /api/v1/delivery/projects/${id.slice(0, 8)}`);
    await route.fulfill({ json: makeSummary(id, name).project });
  });
  await page.route("**/api/v1/delivery/project-summary/*", async (route) => {
    const id = route.request().url().includes(projB) ? projB : projA;
    const name = id === projB ? metricB.name : metricA.name;
    reqLog.push(`GET /api/v1/delivery/project-summary/${id.slice(0, 8)}`);
    await route.fulfill({ json: makeSummary(id, name) });
  });
  await page.route("**/api/v1/command/projects/*/briefing", async (route) => {
    const isB = route.request().url().includes(projB);
    const activeMode: Mode = isB ? "delayed" : modeA;
    reqLog.push(
      `GET /api/v1/command/projects/${isB ? "projB" : "projA"}/briefing (${activeMode})`,
    );
    if (!isB && modeA === "error") {
      await route.fulfill({
        status: 503,
        json: { error: { message: "Forecast service temporarily down." } },
      });
      return;
    }
    if (isB && activeMode === "delayed") {
      await new Promise<void>((resolve) => {
        releaseDelayed = resolve;
      });
      await route.fulfill({ json: makeBriefing(metricB, "p0") });
      return;
    }
    await route.fulfill({
      json: makeBriefing(isB ? metricB : metricA, activeMode),
    });
  });
  await page.route("**/api/v1/ai/chat/status*", async (route) => {
    reqLog.push("GET /api/v1/ai/chat/status");
    await route.fulfill({
      json: { state: "disabled", model: null } satisfies S["ChatStatus"],
    });
  });
  await page.route("**/api/v1/ml/registry**", async (route) => {
    reqLog.push("UNEXPECTED /api/v1/ml/registry");
    await route.abort();
  });

  // Pre-fix capture on /projects/[id]/forecasts before defect assertions
  await page.setViewportSize({ width: 1440, height: 940 });
  await page.goto(`/projects/${projA}/forecasts`);
  await expect(
    page.getByRole("heading", { name: "ML Forecasts", exact: true }),
  ).toBeVisible();
  await expect(page.getByText("44%", { exact: true }).first()).toBeVisible();

  if (isDefectBaseline) {
    for (const color of ["light", "dark"] as const) {
      await theme(page, color);
      for (const width of [360, 1440] as const) {
        await page.setViewportSize({
          width,
          height: width === 360 ? 800 : 940,
        });
        await page.screenshot({
          path: join(outDir, `before-${color}-${width}.png`),
        });
      }
    }
    // Fail clearly on pre-fix gaps
    const nav = page.getByRole("navigation", {
      name: "Project navigation",
      exact: true,
    });
    await expect(
      nav.getByRole("link", { name: "History & models", exact: true }),
      "Expected History & models link on ML Forecasts page",
    ).toBeVisible();
    await expect(
      page
        .getByText("Accuracy on real projects is unmeasured.", { exact: false })
        .first(),
      "Expected visible Accuracy on real projects is unmeasured statement",
    ).toBeVisible();
  }

  // 1) /projects/[id]/forecasts available 0.437 -> 44% + visible caveat + tz + links + Model evaluation
  const nav = page.getByRole("navigation", {
    name: "Project navigation",
    exact: true,
  });
  await expect(
    nav.getByRole("link", { name: "Project overview", exact: true }),
  ).toHaveAttribute("href", `/projects/${projA}`);
  await expect(
    nav.getByRole("link", { name: "AI Chat", exact: true }),
  ).toHaveAttribute("href", `/ai?project=${projA}`);
  await expect(
    nav.getByRole("link", { name: "History & models", exact: true }),
  ).toHaveAttribute("href", "/ml");
  const section = page.locator("#milestone-forecast");
  await expect(section).toContainText("Synthetic training data");
  await expect(section).toContainText("44%");
  await expect(section).toContainText("Regional launch cutover");
  await expect(section).toContainText("2026-12-30");
  await expect(section).toContainText(
    "Accuracy on real projects is unmeasured.",
  );
  await expect(section).toContainText("milestone-miss-demo-v1");
  await expect(section).toContainText(
    /(UTC|GMT|[+-]\d{2}:?\d{2}|\b[A-Z]{2,5}\b)/,
  );
  await expect(
    section.locator("details summary", { hasText: "Model evaluation" }),
  ).toBeVisible();
  await section
    .locator("details summary", { hasText: "Model evaluation" })
    .click();
  await expect(section).toContainText("0.162");
  await expect(section).toContainText("0.241");
  await expect(section).toContainText("480");
  await expect(section).toContainText("120");
  await expect(
    section.getByRole("link", {
      name: /Regional launch cutover|View source milestone/,
    }),
  ).toHaveAttribute(
    "href",
    `/projects/${projA}?kind=milestones&record=${msId}`,
  );

  // Responsive light/dark captures + overflow + Axe at 320, 360, 720, 768, 1040, 1440
  for (const color of ["light", "dark"] as const) {
    await theme(page, color);
    for (const width of [320, 360, 720, 768, 1040, 1440] as const) {
      await page.setViewportSize({ width, height: width <= 360 ? 800 : 940 });
      const overflow = await page.evaluate(
        () =>
          document.documentElement.scrollWidth -
          document.documentElement.clientWidth,
      );
      expect(overflow, `Overflow ${color} ${width}`).toBeLessThanOrEqual(1);
      await page.screenshot({
        path: join(outDir, `${color}-${width}.png`),
        ...(width === 1440 ? {} : {}),
      });
      if (width === 1440) {
        await page.screenshot({
          path: join(outDir, `${color}-1440-full.png`),
          fullPage: true,
        });
      }
    }
    const axe = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
      .analyze();
    expect(axe.violations, `Axe ${color}`).toEqual([]);
  }
  await theme(page, "light");
  await page.setViewportSize({ width: 1440, height: 940 });

  // 2) Probability 0 and 1, insufficient, unavailable, invalid, transport error + retry clearing stale prediction
  modeA = "p0";
  await page
    .getByRole("button", { name: "Refresh forecast", exact: true })
    .click();
  await expect(section.locator('p[class*="percentValue"]')).toHaveText("0%");
  await expect(section).toContainText(
    "Accuracy on real projects is unmeasured.",
  );

  modeA = "p1";
  await page
    .getByRole("button", { name: "Refresh forecast", exact: true })
    .click();
  await expect(section.locator('p[class*="percentValue"]')).toHaveText("100%");

  modeA = "insufficient";
  await page
    .getByRole("button", { name: "Refresh forecast", exact: true })
    .click();
  await expect(section).toContainText("More project data needed.");
  await expect(section).toContainText(
    "Add an unfinished milestone due within 30 days.",
  );
  await expect(section).not.toContainText("%");

  modeA = "unavailable";
  await page
    .getByRole("button", { name: "Refresh forecast", exact: true })
    .click();
  await expect(section).toContainText("Model unavailable.");
  await expect(section).toContainText(
    "The saved milestone model is unavailable.",
  );
  await expect(section).not.toContainText("More project data needed.");
  await expect(section).not.toContainText("%");

  modeA = "invalid";
  await page
    .getByRole("button", { name: "Refresh forecast", exact: true })
    .click();
  await expect(section).toContainText("Model unavailable.");
  await expect(section).not.toContainText("%");

  modeA = "error";
  await page
    .getByRole("button", { name: "Refresh forecast", exact: true })
    .click();
  await expect(
    page.getByText("Project evidence unavailable", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("Forecast service temporarily down."),
  ).toBeVisible();
  await expect(page.locator("#milestone-forecast")).toHaveCount(0);
  modeA = "p437";
  await page
    .getByRole("button", { name: "Retry project evidence", exact: true })
    .click();
  await expect(section).toContainText("44%");

  // 3) Switching to project B while loading clears project A probability immediately
  await page.goto(`/projects/${projB}/forecasts`);
  await expect(page.locator("main")).not.toContainText("44%");
  await expect(page.locator("main")).not.toContainText(
    "Regional launch cutover",
  );
  await expect.poll(() => Boolean(releaseDelayed)).toBe(true);
  releaseDelayed!();
  await expect(
    page.locator('#milestone-forecast p[class*="percentValue"]'),
  ).toHaveText("0%");

  // 4) Dashboard Diagnosis drawer distinguishes available (with caveat/eval), insufficient, unavailable, invalid, error
  modeA = "unavailable";
  await page.goto("/");
  await page
    .getByRole("button", { name: `Diagnose ${metricA.name}`, exact: true })
    .click();
  const dialog = page.getByRole("dialog", {
    name: `Health, ML & AI diagnosis · ${metricA.name}`,
    exact: true,
  });
  await expect(dialog).toBeVisible();
  const mlDialogSection = dialog
    .locator("section")
    .filter({ hasText: "ML milestone forecast" });
  await expect(mlDialogSection).toContainText("Model unavailable.");
  await expect(mlDialogSection).not.toContainText("More project data needed.");
  await expect(mlDialogSection).not.toContainText("%");
  await page.keyboard.press("Escape");

  for (const [m, expected, forbidden] of [
    ["p0", "0%", "Model unavailable."],
    ["p437", "44%", "Model unavailable."],
    ["p1", "100%", "Model unavailable."],
    ["insufficient", "More project data needed.", "Model unavailable."],
    ["invalid", "Model unavailable.", "%"],
    [
      "error",
      "Forecast service temporarily down.",
      "More project data needed.",
    ],
  ] as const) {
    modeA = m;
    await page
      .getByRole("button", { name: `Diagnose ${metricA.name}`, exact: true })
      .click();
    if (m === "p0" || m === "p437" || m === "p1") {
      const mlSection = dialog
        .locator("section")
        .filter({ hasText: "ML milestone forecast" });
      await expect(mlSection.locator("p strong").first()).toHaveText(expected);
      await expect(dialog).toContainText(
        "Accuracy on real projects is unmeasured.",
      );
      await expect(dialog).toContainText("Synthetic training data");
      await dialog
        .locator("details summary", { hasText: "Model evaluation" })
        .click();
      await expect(dialog).toContainText("milestone-miss-demo-v1");
      await expect(dialog).toContainText("0.162");
      await expect(dialog).toContainText("0.241");
    } else if (m === "invalid") {
      await expect(dialog).toContainText(expected);
      const mlSection = dialog
        .locator("section")
        .filter({ hasText: "ML milestone forecast" });
      await expect(mlSection).not.toContainText("%");
    } else {
      await expect(dialog).toContainText(expected);
      await expect(dialog).not.toContainText(forbidden);
    }
    await page.keyboard.press("Escape");
  }

  // 5) Presentation page shares ProjectBriefing forecast semantics (step 7 = index 6)
  modeA = "p437";
  await page.goto(`/present/${projA}?step=7`);
  await expect(page.locator("#milestone-forecast")).toContainText("44%");
  await expect(page.locator("#milestone-forecast")).toContainText(
    "Accuracy on real projects is unmeasured.",
  );
  await expect(page.locator("#milestone-forecast")).toContainText("2026-12-30");

  // 6) Native 200% zoom via disposable MV3 extension
  const origin = process.env.PPM_WEB_URL!;
  const extensionPath = join(process.cwd(), outDir, "zoom-ext");
  mkdirSync(extensionPath, { recursive: true });
  writeFileSync(
    join(extensionPath, "manifest.json"),
    JSON.stringify({
      name: "Disposable forecast zoom check",
      manifest_version: 3,
      version: "1.0.0",
      permissions: ["tabs"],
      background: { service_worker: "worker.js" },
    }),
  );
  writeFileSync(
    join(extensionPath, "worker.js"),
    "chrome.runtime.onInstalled.addListener(() => {});\n",
  );
  const zctx = await browser.browserType().launchPersistentContext("", {
    channel: "chromium",
    baseURL: origin,
    viewport: { width: 1440, height: 940 },
    reducedMotion: "reduce",
    ignoreDefaultArgs: ["--disable-extensions"],
    args: [
      "--disable-extensions-except=" + extensionPath,
      "--load-extension=" + extensionPath,
    ],
  });
  try {
    await completeGuides(zctx);
    const zpage = zctx.pages()[0];
    await zpage.goto("/login");
    await zpage
      .getByLabel("Email address", { exact: true })
      .fill(f.command_email);
    await zpage.getByLabel("Password", { exact: true }).fill(f.password);
    await zpage.getByRole("button", { name: "Sign in", exact: true }).click();
    await zpage
      .getByRole("combobox", { name: "Organization", exact: true })
      .selectOption(f.command_org);
    await expect(
      zpage.getByRole("heading", { name: "Organization members" }),
    ).toBeVisible();
    await zpage.route("**/api/v1/delivery/project-summary/*", (route) =>
      route.fulfill({ json: makeSummary(projA, metricA.name) }),
    );
    await zpage.route("**/api/v1/command/projects/*/briefing", (route) =>
      route.fulfill({ json: makeBriefing(metricA, "p437") }),
    );
    const ext =
      zctx.serviceWorkers()[0] ?? (await zctx.waitForEvent("serviceworker"));
    const zoom = await ext.evaluate(async (testOrigin) => {
      const { tabs } = (
        globalThis as typeof globalThis & {
          chrome: {
            tabs: {
              query(q: { url: string }): Promise<{ id?: number }[]>;
              setZoom(id: number, factor: number): Promise<void>;
              getZoom(id: number): Promise<number>;
            };
          };
        }
      ).chrome;
      const [tab] = await tabs.query({ url: testOrigin + "/*" });
      if (tab?.id === undefined) throw new Error("Disposable tab missing");
      await tabs.setZoom(tab.id, 2);
      return tabs.getZoom(tab.id);
    }, origin);
    expect(zoom).toBe(2);
    await zpage.goto(`/projects/${projA}/forecasts`);
    await expect.poll(() => zpage.evaluate(() => window.innerWidth)).toBe(720);
    await expect(zpage.locator("#milestone-forecast")).toContainText("44%");
    for (const color of ["light", "dark"] as const) {
      await theme(zpage, color);
      const dims = await zpage.evaluate(() => ({
        w: window.innerWidth,
        scroll: document.documentElement.scrollWidth,
        client: document.documentElement.clientWidth,
      }));
      expect(dims.w).toBe(720);
      expect(dims.scroll).toBeLessThanOrEqual(dims.client + 1);
    }
  } finally {
    await zctx.close();
  }

  expect(errors).toEqual([]);
  expect(reqLog.some((l) => l.includes("ml/registry"))).toBe(false);
  writeFileSync(join(outDir, "requests.txt"), reqLog.join("\n") + "\n");
});
