import { test, expect } from "./test";
import AxeBuilder from "@axe-core/playwright";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { components } from "@ppm/contracts/schema";
import { completeGuides } from "./test";

test("CSV preview, durable sync, live progress, repeat effects and revoked scope", async ({
  page,
}) => {
  test.setTimeout(180000);
  page.setDefaultTimeout(20000);
  test.skip(!process.env.PPM_IDENTITY_FIXTURE, "Use isolated browser runner");
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const fixture = JSON.parse(
    readFileSync(process.env.PPM_IDENTITY_FIXTURE!, "utf8"),
  );
  await page.goto("/login");
  await page
    .getByLabel("Email address", { exact: true })
    .fill(fixture.integration_email);
  await page.getByLabel("Password", { exact: true }).fill(fixture.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page
    .getByRole("combobox", { name: "Organization", exact: true })
    .selectOption(fixture.integration_org);
  await expect(
    page.getByRole("heading", { name: "Organization members" }),
  ).toBeVisible();
  const csrf = (await page.context().cookies()).find(
    (cookie) => cookie.name === "ppm_csrf",
  )!.value;
  const headers = {
    origin: process.env.PPM_WEB_URL!,
    "x-csrf-token": csrf,
    "x-organization-id": fixture.integration_org,
    "idempotency-key": crypto.randomUUID(),
  };
  async function create(kind: string, values: Record<string, unknown>) {
    const response = await page.request.post(`/api/v1/delivery/${kind}`, {
      headers: { ...headers, "idempotency-key": crypto.randomUUID() },
      data: { kind, name: kind, ...values },
    });
    expect(response.status(), await response.text()).toBe(201);
    return response.json();
  }
  await create("settings", { timezone: "Asia/Kolkata", currency: "INR" });
  const portfolio = await create("portfolios", {
    name: "Sprint 08 fixture portfolio",
  });
  const project = await create("projects", {
    name: "Sprint 08 import project",
    portfolio_id: portfolio.id,
    currency: "INR",
  });
  await page.goto("/integrations");
  await expect(
    page.getByRole("heading", { name: "Integrations & job activity" }),
  ).toBeVisible();
  await expect(
    page.getByText("No connections in your current scope."),
  ).toBeVisible();
  await page
    .getByLabel("Connection name", { exact: true })
    .fill("CSV browser fixture");
  await page
    .getByRole("combobox", { name: "Project", exact: true })
    .selectOption(project.id);
  const mapping = page.getByRole("textbox", {
    name: "Field mapping (target to source path)",
    exact: true,
  });
  const validMapping = await mapping.inputValue();
  await mapping.fill(
    JSON.stringify({
      external_id: "id",
      name: "id.title",
      source_updated_at: "updated_at",
    }),
  );
  const rejected = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/v1/integrations") &&
      response.request().method() === "POST",
  );
  await page
    .getByRole("button", { name: "Create connection", exact: true })
    .click();
  expect((await rejected).status()).toBe(422);
  await expect(
    page.getByRole("alert").filter({ hasText: "Request validation failed" }),
  ).toBeVisible();
  await expect(
    page.getByText("No connections in your current scope."),
  ).toBeVisible();
  await mapping.fill(validMapping);
  await page
    .getByRole("button", { name: "Create connection", exact: true })
    .click();
  await expect(
    page.getByRole("status").filter({ hasText: "Connection created" }),
  ).toBeVisible();
  const csv =
    "id,name,updated_at,status\n1,Imported release work,2026-10-09T00:00:00Z,backlog\n2,Invalid fixture row,2026-10-09T00:00:00Z,invalid";
  await page
    .getByRole("textbox", { name: "CSV source", exact: true })
    .fill(csv);
  const dashboard = await page.context().newPage();
  let snapshots = 0;
  dashboard.on("response", (response) => {
    if (response.url().includes("/command/snapshot") && response.ok())
      snapshots++;
  });
  await dashboard.goto("/command-center");
  await expect.poll(() => snapshots).toBeGreaterThan(0);
  const beforeSync = snapshots;
  await page.getByRole("button", { name: "Preview import" }).click();
  await expect(
    page.getByText("1 valid rows · 1 validation errors"),
  ).toBeVisible();
  await page.getByRole("button", { name: "Start sync" }).click();
  await expect(
    page.getByText("Processing finished", { exact: true }),
  ).toBeVisible({ timeout: 60000 });
  await expect(
    page.getByRole("region", { name: "Job progress" }),
  ).toContainText("partially succeeded");
  await expect(
    page.getByRole("list", { name: "Processing stages" }),
  ).toContainText("degraded");
  await expect
    .poll(() => snapshots, { timeout: 15000 })
    .toBeGreaterThan(beforeSync);
  await dashboard.close();
  const listing = await (
    await page.request.get("/api/v1/integrations/activity/jobs")
  ).json();
  const first = listing[0];
  const resumed = await page.request.get(
    `/api/v1/integrations/activity/jobs/${first.id}/events`,
    { headers: { "last-event-id": "1" } },
  );
  expect(resumed.status()).toBe(200);
  expect(await resumed.text()).not.toContain("id: 1\n");
  const repeated = await page.request.post(
    `/api/v1/integrations/${first.integration_id}/sync`,
    {
      headers: { ...headers, "idempotency-key": crypto.randomUUID() },
      data: { csv_text: csv },
    },
  );
  expect(repeated.status()).toBe(202);
  const repeatedId = (await repeated.json()).id;
  await expect
    .poll(
      async () =>
        (
          await (
            await page.request.get(
              `/api/v1/integrations/activity/jobs/${repeatedId}`,
            )
          ).json()
        ).status,
      { timeout: 60000 },
    )
    .toBe("partially_succeeded");
  const work = await (
    await page.request.get("/api/v1/delivery/work_items")
  ).json();
  expect(
    work.items.filter(
      (item: { data: { name: string } }) =>
        item.data.name === "Imported release work",
    ),
  ).toHaveLength(1);
  const sources = await (
    await page.request.get(
      `/api/v1/integrations/${first.integration_id}/sources`,
    )
  ).json();
  expect(sources).toHaveLength(1);
  expect(sources[0].source_updated_at).toContain("2026-10-09");
  for (const width of [1440, 768, 360]) {
    await page.setViewportSize({ width, height: 1000 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    const axe = await new AxeBuilder({ page }).analyze();
    expect(
      axe.violations.filter((violation) =>
        ["serious", "critical"].includes(violation.impact || ""),
      ),
    ).toEqual([]);
    await page.screenshot({
      path: `docs/verification/sprint-08-${width}.png`,
      fullPage: true,
    });
  }
  await page.getByLabel("Connection name", { exact: true }).focus();
  await page.keyboard.press("Tab");
  await expect(
    page.getByLabel("Source namespace", { exact: true }),
  ).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(
    page.getByRole("searchbox", { name: "Find project", exact: true }),
  ).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(
    page.getByRole("combobox", { name: "Project", exact: true }),
  ).toBeFocused();
  await page
    .getByRole("combobox", { name: "Organization", exact: true })
    .selectOption(fixture.viewer_org);
  await expect(
    page.getByText("No connections in your current scope."),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Create connection", exact: true }),
  ).toHaveCount(0);
  expect(
    (
      await page.request.get(
        `/api/v1/integrations/activity/jobs/${first.id}/events`,
      )
    ).status(),
  ).toBe(404);
  expect(errors).toEqual([]);
});

test("P21 sync summaries, CSV/GitHub/Jira/hidden/deleted/ML scoping, per-page position, deduplicated row issues, preview separation, Axe and native 200 percent zoom", async ({
  page,
  browser,
}) => {
  test.setTimeout(240000);
  page.setDefaultTimeout(20000);
  test.skip(!process.env.PPM_IDENTITY_FIXTURE, "Use isolated browser runner");
  type S = components["schemas"];
  const f = JSON.parse(readFileSync(process.env.PPM_IDENTITY_FIXTURE!, "utf8"));
  const outDir = join("artifacts", "local", "p21-integrations");
  mkdirSync(outDir, { recursive: true });
  const isDefectBaseline = process.env.P21_DEFECT_BASELINE === "1";
  const reqLog: string[] = [];
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));

  const projCsv = "21212121-1111-4111-8111-000000000001";
  const projGh = "21212121-1111-4111-8111-000000000002";
  const projJira = "21212121-1111-4111-8111-000000000003";
  const hiddenInt = "21212121-2222-4222-8222-000000000099";
  const mlRunId = "21212121-3333-4333-8333-000000000001";
  const intCsv = "21212121-2222-4222-8222-000000000001";
  const intGh = "21212121-2222-4222-8222-000000000002";
  const intJira = "21212121-2222-4222-8222-000000000003";

  const jobJira = "21212121-4444-4444-8444-000000000001";
  const jobGh = "21212121-4444-4444-8444-000000000002";
  const jobCsv = "21212121-4444-4444-8444-000000000003";
  const jobRunning = "21212121-4444-4444-8444-000000000004";
  const jobHidden = "21212121-4444-4444-8444-000000000005";
  const jobNull = "21212121-4444-4444-8444-000000000006";
  const jobMl = "21212121-4444-4444-8444-000000000007";

  const integrations: S["IntegrationView"][] = [
    {
      id: intCsv,
      revision: 1,
      enabled: true,
      cursor: "2026-12-20T09:00:00Z",
      updated_at: "2026-12-20T09:00:00Z",
      config: {
        name: "CSV Backlog Upload",
        provider: "csv",
        source_namespace: "manual-csv",
        mode: "fixture",
        project_id: projCsv,
        resource: "",
        jira_project: "",
        entity: "issues",
        board_id: null,
        team_id: null,
        secret_ref: "",
        webhook_secret_ref: "",
        mapping: {
          external_id: "id",
          name: "name",
          source_updated_at: "updated_at",
          status: "status",
        },
        status_map: {},
      },
    },
    {
      id: intGh,
      revision: 2,
      enabled: true,
      cursor: "2026-12-20T10:00:00Z",
      updated_at: "2026-12-20T10:00:00Z",
      config: {
        name: "GitHub Issues Mirror",
        provider: "github",
        source_namespace: "org-gh",
        mode: "fixture",
        project_id: projGh,
        resource: "example/ppm",
        jira_project: "",
        entity: "issues",
        board_id: null,
        team_id: null,
        secret_ref: "",
        webhook_secret_ref: "",
        mapping: {
          external_id: "number",
          name: "title",
          source_updated_at: "updated_at",
          status: "state",
        },
        status_map: { open: "backlog", closed: "done" },
      },
    },
    {
      id: intJira,
      revision: 3,
      enabled: true,
      cursor: null,
      updated_at: "2026-12-20T11:00:00Z",
      config: {
        name: "Jira Sprint Board",
        provider: "jira",
        source_namespace: "org-jira",
        mode: "fixture",
        project_id: projJira,
        resource: "acme.atlassian.net",
        jira_project: "PPM",
        entity: "issues",
        board_id: null,
        team_id: null,
        secret_ref: "",
        webhook_secret_ref: "",
        mapping: {
          external_id: "id",
          name: "fields.summary",
          source_updated_at: "fields.updated",
          status: "fields.status.name",
        },
        status_map: { "To Do": "backlog", Done: "done" },
      },
    },
  ];

  // Final authorized imports: Jira (10 accepted), GitHub (20 accepted), CSV (5 accepted) => 35 accepted.
  // Excluded from final Accepted sum: Running (99 accepted), Hidden (77), Null (44), ML (12).
  // Distinct located row issues (job, page, row): Jira (1,3) [duplicated twice!], Jira (2,3) => 2 distinct located.
  // Unlocated errors: ATTEMPTS_EXHAUSTED on Jira + raw HTML/token-bearing error on Jira => 2 unlocated.
  const jobs: S["JobView"][] = [
    {
      id: jobJira,
      integration_id: intJira,
      ml_run_id: null,
      status: "partially_succeeded",
      attempt: 2,
      position: 2,
      accepted: 10,
      errors: [
        { page: 1, row: 3, code: "INVALID_SOURCE_ROW" },
        { page: 1, row: 3, code: "LOCAL_REVISION_CONFLICT" },
        { page: 2, row: 3, code: "INVALID_SOURCE_ROW" },
        { code: "ATTEMPTS_EXHAUSTED" },
        { code: "<img src=x onerror=alert(1)> Bearer ghp_secret123456" },
      ],
      cancel_requested: false,
      heartbeat_at: "2026-12-20T11:05:00Z",
      created_at: "2026-12-20T11:00:00Z",
      updated_at: "2026-12-20T11:06:00Z",
      sequence: 3,
    },
    {
      id: jobGh,
      integration_id: intGh,
      ml_run_id: null,
      status: "succeeded",
      attempt: 1,
      position: 2,
      accepted: 20,
      errors: [],
      cancel_requested: false,
      heartbeat_at: "2026-12-20T10:05:00Z",
      created_at: "2026-12-20T10:00:00Z",
      updated_at: "2026-12-20T10:05:00Z",
      sequence: 2,
    },
    {
      id: jobCsv,
      integration_id: intCsv,
      ml_run_id: null,
      status: "succeeded",
      attempt: 1,
      position: 5,
      accepted: 5,
      errors: [],
      cancel_requested: false,
      heartbeat_at: "2026-12-20T09:05:00Z",
      created_at: "2026-12-20T09:00:00Z",
      updated_at: "2026-12-20T09:05:00Z",
      sequence: 2,
    },
    {
      id: jobRunning,
      integration_id: intCsv,
      ml_run_id: null,
      status: "running",
      attempt: 1,
      position: 1,
      accepted: 99,
      errors: [],
      cancel_requested: false,
      heartbeat_at: "2026-12-20T11:10:00Z",
      created_at: "2026-12-20T11:09:00Z",
      updated_at: "2026-12-20T11:10:00Z",
      sequence: 1,
    },
    {
      id: jobHidden,
      integration_id: hiddenInt,
      ml_run_id: null,
      status: "failed",
      attempt: 1,
      position: 0,
      accepted: 77,
      errors: [{ page: 1, row: 1, code: "CONNECTOR_REQUEST_FAILED" }],
      cancel_requested: false,
      heartbeat_at: null,
      created_at: "2026-12-20T08:00:00Z",
      updated_at: "2026-12-20T08:01:00Z",
      sequence: 1,
    },
    {
      id: jobNull,
      integration_id: null,
      ml_run_id: null,
      status: "cancelled",
      attempt: 1,
      position: 0,
      accepted: 44,
      errors: [],
      cancel_requested: true,
      heartbeat_at: null,
      created_at: "2026-12-20T07:00:00Z",
      updated_at: "2026-12-20T07:01:00Z",
      sequence: 1,
    },
    {
      id: jobMl,
      integration_id: null,
      ml_run_id: mlRunId,
      status: "succeeded",
      attempt: 1,
      position: 0,
      accepted: 12,
      errors: [],
      cancel_requested: false,
      heartbeat_at: null,
      created_at: "2026-12-20T06:00:00Z",
      updated_at: "2026-12-20T06:01:00Z",
      sequence: 1,
    },
  ];

  let syncPostCount = 0;
  let previewPostCount = 0;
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

  await page.route("**/api/v1/delivery/projects?*", async (route) => {
    await route.fulfill({
      json: {
        items: [
          {
            id: projCsv,
            organization_id: f.command_org,
            revision: 1,
            created_at: "2026-10-01T00:00:00Z",
            updated_at: "2026-10-01T00:00:00Z",
            data: {
              kind: "projects",
              name: "Cedar fulfillment",
              archived: false,
              portfolio_id: projCsv,
              currency: "INR",
              status: "active",
              ledger_complete: true,
              start_date: "2026-10-01",
              target_end_date: "2027-03-31",
              reported_health: "Green",
              description: "",
            },
          },
          {
            id: projGh,
            organization_id: f.command_org,
            revision: 1,
            created_at: "2026-10-01T00:00:00Z",
            updated_at: "2026-10-01T00:00:00Z",
            data: {
              kind: "projects",
              name: "Atlas rollout",
              archived: false,
              portfolio_id: projGh,
              currency: "INR",
              status: "active",
              ledger_complete: true,
              start_date: "2026-10-01",
              target_end_date: "2027-03-31",
              reported_health: "Green",
              description: "",
            },
          },
          {
            id: projJira,
            organization_id: f.command_org,
            revision: 1,
            created_at: "2026-10-01T00:00:00Z",
            updated_at: "2026-10-01T00:00:00Z",
            data: {
              kind: "projects",
              name: "Harbor payments",
              archived: false,
              portfolio_id: projJira,
              currency: "INR",
              status: "active",
              ledger_complete: true,
              start_date: "2026-10-01",
              target_end_date: "2027-03-31",
              reported_health: "Amber",
              description: "",
            },
          },
        ],
        total: 3,
        offset: 0,
        limit: 100,
        as_of: "2026-12-20T11:00:00Z",
      },
    });
  });
  await page.route("**/api/v1/integrations", async (route) => {
    if (route.request().method() === "GET") {
      reqLog.push("GET /api/v1/integrations");
      await route.fulfill({ json: integrations });
      return;
    }
    await route.abort();
  });
  await page.route("**/api/v1/integrations/activity/jobs", async (route) => {
    reqLog.push("GET /api/v1/integrations/activity/jobs");
    await route.fulfill({ json: jobs });
  });
  await page.route(
    "**/api/v1/integrations/activity/jobs/*/events",
    async (route) => {
      const id = route.request().url().split("/").at(-2);
      reqLog.push(
        `GET /api/v1/integrations/activity/jobs/${id?.slice(0, 8)}/events`,
      );
      await route.fulfill({
        status: 200,
        contentType: "text/event-stream",
        body:
          `id: 1\nevent: stage\ndata: ${JSON.stringify({ id: "21212121-5555-4555-8555-000000000001", sequence: 1, stage: "validating_sources", occurred_at: "2026-12-20T11:00:05Z" })}\n\n` +
          `id: 2\nevent: stage\ndata: ${JSON.stringify({ id: "21212121-5555-4555-8555-000000000002", sequence: 2, stage: "source_processed", occurred_at: "2026-12-20T11:03:00Z" })}\n\n` +
          `id: 3\nevent: stage\ndata: ${JSON.stringify({ id: "21212121-5555-4555-8555-000000000003", sequence: 3, stage: "degraded", occurred_at: "2026-12-20T11:06:00Z" })}\n\n`,
      });
    },
  );
  await page.route("**/api/v1/integrations/activity/jobs/*", async (route) => {
    const url = route.request().url();
    if (url.endsWith("/events") || url.endsWith("/cancel")) {
      await route.fallback();
      return;
    }
    const id = url.split("/").pop();
    const match = jobs.find((j) => j.id === id) ?? jobs[0];
    reqLog.push(`GET /api/v1/integrations/activity/jobs/${id?.slice(0, 8)}`);
    await route.fulfill({ json: match });
  });
  await page.route("**/api/v1/integrations/*/authority", (route) =>
    route.fulfill({ json: null }),
  );
  await page.route("**/api/v1/integrations/*/conflicts", (route) =>
    route.fulfill({ json: [] }),
  );
  await page.route("**/api/v1/integrations/*/preview", async (route) => {
    previewPostCount += 1;
    reqLog.push("POST /api/v1/integrations/{id}/preview");
    await route.fulfill({
      json: {
        valid: 11,
        errors: [
          { row: 1, code: "PREVIEW_ONLY_CODE" },
          { row: 2, code: "PREVIEW_ONLY_CODE" },
        ],
        examples: [{ external_id: "x-1", source_updated_at: null, data: {} }],
      } satisfies S["Preview"],
    });
  });
  await page.route("**/api/v1/integrations/*/sync", async (route) => {
    syncPostCount += 1;
    reqLog.push("UNEXPECTED POST /sync");
    await route.abort();
  });

  await page.setViewportSize({ width: 1440, height: 940 });
  await page.goto("/integrations");
  await expect(
    page.getByRole("heading", {
      name: "Integrations & job activity",
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    page.getByRole("combobox", { name: "Connection", exact: true }),
  ).toContainText("Jira Sprint Board");

  if (isDefectBaseline) {
    for (const color of ["light", "dark"] as const) {
      await page.evaluate((value) => {
        document.documentElement.dataset.theme = value;
        localStorage.setItem("ppm-theme", value);
      }, color);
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
    await expect(
      page.getByRole("region", { name: "Sync summaries", exact: true }),
      "Expected Sync summaries KPI strip (Sources, Rows checked, Accepted, Needs review)",
    ).toBeVisible();
    await expect(
      page.getByRole("region", { name: "Sync history table", exact: true }),
      "Expected accessible Sync history table",
    ).toBeVisible();
  }

  // 1) Four truthful summary cards
  const summaries = page.getByRole("region", {
    name: "Sync summaries",
    exact: true,
  });
  await expect(summaries).toContainText("Sources");
  await expect(summaries).toContainText("Rows checked");
  await expect(summaries).toContainText("Not reported");
  const acceptedCard = summaries
    .locator("article")
    .filter({ hasText: "Accepted" });
  await expect(acceptedCard).toContainText("35");
  await expect(acceptedCard).not.toContainText("99");
  await expect(acceptedCard).not.toContainText("77");
  await expect(acceptedCard).not.toContainText("44");
  await expect(acceptedCard).not.toContainText("12");
  await expect(summaries).toContainText("Needs review");
  await expect(summaries).toContainText("2");
  await expect(summaries).toContainText("2 unlocated");
  await expect(page.locator("main")).not.toContainText(/azure devops/i);

  // 2) Accessible Sync history table covers CSV/GitHub/Jira/hidden/deleted/null/ML
  const tableRegion = page.getByRole("region", {
    name: "Sync history table",
    exact: true,
  });
  await expect(tableRegion).toContainText("Jira Sprint Board");
  await expect(tableRegion).toContainText("Harbor payments");
  await expect(tableRegion).toContainText("GitHub Issues Mirror");
  await expect(tableRegion).toContainText("CSV Backlog Upload");
  await expect(tableRegion).toContainText("Unavailable or deleted connector");
  await expect(tableRegion).toContainText("System / unlinked job");
  await expect(tableRegion).toContainText("ML training job");

  // 3) Inspect Jira job -> deduplicated row issues + sanitized unlocated + no raw HTML/secret echo
  const jiraRow = tableRegion
    .locator("tbody tr")
    .filter({ hasText: "Jira Sprint Board" })
    .first();
  await jiraRow.getByRole("button", { name: "Inspect" }).click();
  const detail = page.getByRole("region", {
    name: "Job progress",
    exact: true,
  });
  await expect(detail).toContainText("partially succeeded");
  await expect(detail).toContainText("attempt 2");
  await expect(detail).toContainText(
    "2 distinct located rows (3 total entries)",
  );
  await expect(detail).toContainText("Page 1, row 3");
  await expect(detail).toContainText("Page 2, row 3");
  await expect(detail).toContainText("ATTEMPTS_EXHAUSTED");
  await expect(detail).not.toContainText("ghp_secret123456");
  expect(await detail.locator("img").count()).toBe(0);
  await expect(
    page.getByRole("list", { name: "Processing stages", exact: true }),
  ).toContainText("degraded");
  expect(syncPostCount).toBe(0);

  // 4) Preview stays separate from committed KPIs
  await page
    .getByRole("combobox", { name: "Connection", exact: true })
    .selectOption(intCsv);
  await page
    .getByRole("button", { name: "Preview import", exact: true })
    .click();
  await expect(
    page.getByText("11 valid rows · 2 validation errors"),
  ).toBeVisible();
  expect(previewPostCount).toBe(1);
  expect(syncPostCount).toBe(0);
  await expect(summaries).toContainText("35");
  await expect(summaries).toContainText("2");

  // 5) Paired light/dark matrix across 320, 360, 720, 768, 1040, 1440 + Axe
  for (const color of ["light", "dark"] as const) {
    await page.evaluate((value) => {
      document.documentElement.dataset.theme = value;
      localStorage.setItem("ppm-theme", value);
    }, color);
    for (const width of [320, 360, 720, 768, 1040, 1440] as const) {
      await page.setViewportSize({ width, height: width <= 360 ? 800 : 940 });
      const overflow = await page.evaluate(
        () =>
          document.documentElement.scrollWidth -
          document.documentElement.clientWidth,
      );
      expect(overflow, `Overflow ${color} ${width}`).toBeLessThanOrEqual(1);
      await page.screenshot({ path: join(outDir, `${color}-${width}.png`) });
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

  // 6) Native 200% zoom via disposable MV3 extension
  const origin = process.env.PPM_WEB_URL!;
  const extensionPath = join(process.cwd(), outDir, "zoom-ext");
  mkdirSync(extensionPath, { recursive: true });
  writeFileSync(
    join(extensionPath, "manifest.json"),
    JSON.stringify({
      name: "Disposable integrations zoom check",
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
    await zpage.route("**/api/v1/integrations", (r) =>
      r.fulfill({ json: integrations }),
    );
    await zpage.route("**/api/v1/integrations/activity/jobs", (r) =>
      r.fulfill({ json: jobs }),
    );
    await zpage.route("**/api/v1/integrations/activity/jobs/*/events", (r) =>
      r.fulfill({
        status: 200,
        contentType: "text/event-stream",
        body: ": heartbeat\n\n",
      }),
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
    await zpage.goto("/integrations");
    await expect.poll(() => zpage.evaluate(() => window.innerWidth)).toBe(720);
    await expect(
      zpage.getByRole("region", { name: "Sync summaries", exact: true }),
    ).toBeVisible();
    for (const color of ["light", "dark"] as const) {
      await zpage.evaluate((value) => {
        document.documentElement.dataset.theme = value;
        localStorage.setItem("ppm-theme", value);
      }, color);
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
  writeFileSync(join(outDir, "requests.txt"), reqLog.join("\n") + "\n");
});

test("P21 A-to-B late snapshot guard, duplicate SSE dedupe, reconnect, resync_required, access_revoked, cancel conflict and org switch", async ({
  page,
}) => {
  test.setTimeout(180000);
  page.setDefaultTimeout(20000);
  test.skip(!process.env.PPM_IDENTITY_FIXTURE, "Use isolated browser runner");
  type S = components["schemas"];
  const f = JSON.parse(readFileSync(process.env.PPM_IDENTITY_FIXTURE!, "utf8"));
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));

  const intA = "21212121-aaaa-4aaa-8aaa-000000000001";
  const projA = "21212121-aaaa-4aaa-8aaa-000000000010";
  const jobA = "21212121-bbbb-4bbb-8bbb-000000000001";
  const jobB = "21212121-bbbb-4bbb-8bbb-000000000002";
  const jobUnknown = "21212121-bbbb-4bbb-8bbb-000000000003";

  const integration: S["IntegrationView"] = {
    id: intA,
    revision: 1,
    enabled: true,
    cursor: null,
    updated_at: "2026-12-20T12:00:00Z",
    config: {
      name: "CSV Stream Fixture",
      provider: "csv",
      source_namespace: "stream-ns",
      mode: "fixture",
      project_id: projA,
      resource: "",
      jira_project: "",
      entity: "issues",
      board_id: null,
      team_id: null,
      secret_ref: "",
      webhook_secret_ref: "",
      mapping: {
        external_id: "id",
        name: "name",
        source_updated_at: "updated_at",
        status: "status",
      },
      status_map: {},
    },
  };

  const jobs: S["JobView"][] = [
    {
      id: jobA,
      integration_id: intA,
      ml_run_id: null,
      status: "running",
      attempt: 1,
      position: 0,
      accepted: 1,
      errors: [{ page: 1, row: 1, code: "STALE_JOB_A_TOKEN" }],
      cancel_requested: false,
      heartbeat_at: "2026-12-20T12:00:00Z",
      created_at: "2026-12-20T12:00:00Z",
      updated_at: "2026-12-20T12:00:00Z",
      sequence: 1,
    },
    {
      id: jobB,
      integration_id: intA,
      ml_run_id: null,
      status: "running",
      attempt: 1,
      position: 0,
      accepted: 4,
      errors: [],
      cancel_requested: false,
      heartbeat_at: "2026-12-20T12:05:00Z",
      created_at: "2026-12-20T12:05:00Z",
      updated_at: "2026-12-20T12:05:00Z",
      sequence: 2,
    },
    {
      id: jobUnknown,
      integration_id: intA,
      ml_run_id: null,
      status: "awaiting_manual_check",
      attempt: 3,
      position: 0,
      accepted: 0,
      errors: [],
      cancel_requested: false,
      heartbeat_at: null,
      created_at: "2026-12-20T12:02:00Z",
      updated_at: "2026-12-20T12:02:00Z",
      sequence: 1,
    },
  ];

  const gateA = { release: null as (() => void) | null };
  let bEventCalls = 0;
  let aEventCalls = 0;
  const lastEventIds: string[] = [];
  let cancelCalls = 0;
  let cancelMode: "conflict" | "ok" = "conflict";
  let orgSwitched = false;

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

  await page.route("**/api/v1/integrations", (r) =>
    r.fulfill({ json: orgSwitched ? [] : [integration] }),
  );
  await page.route("**/api/v1/integrations/activity/jobs", (r) =>
    r.fulfill({ json: orgSwitched ? [] : jobs }),
  );
  await page.route(
    "**/api/v1/integrations/activity/jobs/*/cancel",
    async (r) => {
      cancelCalls += 1;
      if (cancelMode === "conflict") {
        await r.fulfill({
          status: 412,
          json: {
            error: { message: "Job state changed; refresh before cancelling." },
          },
        });
        return;
      }
      await r.fulfill({
        json: { ...jobs[1], cancel_requested: true, status: "cancelled" },
      });
    },
  );
  await page.route(
    "**/api/v1/integrations/activity/jobs/*/events",
    async (r) => {
      const url = r.request().url();
      const hdr = r.request().headers()["last-event-id"] ?? "";
      lastEventIds.push(hdr);
      if (url.includes(jobA)) {
        aEventCalls += 1;
        await new Promise<void>((resolve) => {
          gateA.release = resolve;
        });
        await r.fulfill({
          status: 200,
          contentType: "text/event-stream",
          body: `id: 1\nevent: stage\ndata: ${JSON.stringify({ id: "s-a1", sequence: 1, stage: "stale_a_stage", occurred_at: "2026-12-20T12:00:05Z" })}\n\n`,
        });
        return;
      }
      if (url.includes(jobB)) {
        bEventCalls += 1;
        if (bEventCalls === 1) {
          // Duplicate seq 1 + seq 2 then close to trigger reconnect
          await r.fulfill({
            status: 200,
            contentType: "text/event-stream",
            body:
              `: heartbeat\n\n` +
              `id: 1\nevent: stage\ndata: ${JSON.stringify({ id: "21212121-cccc-4ccc-8ccc-000000000001", sequence: 1, stage: "validating_sources", occurred_at: "2026-12-20T12:05:05Z" })}\n\n` +
              `id: 1\nevent: stage\ndata: ${JSON.stringify({ id: "21212121-cccc-4ccc-8ccc-000000000001", sequence: 1, stage: "validating_sources", occurred_at: "2026-12-20T12:05:05Z" })}\n\n` +
              `id: 2\nevent: stage\ndata: ${JSON.stringify({ id: "21212121-cccc-4ccc-8ccc-000000000002", sequence: 2, stage: "source_processed", occurred_at: "2026-12-20T12:05:10Z" })}\n\n`,
          });
          return;
        }
        if (bEventCalls === 2) {
          // Trigger resync_required
          await r.fulfill({
            status: 200,
            contentType: "text/event-stream",
            body: `event: resync_required\ndata: {"reason":"cursor_not_retained"}\n\n`,
          });
          return;
        }
        // Finally trigger access_revoked -> clears detail and stops reconnecting
        await r.fulfill({
          status: 200,
          contentType: "text/event-stream",
          body: `event: access_revoked\ndata: {}\n\n`,
        });
        return;
      }
      await r.fulfill({
        status: 200,
        contentType: "text/event-stream",
        body: ": heartbeat\n\n",
      });
    },
  );
  await page.route("**/api/v1/integrations/activity/jobs/*", async (r) => {
    const url = r.request().url();
    if (url.endsWith("/events") || url.endsWith("/cancel")) {
      await r.fallback();
      return;
    }
    const id = url.split("/").pop();
    if (id === jobA) {
      await r.fulfill({ json: jobs[0] });
      return;
    }
    if (id === jobB) {
      await r.fulfill({ json: { ...jobs[1], sequence: 5 } });
      return;
    }
    await r.fulfill({ json: jobs[2] });
  });

  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/integrations");
  const tableRegion = page.getByRole("region", {
    name: "Sync history table",
    exact: true,
  });
  await expect(tableRegion).toContainText("awaiting manual check");

  // Select A then B quickly while A stream is delayed
  const rowA = tableRegion
    .locator("tbody tr")
    .filter({ hasText: "1 accepted" })
    .first();
  const rowB = tableRegion
    .locator("tbody tr")
    .filter({ hasText: "4 accepted" })
    .first();
  await rowA.getByRole("button", { name: "Inspect" }).click();
  await expect.poll(() => aEventCalls).toBe(1);
  await rowB.getByRole("button", { name: "Inspect" }).click();
  gateA.release?.();

  // Check duplicate seq 1 dedupe, reconnect Last-Event-ID: 2, resync_required, and access_revoked clearing detail
  await expect.poll(() => lastEventIds).toContain("2");
  await expect.poll(() => bEventCalls).toBeGreaterThanOrEqual(3);
  await expect(page.locator("main")).not.toContainText("STALE_JOB_A_TOKEN");
  await expect(page.locator("main")).not.toContainText("stale a stage");
  await expect(
    page.getByRole("status").filter({ hasText: /revoked/i }),
  ).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Job progress", exact: true }),
  ).toHaveCount(0);

  // Confirm reconnect stopped after access_revoked
  const callsAfterRevoke = bEventCalls;
  await page.waitForTimeout(2000);
  expect(bEventCalls).toBe(callsAfterRevoke);

  // Double-click cancel conflict + org switch clears protected state
  cancelMode = "conflict";
  await page.unroute("**/api/v1/integrations/activity/jobs/*/events");
  await page.route("**/api/v1/integrations/activity/jobs/*/events", (r) =>
    r.fulfill({
      status: 200,
      contentType: "text/event-stream",
      body: ": heartbeat\n\n",
    }),
  );
  await rowB.getByRole("button", { name: "Inspect" }).click();
  const cancelBtn = page.getByRole("button", {
    name: "Request cancellation",
    exact: true,
  });
  await expect(cancelBtn).toBeVisible();
  await cancelBtn.dblclick();
  await expect(
    page.getByRole("alert").filter({ hasText: "Job state changed" }),
  ).toBeVisible();
  expect(cancelCalls).toBe(1);

  orgSwitched = true;
  await page
    .getByRole("combobox", { name: "Organization", exact: true })
    .selectOption(f.viewer_org);
  await expect(
    page.getByText("No connections in your current scope."),
  ).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Job progress", exact: true }),
  ).toHaveCount(0);
  expect(errors).toEqual([]);
});
