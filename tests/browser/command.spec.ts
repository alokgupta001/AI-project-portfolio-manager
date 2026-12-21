import { test, expect, completeGuides, type Page } from "./test";
import AxeBuilder from "@axe-core/playwright";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { components } from "@ppm/contracts/schema";

type S = components["schemas"];
type Snapshot = S["CommandSnapshot"];
type Row = S["RecordView"];

test("command center reconciles facts, filters, saved views and evidence access", async ({
  page,
}) => {
  test.setTimeout(150000);
  test.skip(!process.env.PPM_IDENTITY_FIXTURE, "Use isolated browser runner");
  const f = JSON.parse(readFileSync(process.env.PPM_IDENTITY_FIXTURE!, "utf8"));
  await page.goto("/login");
  await page.getByLabel("Email address", { exact: true }).fill(f.command_email);
  await page.getByLabel("Password", { exact: true }).fill(f.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page
    .getByRole("combobox", { name: "Organization", exact: true })
    .selectOption(f.command_org);
  await expect(
    page.getByRole("heading", { name: "Organization members" }),
  ).toBeVisible();
  const csrf = (await page.context().cookies()).find(
    (c) => c.name === "ppm_csrf",
  )!.value;
  async function create(kind: string, values: Record<string, unknown>) {
    const r = await page.request.post(`/api/v1/delivery/${kind}`, {
      headers: {
        origin: process.env.PPM_WEB_URL!,
        "x-csrf-token": csrf,
        "x-organization-id": f.command_org,
        "idempotency-key": crypto.randomUUID(),
      },
      data: { kind, name: kind, ...values },
    });
    expect(r.status(), await r.text()).toBe(201);
    return r.json();
  }
  await create("settings", { timezone: "Asia/Kolkata", currency: "INR" });
  const portfolio = await create("portfolios", {
    name: "Command acceptance portfolio",
  });
  const empty = await create("portfolios", { name: "Empty filter portfolio" });
  const p = await create("projects", {
    name: "DEMO — green release with missed gate",
    portfolio_id: portfolio.id,
    currency: "INR",
    status: "active",
    reported_health: "Green",
    ledger_complete: true,
  });
  await create("budget_lines", {
    project_id: p.id,
    amount: "100000",
    currency: "INR",
    approved: true,
  });
  await create("expenditures", {
    project_id: p.id,
    amount: "25000",
    currency: "INR",
    spent_on: "2026-10-05",
  });
  await create("milestones", {
    name: "Critical security gate",
    project_id: p.id,
    due_date: "2026-09-01",
    critical: true,
  });
  await create("benefits", {
    name: "Hours saved",
    project_id: p.id,
    unit: "hours",
    target: "100",
    realized: "20",
    period_start: "2026-10-01",
    period_end: "2026-11-01",
  });
  const started = Date.now();
  await page.goto("/command-center");
  await expect(
    page.getByText("Health discrepancy", { exact: true }),
  ).toBeVisible();
  const renderedMs = Date.now() - started;
  await page.getByLabel("From date", { exact: true }).fill("2026-10-01");
  await page
    .getByLabel("To date (excluded)", { exact: true })
    .fill("2026-11-01");
  await expect(
    page.getByRole("button", {
      name: "Inspect INR Recorded spend",
      exact: true,
    }),
  ).toBeVisible();
  await page
    .getByRole("button", {
      name: "Inspect Overdue critical milestones",
      exact: true,
    })
    .click();
  const drawer = page.getByRole("dialog");
  await expect(drawer).toContainText("Critical security gate");
  await expect(drawer).toContainText(
    "Critical milestone overdue since 2026-09-01",
  );
  await page.keyboard.press("Escape");
  await expect(
    page.getByRole("button", {
      name: "Inspect Overdue critical milestones",
      exact: true,
    }),
  ).toBeFocused();
  await page.getByLabel("Portfolio", { exact: true }).selectOption(empty.id);
  await expect(
    page.getByRole("heading", { name: "No visible projects" }),
  ).toBeVisible();
  await page
    .getByLabel("Portfolio", { exact: true })
    .selectOption(portfolio.id);
  await expect(
    page.getByText("Health discrepancy", { exact: true }),
  ).toBeVisible();
  await page.getByLabel("New view name").fill("Release review");
  await page.getByRole("button", { name: "Save view", exact: true }).click();
  await expect(
    page.getByText("Personal view saved.", { exact: true }),
  ).toBeVisible();
  await page.reload();
  await page
    .getByLabel("Personal saved view")
    .selectOption({ label: "Release review" });
  await expect(page.getByLabel("Portfolio", { exact: true })).toHaveValue(
    portfolio.id,
  );
  await page.getByRole("button", { name: "Risk", exact: true }).click();
  await page.getByRole("button", { name: "Record risk", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Name", { exact: true }).fill("Release exposure");
  await dialog.getByLabel("Review date", { exact: true }).fill("2026-10-20");
  await dialog
    .getByRole("button", { name: "Save record", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Release exposure" }),
  ).toBeVisible();
  await expect(
    page.getByText(/Escalation preparation incomplete/),
  ).toBeVisible();
  await page.getByRole("button", { name: "Delivery", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Critical security gate" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Resource", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Assigned resource capacity" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Executive", exact: true }).click();
  await page.getByText("View chart data table", { exact: true }).click();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export metric DTO" }).click();
  const dto = JSON.parse(
    readFileSync((await (await download).path())!, "utf8"),
  );
  expect(
    dto.totals.find((m: { key: string }) => m.key === "INR_spend").value,
  ).toBe("25000.00");
  expect(dto.projects[0].discrepancy).toBe(true);
  const measurements: Record<string, unknown> = {
    renderedMs,
    computeMs: dto.compute_ms,
    projects: dto.projects.length,
    profile:
      "Local Docker production Next build; Playwright Chromium; tiny isolated fixture; no performance compliance claim",
    navigation: await page.evaluate(() =>
      performance.getEntriesByType("navigation").map((n) => n.toJSON()),
    ),
    paint: await page.evaluate(() =>
      performance.getEntriesByType("paint").map((n) => n.toJSON()),
    ),
  };
  for (const width of [1440, 768, 360]) {
    await page.setViewportSize({ width, height: 1000 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    const axe = await new AxeBuilder({ page }).analyze();
    expect(
      axe.violations.filter((v) =>
        ["serious", "critical"].includes(v.impact || ""),
      ),
    ).toEqual([]);
    await page.screenshot({
      path: `docs/verification/${process.env.PPM_VERIFICATION_PREFIX || "sprint-07"}-${width}.png`,
      fullPage: true,
    });
  }
  writeFileSync(
    `docs/verification/${process.env.PPM_VERIFICATION_PREFIX || "sprint-07"}-rendering.json`,
    JSON.stringify(measurements, null, 2),
  );
  await page
    .getByRole("combobox", { name: "Organization", exact: true })
    .selectOption(f.viewer_org);
  await expect(
    page.getByRole("heading", { name: "No visible projects" }),
  ).toBeVisible();
  await expect(
    page.getByText("Health discrepancy", { exact: true }),
  ).toHaveCount(0);
  await expect(
    page
      .getByLabel("Personal saved view")
      .getByRole("option", { name: "Release review" }),
  ).toHaveCount(0);
});

const CMD_IDS = {
  portfolioA: "11111111-1111-4111-8111-11111111a001",
  portfolioB: "11111111-1111-4111-8111-11111111b002",
  portfolioOutside: "11111111-1111-4111-8111-11111111c003",
  portfolioMissing: "11111111-1111-4111-8111-11111111d004",
  projectA1: "22222222-2222-4222-8222-22222222a101",
  projectA2: "22222222-2222-4222-8222-22222222a102",
  projectA3: "22222222-2222-4222-8222-22222222a103",
  projectA4: "22222222-2222-4222-8222-22222222a104",
  projectB1: "22222222-2222-4222-8222-22222222b101",
  milestoneOverdue: "33333333-3333-4333-8333-33333333m001",
  milestoneUpcoming: "33333333-3333-4333-8333-33333333m002",
  riskRecord: "44444444-4444-4444-8444-44444444r001",
  resourceOne: "55555555-5555-4555-8555-55555555r101",
  teamOne: "66666666-6666-4666-8666-66666666t101",
  viewB: "77777777-7777-4777-8777-77777777v001",
  userIntegration: "88888888-8888-4888-8888-88888888u001",
} as const;

const commandEvidenceDir = "artifacts/local/command-scope";

async function loginIntegration(page: Page) {
  test.skip(!process.env.PPM_IDENTITY_FIXTURE, "Use isolated browser runner");
  const f = JSON.parse(readFileSync(process.env.PPM_IDENTITY_FIXTURE!, "utf8"));
  await page.goto("/login");
  await page
    .getByLabel("Email address", { exact: true })
    .fill(f.integration_email);
  await page.getByLabel("Password", { exact: true }).fill(f.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page
    .getByRole("combobox", { name: "Organization", exact: true })
    .selectOption(f.integration_org);
  await expect(
    page.getByRole("heading", { name: "Organization members" }),
  ).toBeVisible();
  return f;
}

async function setTheme(page: Page, value: "light" | "dark") {
  if ((await page.locator("html").getAttribute("data-theme")) !== value) {
    await page
      .getByRole("button", { name: `Switch to ${value} theme` })
      .click();
  }
  await expect(page.locator("html")).toHaveAttribute("data-theme", value);
}

function buildCommandFixtures(orgId: string) {
  const stamp = "2026-10-29T19:00:00Z";
  const mkPortfolio = (id: string, name: string): Row => ({
    id,
    organization_id: orgId,
    revision: 1,
    created_at: stamp,
    updated_at: stamp,
    data: { kind: "portfolios", name, archived: false, description: "" },
  });
  const portfolioA = mkPortfolio(
    CMD_IDS.portfolioA,
    "Core Settlement Portfolio",
  );
  const portfolioB = mkPortfolio(
    CMD_IDS.portfolioB,
    "Regional Growth Portfolio",
  );
  const portfolioOutside = mkPortfolio(
    CMD_IDS.portfolioOutside,
    "Outside 100 Portfolio",
  );
  const metric = (
    key: string,
    label: string,
    value: string | null,
    unit: string,
    status: S["Metric"]["status"] = value === null ? "unknown" : "available",
    period = "Current snapshot 2026-10-30",
    coverage = value === null ? "0" : "100",
  ): S["Metric"] => ({
    key,
    label,
    value,
    unit,
    period,
    source: "Disposable command fixture",
    source_updated_at: value === null ? null : stamp,
    freshness: value === null ? "missing" : "fresh",
    status,
    coverage_percent: coverage,
    explanation: `${label} fixture metric`,
    facts: [
      {
        id: CMD_IDS.milestoneOverdue,
        kind: "milestones",
        name: "Core cutover gate",
        detail: "Critical milestone overdue since 2026-10-15",
        updated_at: stamp,
      },
    ],
  });

  const projectA1: S["ProjectMetrics"] = {
    id: CMD_IDS.projectA1,
    name: "Atlas Payments",
    portfolio_id: CMD_IDS.portfolioA,
    reported_health: "Green",
    computed_health: "Green",
    discrepancy: true, // Flagged Green due to overdue critical milestone!
    can_edit: false,
    metrics: [
      metric("health", "Evidence health", "82.50", "health points"),
      metric("risk", "Weighted risk", "17.50", "risk points"),
      metric("schedule_risk", "Schedule risk", "20.00", "risk points"),
      metric("financial_risk", "Financial risk", "15.00", "risk points"),
      metric("capacity_risk", "Capacity risk", "17.00", "risk points"),
      metric("usage", "Budget use", "25.00", "%"),
      metric("critical", "Overdue critical milestones", "1", "milestones"),
    ],
  };
  const projectA2: S["ProjectMetrics"] = {
    id: CMD_IDS.projectA2,
    name: "Harbor Settlement",
    portfolio_id: CMD_IDS.portfolioA,
    reported_health: "Amber",
    computed_health: "Red",
    discrepancy: true,
    can_edit: false,
    metrics: [
      metric("health", "Evidence health", "32.00", "health points"),
      metric("risk", "Weighted risk", "68.00", "risk points"),
      metric("schedule_risk", "Schedule risk", "80.00", "risk points"),
      metric("financial_risk", "Financial risk", "65.00", "risk points"),
      metric("capacity_risk", "Capacity risk", "53.00", "risk points"),
      metric("usage", "Budget use", null, "%", "unknown"),
      metric("critical", "Overdue critical milestones", "0", "milestones"),
    ],
  };
  const projectA3: S["ProjectMetrics"] = {
    id: CMD_IDS.projectA3,
    name: "Vertex Missing Inputs",
    portfolio_id: CMD_IDS.portfolioA,
    reported_health: "Unknown",
    computed_health: "Unknown",
    discrepancy: false,
    can_edit: false,
    metrics: [
      metric("health", "Evidence health", null, "health points"),
      metric("risk", "Weighted risk", null, "risk points"),
      metric("schedule_risk", "Schedule risk", null, "risk points"),
      metric("financial_risk", "Financial risk", null, "risk points"),
      metric("capacity_risk", "Capacity risk", null, "risk points"),
      metric("critical", "Overdue critical milestones", "0", "milestones"),
    ],
  };
  const projectA4: S["ProjectMetrics"] = {
    id: CMD_IDS.projectA4,
    name: "Alpha Tied Gate",
    portfolio_id: CMD_IDS.portfolioA,
    reported_health: "Amber",
    computed_health: "Red",
    discrepancy: false,
    can_edit: false,
    metrics: [
      metric("health", "Evidence health", "32.00", "health points"),
      metric("risk", "Weighted risk", "68.00", "risk points"),
      metric("schedule_risk", "Schedule risk", "80.00", "risk points"),
      metric("financial_risk", "Financial risk", "65.00", "risk points"),
      metric("capacity_risk", "Capacity risk", "53.00", "risk points"),
      metric("critical", "Overdue critical milestones", "0", "milestones"),
    ],
  };
  const projectB1: S["ProjectMetrics"] = {
    id: CMD_IDS.projectB1,
    name: "Bravo Expansion",
    portfolio_id: CMD_IDS.portfolioB,
    reported_health: "Green",
    computed_health: "Green",
    discrepancy: false,
    can_edit: false,
    metrics: [
      metric("health", "Evidence health", "91.00", "health points"),
      metric("risk", "Weighted risk", "9.00", "risk points"),
      metric("schedule_risk", "Schedule risk", "10.00", "risk points"),
      metric("financial_risk", "Financial risk", "8.00", "risk points"),
      metric("capacity_risk", "Capacity risk", "9.00", "risk points"),
      metric("critical", "Overdue critical milestones", "0", "milestones"),
    ],
  };

  const milestoneOverdue: Row = {
    id: CMD_IDS.milestoneOverdue,
    organization_id: orgId,
    revision: 1,
    created_at: stamp,
    updated_at: stamp,
    data: {
      kind: "milestones",
      name: "Core cutover gate",
      project_id: CMD_IDS.projectA1,
      due_date: "2026-10-15",
      actual_date: null,
      critical: true,
      description: "Final regulatory sign-off",
      archived: false,
    },
  };
  const milestoneUpcoming: Row = {
    id: CMD_IDS.milestoneUpcoming,
    organization_id: orgId,
    revision: 1,
    created_at: stamp,
    updated_at: stamp,
    data: {
      kind: "milestones",
      name: "Regional pilot launch",
      project_id: CMD_IDS.projectA2,
      due_date: "2026-11-12",
      actual_date: null,
      critical: false,
      description: "Upcoming unfinished milestone",
      archived: false,
    },
  };
  const riskRecord: Row = {
    id: CMD_IDS.riskRecord,
    organization_id: orgId,
    revision: 1,
    created_at: stamp,
    updated_at: stamp,
    data: {
      kind: "risks",
      name: "Liquidity window delay",
      project_id: CMD_IDS.projectA2,
      owner_id: null,
      severity: 4,
      likelihood: 3,
      status: "open",
      review_on: "2026-11-05",
      mitigation: "",
      resolution: "",
      description: "Needs escalation owner and plan.",
      archived: false,
    },
  };

  const makeTotals = (
    start: string,
    end: string,
    inrBudget = "100000.00",
    inrSpend = "25000.00",
    inrPeriod = "10000.00",
  ): S["Metric"][] => [
    metric("INR_budget", "INR Approved budget", inrBudget, "INR"),
    metric("INR_spend", "INR Recorded spend", inrSpend, "INR"),
    metric(
      "INR_period_spend",
      "INR Period recorded spend",
      inrPeriod,
      "INR",
      "available",
      `${start} to ${end} (end excluded)`,
    ),
    metric("INR_usage", "INR Budget use", "25.00", "%"),
    metric("USD_budget", "USD Approved budget", "50000.00", "USD", "partial"),
    metric("USD_spend", "USD Recorded spend", "12000.00", "USD", "partial"),
    metric(
      "USD_period_spend",
      "USD Period recorded spend",
      "4000.00",
      "USD",
      "partial",
      `${start} to ${end} (end excluded)`,
    ),
    metric("USD_usage", "USD Budget use", null, "%", "unknown"),
    metric(
      "health",
      "Portfolio evidence health",
      "57.25",
      "health points",
      "partial",
      "Current snapshot 2026-10-30",
      "66.67",
    ),
    metric("alignment", "Portfolio strategic alignment", "80.00", "%"),
  ];

  const snapshotA = (start: string, end: string): Snapshot => ({
    metric_version: "command-v1",
    risk_rule: "risk-rule-v1",
    computed_at: stamp,
    start,
    end,
    timezone: "Asia/Kolkata",
    portfolio_id: CMD_IDS.portfolioA,
    scope: "Disposable portfolio A scope",
    policy_revision: 3,
    amber: "30",
    red: "60",
    stale_days: 7,
    compute_ms: 12,
    limitations: ["Disposable command scope fixture only."],
    projects: [projectA1, projectA2, projectA4, projectA3],
    totals: makeTotals(start, end),
    records: [milestoneOverdue, milestoneUpcoming, riskRecord],
    velocity: [],
    resources: [
      {
        source_updated_at: stamp,
        freshness: "fresh",
        summary: {
          resource_id: CMD_IDS.resourceOne,
          resource_name: "Mira Shah",
          scope: "visible_projects_only",
          as_of: stamp,
          available_hours: "80.00",
          allocated_hours: "92.00",
          excess_hours: "12.00",
          planned_percent: "115.00",
          actual_hours: null,
          actual_percent: null,
          effort_complete: false,
          can_effort: false,
          can_manage: false,
          metric_version: "capacity-v1",
          start_date: start,
          end_date: end,
          days: [],
          weeks: [],
        },
      },
    ],
    teams: [],
  });

  const snapshotB = (start: string, end: string): Snapshot => ({
    ...snapshotA(start, end),
    portfolio_id: CMD_IDS.portfolioB,
    scope: "Disposable portfolio B scope",
    projects: [projectB1],
    totals: makeTotals(start, end, "200000.00", "40000.00", "15000.00"),
    records: [],
    resources: [],
  });

  const savedViewB: Row = {
    id: CMD_IDS.viewB,
    organization_id: orgId,
    revision: 1,
    created_at: stamp,
    updated_at: stamp,
    data: {
      kind: "saved_views",
      name: "Growth Review B",
      user_id: CMD_IDS.userIntegration,
      portfolio_id: CMD_IDS.portfolioB,
      start_date: "2026-09-01",
      end_date: "2026-10-01",
      dashboard: "Risk",
      description: "",
      archived: false,
    },
  };

  return {
    portfolioA,
    portfolioB,
    portfolioOutside,
    savedViewB,
    snapshotA,
    snapshotB,
    projectA1,
    projectA2,
    projectA3,
    projectB1,
  };
}

test("command center preserves dashboard URL scope, validates bad links and isolates stale refreshes and exports", async ({
  page,
}) => {
  test.setTimeout(180000);
  await page.clock.setFixedTime(new Date("2026-10-29T19:00:00Z"));
  const f = await loginIntegration(page);
  const fx = buildCommandFixtures(f.integration_org);
  const snapshotCalls: URLSearchParams[] = [];
  const lookupCalls: string[] = [];
  let holdPortfolioA: (() => void) | null = null;
  let holdExport: (() => void) | null = null;
  let exportHeldResolve: (() => void) | null = null;
  let aHeldResolve: (() => void) | null = null;
  let emptyScope = false;

  await page.route("**/api/v1/delivery/portfolios?*", async (route) => {
    await route.fulfill({
      json: {
        as_of: "2026-10-29T19:00:00Z",
        items: emptyScope ? [] : [fx.portfolioA, fx.portfolioB],
        limit: 100,
        offset: 0,
        total: emptyScope ? 0 : 2,
      },
    });
  });
  await page.route("**/api/v1/delivery/portfolios/*", async (route) => {
    const id = new URL(route.request().url()).pathname.split("/").pop()!;
    lookupCalls.push(id);
    if (id === CMD_IDS.portfolioOutside) {
      await route.fulfill({ json: fx.portfolioOutside });
      return;
    }
    await route.fulfill({
      status: 404,
      json: { error: { message: "Portfolio not found." } },
    });
  });
  await page.route("**/api/v1/delivery/saved_views?*", async (route) => {
    await route.fulfill({
      json: {
        as_of: "2026-10-29T19:00:00Z",
        items: emptyScope ? [] : [fx.savedViewB],
        limit: 100,
        offset: 0,
        total: emptyScope ? 0 : 1,
      },
    });
  });
  await page.route("**/api/v1/command/snapshot?*", async (route) => {
    const q = new URL(route.request().url()).searchParams;
    snapshotCalls.push(q);
    if (holdExport) {
      holdExport = null;
      await new Promise<void>((res) => {
        exportHeldResolve = res;
      });
    }
    if (holdPortfolioA && q.get("portfolio_id") === CMD_IDS.portfolioA) {
      holdPortfolioA = null;
      await new Promise<void>((res) => {
        aHeldResolve = res;
      });
    }
    const viewer =
      route.request().headers()["x-organization-id"] === f.viewer_org;
    const start = q.get("start") ?? "2026-10-01";
    const end = q.get("end") ?? "2026-10-31";
    const pid = q.get("portfolio_id");
    if (emptyScope || viewer) {
      await route.fulfill({
        json: {
          ...fx.snapshotA(start, end),
          portfolio_id: pid,
          projects: [],
          totals: [],
          records: [],
          resources: [],
        },
      });
      return;
    }
    await route
      .fulfill({
        json:
          pid === CMD_IDS.portfolioB
            ? fx.snapshotB(start, end)
            : { ...fx.snapshotA(start, end), portfolio_id: pid },
      })
      .catch(() => {});
  });

  // 1) Dashboard -> Command center 90-day near-midnight link handoff + DTO agreement
  await page.goto("/");
  await page
    .getByRole("combobox", { name: "Portfolio scope", exact: true })
    .selectOption(CMD_IDS.portfolioA);
  await page
    .getByRole("combobox", { name: "Activity period", exact: true })
    .selectOption("90");
  await expect(page.locator(".snapshot-meta")).toContainText(
    "2026-08-02 to 2026-10-31 (end excluded)",
  );
  const headerHref = await page
    .getByRole("link", { name: "Open command center", exact: true })
    .getAttribute("href");
  const reviewHref = await page
    .getByRole("link", { name: "Review in command center", exact: true })
    .getAttribute("href");
  expect(headerHref).toBe(
    `/command-center?start=2026-08-02&end=2026-10-31&portfolio=${CMD_IDS.portfolioA}`,
  );
  expect(reviewHref).toBe(headerHref);
  snapshotCalls.length = 0;
  await page
    .getByRole("link", { name: "Review in command center", exact: true })
    .click();
  await expect(page).toHaveURL(
    /\/command-center\?start=2026-08-02&end=2026-10-31&portfolio=/,
  );
  await expect(
    page.getByRole("combobox", { name: "Portfolio", exact: true }),
  ).toHaveValue(CMD_IDS.portfolioA);
  await expect(page.getByLabel("From date", { exact: true })).toHaveValue(
    "2026-08-02",
  );
  await expect(
    page.getByLabel("To date (excluded)", { exact: true }),
  ).toHaveValue("2026-10-31");
  expect(snapshotCalls[0].get("portfolio_id")).toBe(CMD_IDS.portfolioA);
  expect(snapshotCalls[0].get("start")).toBe("2026-08-02");
  expect(snapshotCalls[0].get("end")).toBe("2026-10-31");
  const dl = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export metric DTO" }).click();
  const dto = JSON.parse(readFileSync((await (await dl).path())!, "utf8"));
  expect(dto.portfolio_id).toBe(CMD_IDS.portfolioA);
  expect(dto.start).toBe("2026-08-02");
  expect(dto.end).toBe("2026-10-31");
  expect(
    dto.totals.find((m: S["Metric"]) => m.key === "INR_budget")?.value,
  ).toBe("100000.00");
  expect(
    dto.totals.find((m: S["Metric"]) => m.key === "USD_usage")?.value,
  ).toBeNull();

  // 2) Bad URL filters must NOT trigger a broad snapshot fetch
  for (const badQuery of [
    "?portfolio=not-a-uuid",
    `?portfolio=${CMD_IDS.portfolioA}&portfolio=${CMD_IDS.portfolioB}`,
    "?start=2026-10-01",
    "?start=2026-02-30&end=2026-03-10",
    "?start=2025-01-01&end=2026-06-01",
  ]) {
    snapshotCalls.length = 0;
    await page.goto(`/command-center${badQuery}`);
    await expect(
      page.getByRole("button", { name: "Reset filters", exact: true }),
    ).toBeVisible();
    expect(snapshotCalls, `Unexpected fetch for ${badQuery}`).toHaveLength(0);
  }
  await page
    .getByRole("button", { name: "Reset filters", exact: true })
    .click();
  await expect(page).toHaveURL(/\/command-center$/);
  await expect(
    page.getByRole("combobox", { name: "Portfolio", exact: true }),
  ).toHaveValue("");
  expect(snapshotCalls.length).toBeGreaterThan(0);

  // 3) Valid portfolio outside first 100 stays visibly selected via lookup
  lookupCalls.length = 0;
  await page.goto(`/command-center?portfolio=${CMD_IDS.portfolioOutside}`);
  await expect(
    page.getByRole("combobox", { name: "Portfolio", exact: true }),
  ).toHaveValue(CMD_IDS.portfolioOutside);
  await expect(
    page
      .getByRole("combobox", { name: "Portfolio", exact: true })
      .locator(`option[value="${CMD_IDS.portfolioOutside}"]`),
  ).toHaveText("Outside 100 Portfolio");
  expect(lookupCalls).toContain(CMD_IDS.portfolioOutside);

  // Missing/inaccessible ID keeps neutral selected option without silent broad fetch
  await page.goto(`/command-center?portfolio=${CMD_IDS.portfolioMissing}`);
  await expect(
    page.getByRole("combobox", { name: "Portfolio", exact: true }),
  ).toHaveValue(CMD_IDS.portfolioMissing);

  // 4) Empty scope stays neutral ("No visible projects"), not forbidden
  emptyScope = true;
  await page.goto("/command-center");
  await expect(
    page.getByRole("heading", { name: "No visible projects" }),
  ).toBeVisible();
  emptyScope = false;

  // 5) Delayed response for A after switching to B (saved view / manual override) must not win
  await page.goto("/command-center");
  aHeldResolve = null;
  holdPortfolioA = () => {};
  await page
    .getByRole("combobox", { name: "Portfolio", exact: true })
    .selectOption(CMD_IDS.portfolioA);
  await expect.poll(() => aHeldResolve !== null).toBe(true);
  await page
    .getByLabel("Personal saved view")
    .selectOption({ label: "Growth Review B" });
  await expect(
    page.getByRole("heading", { name: "Bravo Expansion" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Risk", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  if (aHeldResolve) (aHeldResolve as () => void)();
  await page.waitForTimeout(200);
  await expect(
    page.getByRole("heading", { name: "Bravo Expansion" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Atlas Payments" }),
  ).toHaveCount(0);

  // 6) Delayed export cancelled on organization switch — zero download triggered
  let downloads = 0;
  page.on("download", () => {
    downloads += 1;
  });
  exportHeldResolve = null;
  holdExport = () => {};
  await page.getByRole("button", { name: "Export metric DTO" }).click();
  await expect.poll(() => exportHeldResolve !== null).toBe(true);
  await page
    .getByRole("combobox", { name: "Organization", exact: true })
    .selectOption(f.viewer_org);
  await expect(
    page.getByRole("heading", { name: "No visible projects" }),
  ).toBeVisible();
  if (exportHeldResolve) (exportHeldResolve as () => void)();
  await page.waitForTimeout(200);
  expect(downloads).toBe(0);

  // 7) 503 error with Retry and 401 session expiry recovery
  await page
    .getByRole("combobox", { name: "Organization", exact: true })
    .selectOption(f.integration_org);
  await expect(
    page.getByRole("heading", { name: "Atlas Payments" }),
  ).toBeVisible();
  let forceStatus: number | null = 503;
  await page.route("**/api/v1/command/snapshot?*", async (route) => {
    if (forceStatus !== null) {
      const code = forceStatus;
      await route.fulfill({
        status: code,
        json: {
          error: {
            message:
              code === 503 ? "Temporary snapshot outage." : "Session expired.",
          },
        },
      });
      return;
    }
    await route.fallback();
  });
  await page.getByRole("button", { name: "Refresh", exact: true }).click();
  const alertBox = page.locator("main [role=alert]");
  await expect(alertBox).toContainText("Temporary snapshot outage.");
  await expect(page.locator(".command-kpis")).toHaveCount(0);
  forceStatus = null;
  await alertBox.getByRole("button", { name: "Retry", exact: true }).click();
  await expect(page.locator(".command-kpis")).toBeVisible();
  forceStatus = 401;
  await page.getByRole("button", { name: "Refresh", exact: true }).click();
  await expect(alertBox).toContainText("Session expired.");
  await expect(page.locator(".command-kpis")).toHaveCount(0);
  forceStatus = null;
  await alertBox
    .getByRole("button", { name: "Reset filters", exact: true })
    .click();
  await expect(page.locator(".command-kpis")).toBeVisible();
});

test("command center renders all four scoped views, multi-currency totals, sorting, filters and accessible matrix", async ({
  page,
}) => {
  test.setTimeout(240000);
  mkdirSync(commandEvidenceDir, { recursive: true });
  await page.clock.setFixedTime(new Date("2026-10-29T19:00:00Z"));
  const f = await loginIntegration(page);
  const fx = buildCommandFixtures(f.integration_org);
  await page.route("**/api/v1/delivery/portfolios?*", async (route) => {
    await route.fulfill({
      json: {
        as_of: "2026-10-29T19:00:00Z",
        items: [fx.portfolioA, fx.portfolioB],
        limit: 100,
        offset: 0,
        total: 2,
      },
    });
  });
  await page.route("**/api/v1/delivery/saved_views?*", async (route) => {
    await route.fulfill({
      json: {
        as_of: "2026-10-29T19:00:00Z",
        items: [],
        limit: 100,
        offset: 0,
        total: 0,
      },
    });
  });
  let aggregateFallbackOnly = false;
  await page.route("**/api/v1/command/snapshot?*", async (route) => {
    const q = new URL(route.request().url()).searchParams;
    const base = fx.snapshotA(
      q.get("start") ?? "2026-10-01",
      q.get("end") ?? "2026-10-31",
    );
    await route.fulfill({
      json: aggregateFallbackOnly ? { ...base, records: [] } : base,
    });
  });
  await page.goto(
    `/command-center?start=2026-10-01&end=2026-10-31&portfolio=${CMD_IDS.portfolioA}`,
  );
  // KPI tiles above active view
  const kpis = page.locator(".command-kpis");
  await expect(kpis).toContainText("Health score");
  await expect(kpis).toContainText("57.25");
  await expect(kpis).toContainText("Budget");
  await expect(kpis).toContainText("100,000");
  await expect(kpis).toContainText("INR");
  await expect(kpis).toContainText("50,000");
  await expect(kpis).toContainText("USD");
  await expect(kpis).toContainText("Period spend");
  await expect(kpis).toContainText("10,000");
  await expect(kpis).toContainText("4,000");
  // Executive: Lowest first breaks 32.00 tie alphabetically (Alpha before Harbor), Unknown LAST
  const rankedNames = page.locator(".command-health-list li strong");
  await expect(
    page.getByRole("button", { name: "Lowest first", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(rankedNames).toHaveText([
    "Alpha Tied Gate",
    "Harbor Settlement",
    "Atlas Payments",
    "Vertex Missing Inputs",
  ]);
  await page.getByRole("button", { name: "By name", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "By name", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(rankedNames).toHaveText([
    "Alpha Tied Gate",
    "Atlas Payments",
    "Harbor Settlement",
    "Vertex Missing Inputs",
  ]);
  await expect(page.locator(".command-finance-summary")).toContainText(
    "Unknown",
  );
  await expect(page.locator(".command-finance-summary")).toContainText(
    "75,000 INR",
  );
  await expect(page.locator(".command-dist-list")).toContainText("Green");
  await expect(page.locator(".command-dist-list")).toContainText("Unknown");
  await expect(page.locator(".command-gap-list")).toContainText(
    "Vertex Missing Inputs",
  );

  // Overdue critical KPI tile opens Delivery view
  await kpis.getByRole("button", { name: /Overdue critical/ }).click();
  await expect(
    page.getByRole("button", { name: "Delivery", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(
    page
      .getByRole("region", { name: "Critical gates" })
      .getByRole("link", { name: "Core cutover gate", exact: true }),
  ).toHaveAttribute(
    "href",
    `/projects/${CMD_IDS.projectA1}?kind=milestones&record=${CMD_IDS.milestoneOverdue}`,
  );
  await expect(
    page
      .getByRole("region", { name: "Upcoming unfinished milestones" })
      .getByRole("link", { name: "Core cutover gate", exact: true }),
  ).toHaveAttribute(
    "href",
    `/projects/${CMD_IDS.projectA1}?kind=milestones&record=${CMD_IDS.milestoneOverdue}`,
  );
  await expect(
    page
      .getByRole("region", { name: "Upcoming unfinished milestones" })
      .getByRole("link", { name: "Regional pilot launch", exact: true }),
  ).toHaveAttribute(
    "href",
    `/projects/${CMD_IDS.projectA2}?kind=milestones&record=${CMD_IDS.milestoneUpcoming}`,
  );

  // Risk view: keyboard selection, 40/35/25 weights, filter, flagged Green, incomplete Unknown
  const riskTab = page.getByRole("button", { name: "Risk", exact: true });
  await riskTab.focus();
  await page.keyboard.press("Enter");
  await expect(riskTab).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".command-risk-table")).toContainText("40%");
  await expect(page.locator(".command-risk-table")).toContainText("35%");
  await expect(page.locator(".command-risk-table")).toContainText("25%");
  await expect(page.locator(".command-risk-table")).toContainText("Unknown");
  await page
    .getByRole("combobox", { name: "Risk health filter", exact: true })
    .selectOption("Green");
  await expect(page.locator(".command-risk-table tbody tr")).toHaveCount(1);
  await expect(page.locator(".command-risk-table")).toContainText(
    "Atlas Payments",
  );
  await expect(page.locator(".command-risk-table")).toContainText(
    "Discrepancy",
  );
  await expect(
    page.getByRole("link", { name: "Atlas Payments", exact: true }).first(),
  ).toBeVisible();
  const inspectBtn = page
    .locator(".command-risk-table tbody tr")
    .first()
    .getByRole("button", { name: "Inspect", exact: true });
  await inspectBtn.click();
  const riskDrawer = page.getByRole("dialog");
  await expect(riskDrawer).toContainText("Weighted risk evidence");
  await page.keyboard.press("Escape");
  await expect(riskDrawer).not.toBeVisible();
  await expect(inspectBtn).toBeFocused();
  await page
    .getByRole("combobox", { name: "Risk health filter", exact: true })
    .selectOption("All");

  // Delivery aggregate-count fallback when milestone records are omitted
  aggregateFallbackOnly = true;
  await page.getByRole("button", { name: "Refresh", exact: true }).click();
  await page.getByRole("button", { name: "Delivery", exact: true }).click();
  await expect(
    page.locator(`a[href="/projects/${CMD_IDS.projectA1}?kind=milestones"]`),
  ).toContainText("Atlas Payments");
  await expect(page.locator(".command-workspace")).toContainText(
    "1 overdue critical milestone(s)",
  );
  aggregateFallbackOnly = false;
  await page.getByRole("button", { name: "Refresh", exact: true }).click();

  // Resource view: actual dates, partial scope, Resource planning link
  await page.getByRole("button", { name: "Resource", exact: true }).click();
  await expect(page.locator(".command-workspace")).toContainText(
    "2026-10-01 to 2026-10-31 (end excluded)",
  );
  await expect(page.locator(".command-workspace")).toContainText(
    "visible_projects_only",
  );
  await expect(page.locator(".command-workspace")).toContainText(
    "Effort incomplete or restricted",
  );
  await expect(
    page.getByRole("link", { name: "Resource planning", exact: true }).last(),
  ).toHaveAttribute("href", "/resources");

  // Paired light & dark captures + Axe + overflow across required widths
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const color of ["light", "dark"] as const) {
    await setTheme(page, color);
    await page.setViewportSize({ width: 1440, height: 940 });
    for (const view of ["Executive", "Delivery", "Risk", "Resource"] as const) {
      await page.getByRole("button", { name: view, exact: true }).click();
      const result = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
        .analyze();
      expect(
        result.violations.map((v) => ({
          id: v.id,
          nodes: v.nodes.map((n) => n.target),
        })),
        `Axe ${view} ${color} 1440x940`,
      ).toEqual([]);
      await page.screenshot({
        path: `${commandEvidenceDir}/command-${view.toLowerCase()}-${color}-1440x940.png`,
        animations: "disabled",
      });
      await page.screenshot({
        path: `${commandEvidenceDir}/command-${view.toLowerCase()}-${color}-1440x940-full.png`,
        fullPage: true,
        animations: "disabled",
      });
    }
    await page.getByRole("button", { name: "Executive", exact: true }).click();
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
        path: `${commandEvidenceDir}/command-executive-${color}-${vp.name}.png`,
        animations: "disabled",
      });
    }
  }
});

test("command center reflows and preserves keyboard focus at native 200 percent zoom", async ({
  browser,
}, info) => {
  test.setTimeout(180000);
  const origin = process.env.PPM_WEB_URL;
  if (!origin) throw new Error("Missing disposable browser origin");
  test.skip(!process.env.PPM_IDENTITY_FIXTURE, "Use isolated browser runner");
  const f = JSON.parse(readFileSync(process.env.PPM_IDENTITY_FIXTURE!, "utf8"));
  const fx = buildCommandFixtures(f.integration_org);
  const extensionPath = info.outputPath("command-zoom-control");
  mkdirSync(extensionPath, { recursive: true });
  writeFileSync(
    join(extensionPath, "manifest.json"),
    JSON.stringify({
      name: "Disposable command zoom check",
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
      .fill(f.integration_email);
    await page.getByLabel("Password", { exact: true }).fill(f.password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await page
      .getByRole("combobox", { name: "Organization", exact: true })
      .selectOption(f.integration_org);
    await expect(
      page.getByRole("heading", { name: "Organization members" }),
    ).toBeVisible();
    await page.route("**/api/v1/delivery/portfolios?*", async (route) => {
      await route.fulfill({
        json: {
          as_of: "2026-10-29T19:00:00Z",
          items: [fx.portfolioA],
          limit: 100,
          offset: 0,
          total: 101,
        },
      });
    });
    await page.route("**/api/v1/delivery/saved_views?*", async (route) => {
      await route.fulfill({
        json: {
          as_of: "2026-10-29T19:00:00Z",
          items: [],
          limit: 100,
          offset: 0,
          total: 0,
        },
      });
    });
    await page.route("**/api/v1/command/snapshot?*", async (route) => {
      const q = new URL(route.request().url()).searchParams;
      await route.fulfill({
        json: fx.snapshotA(
          q.get("start") ?? "2026-10-01",
          q.get("end") ?? "2026-10-31",
        ),
      });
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
    await page.goto(
      `/command-center?start=2026-10-01&end=2026-10-31&portfolio=${CMD_IDS.portfolioA}`,
    );
    await expect.poll(() => page.evaluate(() => window.innerWidth)).toBe(720);
    await expect(page.locator(".command-kpis")).toBeVisible();
    for (const color of ["light", "dark"] as const) {
      await setTheme(page, color);
      const metrics = await page.evaluate(() => ({
        width: window.innerWidth,
        docScroll: document.documentElement.scrollWidth,
        docClient: document.documentElement.clientWidth,
      }));
      const find = page.getByRole("button", { name: "Find more portfolios" });
      await find.press("Enter");
      const search = page.getByRole("searchbox", { name: "Search portfolios" });
      await expect(search).toBeFocused();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(721);
      await search.press("Escape");
      await expect(find).toBeFocused();
      expect(metrics.width).toBe(720);
      expect(metrics.docScroll).toBeLessThanOrEqual(metrics.docClient + 1);
      await page.getByRole("button", { name: "Risk", exact: true }).click();
      const inspectBtn = page
        .locator(".command-risk-table tbody tr")
        .first()
        .getByRole("button", { name: "Inspect", exact: true });
      await inspectBtn.click();
      await expect(page.getByRole("dialog")).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(inspectBtn).toBeFocused();
      await page
        .getByRole("button", { name: "Executive", exact: true })
        .click();
    }
    await page.goto("/");
    await expect.poll(() => page.evaluate(() => window.innerWidth)).toBe(720);
    for (const color of ["light", "dark"] as const) {
      await setTheme(page, color);
      const finder = page.getByRole("button", { name: "Find more portfolios" });
      await finder.press("Enter");
      const search = page.getByRole("searchbox", { name: "Search portfolios" });
      await expect(search).toBeFocused();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(721);
      await search.press("Escape");
      await expect(finder).toBeFocused();
    }
  } finally {
    await context.close();
  }
});

test("P08 later portfolio and personal view choices keep scope, revision and keyboard focus", async ({
  page,
  context,
}) => {
  test.setTimeout(120000);
  test.skip(!process.env.PPM_IDENTITY_FIXTURE, "Use isolated browser runner");
  const f = JSON.parse(readFileSync(process.env.PPM_IDENTITY_FIXTURE!, "utf8"));
  await context.addInitScript(() => {
    const original = window.fetch;
    window.fetch = (input, init) => {
      if (input instanceof Request) {
        const url = new URL(input.url);
        if (
          url.pathname === "/api/v1/delivery/portfolios" &&
          url.searchParams.get("q") === "late"
        )
          return original(
            new Request(input, { signal: new AbortController().signal }),
            init,
          );
      }
      return original(input, init);
    };
  });
  await page.goto("/login");
  await page
    .getByLabel("Email address", { exact: true })
    .fill(f.capacity_email);
  await page.getByLabel("Password", { exact: true }).fill(f.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  const org = page.getByRole("combobox", { name: "Organization", exact: true });
  await expect(org.locator("option[value='" + f.viewer_org + "']")).toHaveCount(
    1,
  );
  await org.selectOption(f.capacity_org);
  await expect(
    page.getByRole("heading", { name: "Organization members" }),
  ).toBeVisible();
  const auth = await page.request.get("/api/v1/auth/me");
  expect(auth.ok()).toBe(true);
  const user: S["AccountView"] = await auth.json();
  const csrf = (await context.cookies()).find(
    (c) => c.name === "ppm_csrf",
  )!.value;
  async function create(
    data: S["PortfolioInput"] | S["SavedViewInput"] | S["SettingsInput"],
  ): Promise<Row> {
    const res = await page.request.post("/api/v1/delivery/" + data.kind, {
      headers: {
        origin: process.env.PPM_WEB_URL!,
        "x-csrf-token": csrf,
        "x-organization-id": f.capacity_org,
        "idempotency-key": crypto.randomUUID(),
      },
      data,
    });
    expect(res.status(), await res.text()).toBe(201);
    return res.json();
  }
  const settingsResponse = await page.request.get(
    "/api/v1/delivery/settings?limit=100",
    {
      headers: { "x-organization-id": f.capacity_org },
    },
  );
  expect(settingsResponse.ok()).toBe(true);
  const settings: S["PageView"] = await settingsResponse.json();
  if (settings.items.length === 0) {
    await create({
      kind: "settings",
      name: "Picker fixture",
      timezone: "UTC",
      currency: "USD",
      archived: false,
      description: "",
    });
  }
  const portfolio = await create({
    kind: "portfolios",
    name: "Last %_ portfolio",
    archived: false,
    description: "",
  });
  const defaultPortfolio = await create({
    kind: "portfolios",
    name: "Duplicate choice",
    archived: false,
    description: "",
  });
  const saved = await create({
    kind: "saved_views",
    name: "Last %_ saved view",
    user_id: user.id,
    start_date: "2026-09-01",
    end_date: "2026-10-01",
    portfolio_id: portfolio.id,
    dashboard: "Risk",
    archived: false,
    description: "",
  });
  function fillPage(row: Row, total: number): Row[] {
    return Array.from({ length: total - 1 }, (_, index): Row => ({
      ...row,
      id: crypto.randomUUID(),
      data: {
        ...row.data,
        name:
          index < 2
            ? "Duplicate choice"
            : index === 2
              ? "Regional delivery portfolio ".repeat(6).slice(0, 160)
              : "Choice " + index,
      },
    })).concat(row);
  }
  const choices = {
    portfolios: fillPage(portfolio, 101),
    saved_views: fillPage(saved, 201),
  };
  choices.portfolios[0] = defaultPortfolio;
  let failSearch = true;
  let lateDelivered = false;
  let releaseLate: () => void = () => {};
  const late = new Promise<void>((resolve) => {
    releaseLate = resolve;
  });
  const observed: string[] = [];
  const snapshots: string[] = [];
  const pageErrors: string[] = [];
  const mutations: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.pathname === "/api/v1/command/snapshot") snapshots.push(url.search);
    if (
      url.pathname.startsWith("/api/v1/delivery/") &&
      request.method() !== "GET"
    )
      mutations.push(request.method() + " " + url.pathname);
  });
  await page.route(
    /\/api\/v1\/delivery\/(?:portfolios|saved_views)\?/,
    async (route) => {
      const url = new URL(route.request().url());
      const kind = url.pathname.endsWith("/portfolios")
        ? "portfolios"
        : "saved_views";
      if (route.request().headers()["x-organization-id"] !== f.capacity_org)
        return route.continue();
      const q = url.searchParams.get("q") ?? "";
      const offset = Number(url.searchParams.get("offset") ?? "0");
      const limit = Number(url.searchParams.get("limit"));
      observed.push(kind + " " + q + " " + offset + " " + limit);
      if (q === "late") await late;
      if (q === "expired") return route.fulfill({ status: 401, json: {} });
      if (q === "denied") return route.fulfill({ status: 403, json: {} });
      if (q === "retry" && failSearch) {
        failSearch = false;
        return route.fulfill({
          status: 503,
          json: { detail: "Choices unavailable" },
        });
      }
      const rows =
        q === "late"
          ? [choices[kind][0]]
          : choices[kind].filter((row) =>
              row.data.name.toLowerCase().includes(q.toLowerCase()),
            );
      await route.fulfill({
        json: {
          items: rows.slice(offset, offset + limit),
          offset,
          limit,
          total: rows.length,
          as_of: "2026-10-01T00:00:00Z",
        },
      });
      if (q === "late") lateDelivered = true;
    },
  );

  const out = "artifacts/local/p08-picker";
  mkdirSync(out, { recursive: true });
  await page.goto("/");
  const homeScope = page.getByRole("combobox", {
    name: "Portfolio scope",
    exact: true,
  });
  await expect(homeScope.locator("option")).toHaveCount(101, {
    timeout: 15000,
  });
  const finder = page.getByRole("button", { name: "Find more portfolios" });
  if ((await finder.count()) === 0) {
    for (const [width, height] of [
      [360, 800],
      [1440, 940],
    ]) {
      await page.setViewportSize({ width, height });
      await page.screenshot({ path: out + "/before-home-" + width + ".png" });
    }
  }
  await homeScope.selectOption(defaultPortfolio.id);
  await expect(homeScope).toHaveValue(defaultPortfolio.id);
  await homeScope.selectOption("");
  await expect(finder).toBeVisible();
  await finder.press("Enter");
  const search = page.getByRole("searchbox", { name: "Search portfolios" });
  const panel = page.getByRole("region", { name: "Find more portfolios" });
  await expect(search).toBeFocused();
  await expect(panel.getByRole("status")).toHaveText("1–25 of 101");
  await expect(
    panel.getByRole("button", { name: /^Duplicate choice \(/ }),
  ).toHaveCount(2);
  for (const range of ["26–50", "51–75", "76–100", "101–101"]) {
    await panel.getByRole("button", { name: "Next", exact: true }).click();
    await expect(panel.getByRole("status")).toHaveText(range + " of 101");
  }
  await expect(
    panel.getByRole("button", { name: "Next", exact: true }),
  ).toBeDisabled();
  await panel.getByRole("button", { name: "Previous", exact: true }).click();
  await expect(panel.getByRole("status")).toHaveText("76–100 of 101");
  await panel.getByRole("button", { name: "Next", exact: true }).click();
  await expect(panel.getByRole("status")).toHaveText("101–101 of 101");
  await panel
    .getByRole("button", { name: portfolio.data.name, exact: true })
    .click();
  await expect(homeScope).toHaveValue(portfolio.id);
  await expect(finder).toBeFocused();
  await expect(homeScope.locator("option:checked")).toHaveText(
    portfolio.data.name,
  );
  await expect(finder).toBeVisible();
  await finder.press("Enter");
  await expect(
    panel.getByText("Current choice: " + portfolio.data.name),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Open command center" }),
  ).toHaveAttribute("href", new RegExp("portfolio=" + portfolio.id));
  await expect
    .poll(() =>
      snapshots.some(
        (value) =>
          new URLSearchParams(value).get("portfolio_id") === portfolio.id,
      ),
    )
    .toBe(true);
  await expect(
    page.locator(".overview-metrics").getByRole("button").first(),
  ).toBeEnabled();
  for (const theme of ["light", "dark"] as const) {
    await setTheme(page, theme);
    for (const [width, height] of [
      [320, 800],
      [360, 800],
      [768, 1000],
      [1040, 900],
      [1440, 940],
    ]) {
      await page.setViewportSize({ width, height });
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width + 1);
      await search.evaluate((element) =>
        element.scrollIntoView({ block: "center" }),
      );
      if ([360, 768, 1440].includes(width))
        await page.screenshot({
          path: out + "/home-" + theme + "-" + width + ".png",
        });
    }
    const axe = await new AxeBuilder({ page })
      .include(".overview-filters")
      .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
      .analyze();
    expect(axe.violations).toEqual([]);
  }
  await page.route("**/api/v1/auth/refresh", (route) =>
    route.fulfill({ status: 401, json: {} }),
  );
  await search.fill("expired");
  await expect(panel.getByRole("alert")).toContainText("session expired");
  await page.unroute("**/api/v1/auth/refresh");
  const initialSnapshots = snapshots.length;
  await search.fill("late");
  await expect
    .poll(
      () => observed.filter((item) => item === "portfolios late 0 25").length,
    )
    .toBe(1);
  await expect(panel.getByRole("status")).toHaveText("Loading choices…");
  await search.fill("retry");
  await expect(panel.getByRole("alert")).toBeVisible();
  await panel.getByRole("button", { name: "Retry search" }).click();
  await expect(panel.getByRole("status")).toHaveText(
    "No permitted choices match.",
  );
  await search.fill("denied");
  await expect(panel.getByRole("alert")).toContainText(
    "do not have permission",
  );
  await panel
    .getByRole("button", { name: "Clear search", exact: true })
    .click();
  await expect(panel.getByRole("status")).toHaveText("1–25 of 101");
  await search.fill("%_");
  await expect(
    panel.getByRole("button", { name: portfolio.data.name, exact: true }),
  ).toBeVisible();
  releaseLate();
  await expect.poll(() => lateDelivered).toBe(true);
  await expect(
    panel.getByRole("button", { name: /^Duplicate choice/ }),
  ).toHaveCount(0);
  await expect(homeScope).toHaveValue(portfolio.id);
  expect(snapshots.length).toBe(initialSnapshots);
  await search.press("Escape");
  await expect(finder).toBeFocused();
  await expect(search).toHaveCount(0);
  await page.getByRole("link", { name: "Open command center" }).click();
  const cmdScope = page.getByRole("combobox", {
    name: "Portfolio",
    exact: true,
  });
  await expect(cmdScope.locator("option:checked")).toHaveText(
    portfolio.data.name,
  );
  const interval = await page.getByLabel("From date").inputValue();
  await page.getByRole("button", { name: "Find more portfolios" }).click();
  await page.getByRole("searchbox", { name: "Search portfolios" }).fill("%_");
  await page
    .getByRole("button", { name: portfolio.data.name, exact: true })
    .click();
  await expect(page.getByLabel("From date")).toHaveValue(interval);
  const viewFinder = page.getByRole("button", {
    name: "Find more saved views",
  });
  await viewFinder.click();
  const viewPanel = page.getByRole("region", { name: "Find more saved views" });
  await expect(viewPanel.getByRole("status")).toHaveText("1–25 of 201");
  const viewSearch = page.getByRole("searchbox", {
    name: "Search saved views",
  });
  await viewSearch.fill("%_");
  await page
    .getByRole("button", { name: saved.data.name, exact: true })
    .click();
  const viewSelect = page.getByRole("combobox", {
    name: "Personal saved view",
  });
  await expect(viewSelect).toHaveValue(saved.id);
  await expect(page.getByLabel("From date")).toHaveValue("2026-09-01");
  await expect(page.getByLabel("To date (excluded)")).toHaveValue("2026-10-01");
  await expect(
    page.getByRole("button", { name: "Risk", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Refresh", exact: true }).click();
  await expect(viewSelect.locator("option:checked")).toHaveText(
    saved.data.name,
  );
  const patch = page.waitForRequest(
    (request) =>
      request.method() === "PATCH" &&
      request.url().endsWith("/saved_views/" + saved.id),
  );
  await page.getByRole("button", { name: "Remove view" }).click();
  expect((await patch).headers()["if-match"]).toBe(String(saved.revision));
  await expect(page.getByText("Saved view removed.")).toBeVisible();
  expect(mutations).toEqual(["PATCH /api/v1/delivery/saved_views/" + saved.id]);
  await viewFinder.click();
  for (const theme of ["light", "dark"] as const) {
    await setTheme(page, theme);
    for (const [width, height] of [
      [320, 800],
      [360, 800],
      [768, 1000],
      [1040, 900],
      [1440, 940],
    ]) {
      await page.setViewportSize({ width, height });
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width + 1);
      await viewSearch.evaluate((element) =>
        element.scrollIntoView({ block: "center" }),
      );
      if ([360, 768, 1440].includes(width))
        await page.screenshot({
          path: out + "/command-" + theme + "-" + width + ".png",
        });
    }
    const axe = await new AxeBuilder({ page })
      .include(".command-filters")
      .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
      .analyze();
    expect(axe.violations).toEqual([]);
  }
  await org.selectOption(f.viewer_org, { timeout: 5000 });
  await expect(viewSearch).toHaveCount(0);
  await expect(page.getByText(saved.data.name, { exact: true })).toHaveCount(0);
  expect(pageErrors).toEqual([]);
  expect(
    observed
      .filter((entry) => entry.endsWith(" 100"))
      .every((entry) => entry.endsWith("  0 100")),
  ).toBe(true);
  expect(
    observed.every((entry) => entry.endsWith(" 100") || entry.endsWith(" 25")),
  ).toBe(true);
  writeFileSync(
    join(out, "network.txt"),
    observed.join("\n") + "\n" + mutations.join("\n"),
  );
});
