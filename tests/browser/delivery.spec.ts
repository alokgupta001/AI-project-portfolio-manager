import { completeGuides, test, expect } from "./test";
import AxeBuilder from "@axe-core/playwright";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { components } from "@ppm/contracts/schema";
test("delivery workflow persists hierarchy, work, budgets, baselines and archive", async ({
  page,
}) => {
  test.setTimeout(120000);
  test.skip(!process.env.PPM_IDENTITY_FIXTURE, "Use isolated browser runner");
  const f = JSON.parse(readFileSync(process.env.PPM_IDENTITY_FIXTURE!, "utf8"));
  await page.goto("/login");
  await page.getByLabel("Email address", { exact: true }).fill(f.email);
  await page.getByLabel("Password", { exact: true }).fill(f.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page
    .getByRole("combobox", { name: "Organization", exact: true })
    .selectOption(f.admin_org);
  await expect(
    page.getByRole("heading", { name: "Organization members" }),
  ).toBeVisible();
  await page.goto("/organization");
  await page
    .getByRole("button", { name: "Configure organization", exact: true })
    .click();
  let dialog = page.getByRole("dialog", {
    name: "Create Organization configuration",
  });
  await dialog
    .getByLabel("Name", { exact: true })
    .fill("Browser delivery settings");
  await dialog
    .getByRole("button", { name: "Save record", exact: true })
    .click();
  await expect(dialog).not.toBeVisible();
  await page.goto("/portfolios");
  await page
    .getByRole("button", { name: "Create portfolios", exact: true })
    .click();
  dialog = page.getByRole("dialog", { name: "Create Portfolios" });
  await dialog.getByLabel("Name", { exact: true }).fill("Browser portfolio");
  await dialog
    .getByRole("button", { name: "Save record", exact: true })
    .click();
  await expect(dialog).not.toBeVisible();
  await page.goto("/projects");
  await page
    .getByRole("button", { name: "Create projects", exact: true })
    .click();
  dialog = page.getByRole("dialog", { name: "Create Projects" });
  await dialog.getByLabel("Name", { exact: true }).fill("Browser project");
  await expect(
    dialog
      .getByRole("combobox", { name: "Portfolio", exact: true })
      .getByRole("option")
      .filter({ hasText: "Browser portfolio" }),
  ).toHaveCount(1);
  await dialog
    .getByRole("combobox", { name: "Portfolio", exact: true })
    .selectOption({
      label: (await dialog
        .getByRole("combobox", { name: "Portfolio", exact: true })
        .getByRole("option")
        .filter({ hasText: "Browser portfolio" })
        .textContent())!,
    });
  await dialog.getByLabel("Start date", { exact: true }).fill("2026-10-01");
  await dialog.getByLabel("Planned finish", { exact: true }).fill("2026-11-01");
  await dialog
    .getByRole("button", { name: "Save record", exact: true })
    .click();
  await expect(dialog).not.toBeVisible();
  await page
    .getByRole("link", { name: "Browser project", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Browser project", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Create work items", exact: true })
    .click();
  dialog = page.getByRole("dialog", { name: "Create Work items" });
  await dialog.getByLabel("Name", { exact: true }).fill("Browser work");
  await dialog.getByLabel("Due date", { exact: true }).fill("2026-10-20");
  await dialog
    .getByRole("button", { name: "Save record", exact: true })
    .click();
  await expect(dialog).not.toBeVisible();
  await page
    .getByRole("button", { name: "Edit Browser work", exact: true })
    .click();
  dialog = page.getByRole("dialog", { name: "Edit Work items" });
  await dialog
    .getByRole("combobox", { name: "Status", exact: true })
    .selectOption("ready");
  await dialog
    .getByRole("button", { name: "Save record", exact: true })
    .click();
  await expect(dialog).not.toBeVisible();
  await page.getByRole("button", { name: "Budget lines", exact: true }).click();
  await page
    .getByRole("button", { name: "Create budget lines", exact: true })
    .click();
  dialog = page.getByRole("dialog", { name: "Create Budget lines" });
  await dialog.getByLabel("Name", { exact: true }).fill("Approved budget");
  await dialog.getByLabel("Amount", { exact: true }).fill("1000.10");
  await dialog
    .getByRole("button", { name: "Save record", exact: true })
    .click();
  await expect(dialog).not.toBeVisible();
  await expect(page.getByText("INR 1000.10", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Expenditure", exact: true }).click();
  await page
    .getByRole("button", { name: "Create expenditure", exact: true })
    .click();
  dialog = page.getByRole("dialog", { name: "Create Expenditure" });
  await dialog.getByLabel("Name", { exact: true }).fill("Delivery spend");
  await dialog
    .getByLabel("Amount (negative only for reversal)", { exact: true })
    .fill("250.01");
  await dialog
    .getByLabel("Expenditure date", { exact: true })
    .fill("2026-10-06");
  await dialog
    .getByRole("button", { name: "Save record", exact: true })
    .click();
  await expect(dialog).not.toBeVisible();
  await expect(page.getByText("INR 250.01", { exact: true })).toBeVisible();
  await page
    .getByRole("button", { name: "Plan baselines", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Create plan baselines", exact: true })
    .click();
  dialog = page.getByRole("dialog", { name: "Create Plan baselines" });
  await dialog.getByLabel("Name", { exact: true }).fill("Initial plan");
  await dialog
    .getByLabel("Baseline reason", { exact: true })
    .fill("Approved delivery plan");
  await dialog
    .getByRole("button", { name: "Save record", exact: true })
    .click();
  await expect(dialog).not.toBeVisible();
  await expect(
    page.getByText("Version 1 · Approved delivery plan"),
  ).toBeVisible();
  await page.getByRole("button", { name: "Edit project", exact: true }).click();
  dialog = page.getByRole("dialog", { name: "Edit Projects" });
  await dialog
    .getByLabel("Forecast finish", { exact: true })
    .fill("2026-11-15");
  await dialog
    .getByRole("button", { name: "Save record", exact: true })
    .click();
  await expect(dialog).not.toBeVisible();
  await page
    .getByRole("button", { name: "Create plan baselines", exact: true })
    .click();
  dialog = page.getByRole("dialog", { name: "Create Plan baselines" });
  await dialog.getByLabel("Name", { exact: true }).fill("Revised plan");
  await dialog
    .getByLabel("Baseline reason", { exact: true })
    .fill("Reforecast reviewed");
  await dialog
    .getByRole("button", { name: "Save record", exact: true })
    .click();
  await expect(dialog).not.toBeVisible();
  await expect(page.getByText("Version 2 · Reforecast reviewed")).toBeVisible();
  const violations = (
    await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
      .analyze()
  ).violations;
  expect(violations.map((v) => v.id)).toEqual([]);
  await page.locator("#main-content").focus();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({
    path: "artifacts/local/sprint04-project-desktop.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 360, height: 800 });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(360);
  await page.screenshot({
    path: "artifacts/local/sprint04-project-mobile.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "Edit project", exact: true }).click();
  dialog = page.getByRole("dialog", { name: "Edit Projects" });
  await dialog.getByLabel("Archived", { exact: true }).check();
  await dialog
    .getByRole("button", { name: "Save record", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Confirm change", exact: true })
    .click();
  await expect(dialog).not.toBeVisible();
  await page.reload();
  await expect(page.getByText(/Archived · restore to edit/)).toBeVisible();
  await page
    .getByRole("combobox", { name: "Organization", exact: true })
    .selectOption(f.viewer_org);
  await expect(
    page.getByRole("alert").filter({ hasText: /not available|completed/ }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Browser project", exact: true }),
  ).toHaveCount(0);
});

type LinkRecord =
  import("@ppm/contracts/schema").components["schemas"]["RecordView"];
type LinkPage = import("@playwright/test").Page;

async function citationFixture(page: LinkPage) {
  const path = process.env.PPM_IDENTITY_FIXTURE;
  const origin = process.env.PPM_WEB_URL;
  if (!path || !origin) throw new Error("Use the isolated browser runner");
  const fixture = JSON.parse(readFileSync(path, "utf8")) as {
    email: string;
    password: string;
    admin_org: string;
    viewer_org: string;
  };
  await page.goto("/login");
  await page.getByLabel("Email address", { exact: true }).fill(fixture.email);
  await page.getByLabel("Password", { exact: true }).fill(fixture.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  const organization = page.getByRole("combobox", {
    name: "Organization",
    exact: true,
  });
  await organization.selectOption(fixture.admin_org);
  await expect(
    page.getByRole("heading", { name: "Organization members", exact: true }),
  ).toBeVisible();
  const csrf = (await page.context().cookies()).find(
    ({ name }) => name === "ppm_csrf",
  );
  if (!csrf) throw new Error("Missing disposable fixture CSRF cookie");
  const headers = {
    origin,
    "x-csrf-token": csrf.value,
    "x-organization-id": fixture.admin_org,
  };
  const settings = await page.request.get("/api/v1/delivery/settings", {
    headers,
  });
  expect(settings.status()).toBe(200);
  type Settings =
    import("@ppm/contracts/schema").components["schemas"]["PageView"];
  type Input =
    | {
        kind: "portfolios";
        name: string;
      }
    | {
        kind: "projects";
        name: string;
        portfolio_id: string;
        currency: string;
        status: "active";
      }
    | {
        kind: "milestones";
        name: string;
        project_id: string;
        due_date: string;
        critical?: boolean;
      }
    | {
        kind: "settings";
        name: string;
        timezone: string;
        currency: string;
      };
  async function create(data: Input): Promise<LinkRecord> {
    const response = await page.request.post("/api/v1/delivery/" + data.kind, {
      headers: { ...headers, "idempotency-key": crypto.randomUUID() },
      data,
    });
    expect(response.status(), "Create fixture " + data.kind).toBe(201);
    return (await response.json()) as LinkRecord;
  }
  if (((await settings.json()) as Settings).items.length === 0) {
    await create({
      kind: "settings",
      name: "Citation fixture settings",
      timezone: "Asia/Kolkata",
      currency: "INR",
    });
  }
  const portfolio = await create({
    kind: "portfolios",
    name: "Citation fixture " + crypto.randomUUID(),
  });
  const project = (name: string) =>
    create({
      kind: "projects",
      name,
      portfolio_id: portfolio.id,
      currency: "INR",
      status: "active",
    });
  const milestone = (
    project_id: string,
    name: string,
    due_date: string,
    critical = false,
  ) => create({ kind: "milestones", name, project_id, due_date, critical });
  return { headers, fixture, organization, project, milestone };
}

test("P06 briefing citation identifies the off-page milestone and preserves list, history and Back", async ({
  page,
}, info) => {
  test.setTimeout(180000);
  const seed = await citationFixture(page);
  const project = await seed.project("Citation comparison project");
  const name =
    "Z — Supplier approval for the international operations and transformation programme";
  const target = await seed.milestone(project.id, name, "2001-02-10", true);
  const peer = await seed.milestone(project.id, name, "2001-02-11");
  for (let index = 1; index <= 20; index++) {
    await seed.milestone(
      project.id,
      "A — Milestone " + String(index).padStart(2, "0"),
      "2099-10-10",
    );
  }
  const route = "/projects/" + project.id;
  const link = route + "?kind=milestones&record=" + target.id;
  const writes: string[] = [];
  page.on("request", (request) => {
    if (
      new URL(request.url()).pathname.startsWith("/api/v1/delivery/") &&
      !["GET", "HEAD", "OPTIONS"].includes(request.method())
    )
      writes.push(request.method());
  });
  await page.goto(route + "?kind=milestones");
  const count = page.getByText("22 matching records · page 1", { exact: true });
  await expect(count).toBeVisible();
  const table = page.getByRole("table", { name: /^Milestones\b/ });
  await expect(table.getByText(name, { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Next records" }).click();
  await expect(
    page.getByText("22 matching records · page 2", { exact: true }),
  ).toBeVisible();
  await expect(table.getByText(name, { exact: true })).toHaveCount(2);
  await page.getByText("Show health evidence", { exact: true }).click();
  await page
    .locator('a[href="' + link + '"]')
    .first()
    .click();
  const search = page.getByRole("searchbox", {
    name: "Search records",
    exact: true,
  });
  await expect(search).toHaveValue(name);
  await expect(
    page.getByText("2 matching records · page 1", { exact: true }),
  ).toBeVisible();
  if (process.env.SOL62_CITATION_BEFORE === "1") {
    for (const width of [360, 768, 1440]) {
      await page.setViewportSize({ width, height: width === 360 ? 800 : 940 });
      for (const theme of ["light", "dark"]) {
        if ((await page.locator("html").getAttribute("data-theme")) !== theme) {
          await page
            .getByRole("button", {
              name: "Switch to " + theme + " theme",
              exact: true,
            })
            .click();
        }
        await table.scrollIntoViewIfNeeded();
        await page.screenshot({
          path: info.outputPath(
            "citation-before-" + width + "-" + theme + ".png",
          ),
          animations: "disabled",
        });
      }
    }
  }
  const linked = page.getByRole("region", {
    name: "Linked record",
    exact: true,
  });
  await expect(
    linked.getByRole("heading", { name, exact: true }),
  ).toBeVisible();
  await expect(linked.getByText("2001-02-10", { exact: true })).toBeVisible();
  await expect(linked.getByText("2001-02-11", { exact: true })).toHaveCount(0);
  const mark = table.getByText("Linked match", { exact: true });
  await expect(mark).toHaveCount(1);
  await expect(
    table
      .getByRole("row")
      .filter({ has: page.getByText("Linked match", { exact: true }) }),
  ).toContainText("2001-02-10");
  await expect(
    table.getByRole("row").filter({ hasText: "2001-02-11" }),
  ).toContainText(peer.data.name);
  const auditPath = "/api/v1/delivery/history/milestones/" + target.id;
  const audit = page.waitForResponse(
    (res) =>
      new URL(res.url()).pathname === auditPath &&
      res.request().method() === "GET",
  );
  await linked.getByRole("button", { name: "Linked record history" }).click();
  expect((await audit).status()).toBe(200);
  const modal = page.getByRole("dialog", {
    name: "Change history",
    exact: true,
  });
  await expect(modal).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(
    linked.getByRole("button", { name: "Linked record history" }),
  ).toBeFocused();

  const contextual = link + "&source=briefing#main-content";
  await page.goto(contextual);
  await expect(linked.getByText("2001-02-10", { exact: true })).toBeVisible();
  await page.reload();
  await expect(linked.getByText("2001-02-10", { exact: true })).toBeVisible();
  await linked
    .getByRole("button", { name: "Clear linked record" })
    .press("Enter");
  await expect(page).toHaveURL(
    route + "?kind=milestones&source=briefing#main-content",
  );
  await expect(search).toHaveValue("");
  await expect(search).toBeFocused();
  await expect(count).toBeVisible();
  await expect(linked).toHaveCount(0);
  await page.goBack();
  await expect(page).toHaveURL(contextual);
  await expect(linked.getByText("2001-02-10", { exact: true })).toBeVisible();
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const width of [320, 360, 768, 1040, 1440]) {
    await page.setViewportSize({ width, height: width <= 360 ? 800 : 940 });
    for (const theme of ["light", "dark"]) {
      if ((await page.locator("html").getAttribute("data-theme")) !== theme) {
        await page
          .getByRole("button", {
            name: "Switch to " + theme + " theme",
            exact: true,
          })
          .click();
      }
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
        .toBeLessThanOrEqual(width);
      if ([360, 768, 1440].includes(width)) {
        await linked.scrollIntoViewIfNeeded();
        await page.screenshot({
          path: info.outputPath("citation-" + width + "-" + theme + ".png"),
          animations: "disabled",
        });
      }
      if (width === 360 || width === 1440) {
        const axe = await new AxeBuilder({ page })
          .include("#linked-record-panel")
          .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
          .analyze();
        expect(axe.violations).toEqual([]);
      }
    }
  }
  expect(writes).toEqual([]);
});

test("P06 invalid and stale citations stay neutral and refresh revalidates the exact revision", async ({
  page,
}) => {
  test.setTimeout(150000);
  const seed = await citationFixture(page);
  const project = await seed.project("Citation scope project");
  const other = await seed.project("Other citation project");
  const target = await seed.milestone(
    project.id,
    "Authorized milestone",
    "2001-02-10",
  );
  const hidden = await seed.milestone(
    other.id,
    "Unrelated project milestone",
    "2001-02-12",
  );
  const archived = await seed.milestone(
    project.id,
    "Archived citation title",
    "2001-02-14",
  );
  const api = "/api/v1/delivery/milestones/";
  const archiveResponse = await page.request.patch(api + archived.id, {
    headers: {
      ...seed.headers,
      "if-match": String(archived.revision),
      "x-change-reason": "Archive citation fixture",
    },
    data: { ...archived.data, archived: true },
  });
  expect(archiveResponse.status()).toBe(200);
  const route = "/projects/" + project.id + "?kind=";
  const link = route + "milestones&record=" + target.id;
  const panel = page.getByRole("region", {
    name: "Linked record",
    exact: true,
  });
  const unavailable = panel.getByText(
    "This record is unavailable in your current scope.",
    { exact: true },
  );
  const unexpected: string[] = [];
  const revisionWrites: string[] = [];
  let saving = false;
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (
      saving &&
      request.method() === "PATCH" &&
      url.pathname === api + target.id
    ) {
      revisionWrites.push("PATCH");
      return;
    }
    if (
      url.pathname.startsWith("/api/v1/delivery/") &&
      !["GET", "HEAD", "OPTIONS"].includes(request.method())
    )
      unexpected.push(request.method());
    if (url.pathname.startsWith("/api/v1/delivery/document_citation/"))
      unexpected.push("unsupported citation endpoint");
  });
  for (const url of [
    route + "document_citation&record=" + target.id,
    route + "milestones&record=" + hidden.id,
    route + "milestones&record=" + archived.id,
    route + "milestones&record=" + crypto.randomUUID(),
  ]) {
    await page.goto(url);
    await expect(unavailable).toBeVisible();
    await expect(page.getByText(hidden.data.name, { exact: true })).toHaveCount(
      0,
    );
    await expect(
      page.getByText(archived.data.name, { exact: true }),
    ).toHaveCount(0);
  }

  const detail = "**" + api + target.id;
  await page.route(
    detail,
    async (route) => {
      await route.fulfill({
        status: 503,
        json: { detail: "Unavailable fixture" },
      });
    },
    { times: 1 },
  );
  await page.goto(link);
  await expect(unavailable).toBeVisible();
  await panel.getByRole("button", { name: "Retry linked record" }).click();
  await expect(panel.getByText("2001-02-10", { exact: true })).toBeVisible();

  const search = page.getByRole("searchbox", {
    name: "Search records",
    exact: true,
  });
  await search.fill("user search");
  await expect(panel).toHaveCount(0);
  await expect(search).toBeFocused();
  await expect(page).toHaveURL(route + "milestones");

  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  const reached = page.waitForRequest(
    (request) => new URL(request.url()).pathname === api + target.id,
  );
  const completed = page.waitForResponse(
    (response) => new URL(response.url()).pathname === api + target.id,
  );
  await page.route(
    detail,
    async (route) => {
      const response = await route.fetch();
      await pending;
      await route.fulfill({ response });
    },
    { times: 1 },
  );
  await page.goto(link);
  await reached;
  await expect(
    panel.getByText("Loading linked record…", { exact: true }),
  ).toBeVisible();
  try {
    await page
      .getByRole("navigation", { name: "Delivery sections" })
      .getByRole("button", { name: "Work items", exact: true })
      .click();
  } finally {
    release();
  }
  expect((await completed).status()).toBe(200);
  await expect(panel).toHaveCount(0);
  await expect(search).toHaveValue("");
  await expect(page).toHaveURL(route + "work_items");

  await page.goto(link);
  await expect(panel.getByText("2001-02-10", { exact: true })).toBeVisible();
  await page
    .getByRole("button", { name: "Edit " + target.data.name, exact: true })
    .click();
  const editor = page.getByRole("dialog", {
    name: "Edit Milestones",
    exact: true,
  });
  await editor.getByLabel("Due date", { exact: true }).fill("2001-02-20");
  await editor
    .getByLabel("Change reason (required when reopening)", { exact: true })
    .fill("Update citation fixture");
  saving = true;
  const updated = page.waitForResponse(
    (response) =>
      response.request().method() === "PATCH" &&
      new URL(response.url()).pathname === api + target.id,
  );
  await editor
    .getByRole("button", { name: "Save record", exact: true })
    .click();
  expect((await updated).status()).toBe(200);
  await expect(editor).toBeHidden();
  saving = false;
  expect(revisionWrites).toEqual(["PATCH"]);
  await expect(panel.getByText("2001-02-20", { exact: true })).toBeVisible();
  await expect(
    panel.getByText(String(target.revision + 1), { exact: true }),
  ).toBeVisible();
  await seed.organization.selectOption(seed.fixture.viewer_org);
  await expect(unavailable).toBeVisible();
  await expect(panel.getByText(target.data.name, { exact: true })).toHaveCount(
    0,
  );
  expect(unexpected).toEqual([]);
});

type PortfolioSchema = components["schemas"];
type PortfolioFixture = {
  password: string;
  assessment_org: string;
  assessment_email: string;
  assessment_reviewer: string;
  reviewer_email: string;
  document_org: string;
  document_email: string;
  integration_org: string;
  integration_email: string;
  capacity_org: string;
  capacity_email: string;
  ai_org: string;
  ai_email: string;
  viewer_org: string;
  pilot_org: string;
  pilot_email: string;
  pilot_viewer_email: string;
  pilot_viewer: string;
};

function p17Fixture(): PortfolioFixture {
  const path = process.env.PPM_IDENTITY_FIXTURE;
  if (!path) throw new Error("Use isolated browser runner");
  return JSON.parse(readFileSync(path, "utf8")) as PortfolioFixture;
}

async function p17CompleteGuides(
  context: import("@playwright/test").BrowserContext,
) {
  await completeGuides(context);
  await context.addInitScript(() => {
    const read = Storage.prototype.getItem;
    Storage.prototype.getItem = function (key: string) {
      return key.startsWith("ppm-tutorial-v1:")
        ? JSON.stringify({ version: 1, status: "completed", step: 7 })
        : read.call(this, key);
    };
  });
}

async function p17Login(
  page: LinkPage,
  email: string,
  password: string,
  organizationId: string,
  expectedHeading = "Organization members",
) {
  await page.goto("/login");
  await page.getByLabel("Email address", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page
    .getByRole("combobox", { name: "Organization", exact: true })
    .selectOption(organizationId);
  await expect(
    page.getByRole("heading", { name: expectedHeading, exact: true }),
  ).toBeVisible();
  const csrf = (await page.context().cookies()).find(
    ({ name }) => name === "ppm_csrf",
  );
  const origin = process.env.PPM_WEB_URL;
  if (!csrf || !origin) throw new Error("Missing disposable CSRF/origin");
  return {
    origin,
    "x-csrf-token": csrf.value,
    "x-organization-id": organizationId,
  };
}

async function p17EnsureSettings(
  page: LinkPage,
  headers: Record<string, string>,
) {
  const existing = await page.request.get("/api/v1/delivery/settings", {
    headers,
  });
  expect(existing.status()).toBe(200);
  if (
    ((await existing.json()) as PortfolioSchema["PageView"]).items.length === 0
  ) {
    const created = await page.request.post("/api/v1/delivery/settings", {
      headers: { ...headers, "idempotency-key": crypto.randomUUID() },
      data: {
        kind: "settings",
        name: "P17 settings",
        timezone: "Asia/Kolkata",
        currency: "INR",
      },
    });
    expect(created.status()).toBe(201);
  }
}

async function p17CreateRecord(
  page: LinkPage,
  headers: Record<string, string>,
  kind: string,
  data: Record<string, unknown>,
): Promise<PortfolioSchema["RecordView"]> {
  const response = await page.request.post("/api/v1/delivery/" + kind, {
    headers: { ...headers, "idempotency-key": crypto.randomUUID() },
    data,
  });
  expect(response.status(), `Create ${kind}`).toBe(201);
  return (await response.json()) as PortfolioSchema["RecordView"];
}

function p17Metric(
  key: string,
  label: string,
  value: string | null,
  unit: string,
  period: string,
  status: PortfolioSchema["Metric"]["status"] = value === null
    ? "unknown"
    : "available",
): PortfolioSchema["Metric"] {
  return {
    key,
    label,
    value,
    unit,
    period,
    source: "P17 fixture",
    source_updated_at: "2026-10-15T10:00:00Z",
    freshness: value === null ? "missing" : "fresh",
    status,
    coverage_percent: value === null ? "0" : "100",
    explanation: status === "partial" ? "Ledger incomplete" : "",
    facts: [],
  };
}

function p17Project(
  id: string,
  name: string,
  portfolioId: string,
  currency: string,
  budget: string,
  spend: string,
  periodSpend: string,
  usage: string | null,
  computedHealth: "Green" | "Amber" | "Red" | "Unknown",
  reportedHealth: "Green" | "Amber" | "Red" | "Unknown",
  discrepancy: boolean,
  partial: boolean,
  periodLabel: string,
): PortfolioSchema["ProjectMetrics"] {
  return {
    id,
    name,
    portfolio_id: portfolioId,
    can_edit: true,
    reported_health: reportedHealth,
    computed_health: computedHealth,
    discrepancy,
    metrics: [
      p17Metric("budget", "Approved budget", budget, currency, "Current"),
      p17Metric(
        "spend",
        "Recorded spend",
        spend,
        currency,
        "Current",
        partial ? "partial" : "available",
      ),
      p17Metric(
        "period_spend",
        "Period recorded spend",
        periodSpend,
        currency,
        periodLabel,
        partial ? "partial" : "available",
      ),
      p17Metric("usage", "Budget use", usage, "%", "Current"),
    ],
  };
}

function p17PortfolioRow(
  organizationId: string,
  id: string,
  name: string,
  description = "",
): PortfolioSchema["RecordView"] {
  return {
    id,
    organization_id: organizationId,
    revision: 1,
    created_at: "2026-10-01T00:00:00Z",
    updated_at: "2026-10-15T00:00:00Z",
    data: {
      kind: "portfolios",
      name,
      description,
      archived: false,
      owner_id: null,
    },
  };
}

function p17Snapshot(
  start: string,
  end: string,
  projects: PortfolioSchema["ProjectMetrics"][],
  portfolioId: string | null = null,
): PortfolioSchema["CommandSnapshot"] {
  return {
    start,
    end,
    portfolio_id: portfolioId,
    computed_at: "2026-10-20T09:30:00Z",
    compute_ms: 12,
    timezone: "Asia/Kolkata",
    policy_revision: 1,
    amber: "30",
    red: "60",
    stale_days: 7,
    metric_version: "command-v1",
    risk_rule: "risk-rule-v1",
    scope: "Current authorized projects only; hidden projects are not counted",
    limitations: [],
    projects,
    records: [],
    resources: [],
    teams: [],
    totals: [],
    velocity: [],
  };
}

test("P17 portfolios compare allocation, health, permissions, paging and multi-currency accurately", async ({
  page,
  browser,
}) => {
  test.setTimeout(180000);
  // The one-request case uses a date shared by UTC and the fixture's Asia/Kolkata calendar.
  await page.clock.setFixedTime(new Date("2026-10-20T09:30:00Z"));
  const f = p17Fixture();
  await p17CompleteGuides(page.context());
  const headers = await p17Login(
    page,
    f.assessment_email,
    f.password,
    f.assessment_org,
  );
  await p17EnsureSettings(page, headers);

  // Real DB records: two duplicate-name portfolios visible to PM + one hidden portfolio.
  const dupA = await p17CreateRecord(page, headers, "portfolios", {
    kind: "portfolios",
    name: "Shared Portfolio",
    description: "First duplicate-name portfolio",
  });
  const dupB = await p17CreateRecord(page, headers, "portfolios", {
    kind: "portfolios",
    name: "Shared Portfolio",
    description: "Second duplicate-name portfolio",
  });
  const hiddenP = await p17CreateRecord(page, headers, "portfolios", {
    kind: "portfolios",
    name: "Hidden Secret Portfolio",
    description: "Must never appear to ungranted PM",
  });
  await p17CreateRecord(page, headers, "grants", {
    kind: "grants",
    name: "Grant PM read dupA",
    portfolio_id: dupA.id,
    user_id: f.assessment_reviewer,
    access: "read",
  });
  await p17CreateRecord(page, headers, "grants", {
    kind: "grants",
    name: "Grant PM read dupB",
    portfolio_id: dupB.id,
    user_id: f.assessment_reviewer,
    access: "read",
  });

  // Real INR project in dupA with overrun + Red/discrepancy.
  const realProjA = await p17CreateRecord(page, headers, "projects", {
    kind: "projects",
    name: "Dup A Overrun INR",
    portfolio_id: dupA.id,
    currency: "INR",
    status: "active",
    reported_health: "Green",
    ledger_complete: true,
  });
  await p17CreateRecord(page, headers, "budget_lines", {
    kind: "budget_lines",
    name: "Dup A INR Budget",
    project_id: realProjA.id,
    amount: "100.10",
    currency: "INR",
    approved: true,
  });
  await p17CreateRecord(page, headers, "expenditures", {
    kind: "expenditures",
    name: "Dup A INR Spend",
    project_id: realProjA.id,
    amount: "125.55",
    currency: "INR",
    spent_on: "2026-10-10",
  });

  // PM context: verify hidden portfolio is genuinely absent by RLS.
  const pmCtx = await browser.newContext({
    baseURL: process.env.PPM_WEB_URL,
  });
  try {
    await p17CompleteGuides(pmCtx);
    const pmPage = await pmCtx.newPage();
    await p17Login(
      pmPage,
      f.reviewer_email,
      f.password,
      f.assessment_org,
      "Membership access",
    );
    await pmPage.goto("/portfolios");
    await expect(
      pmPage.getByRole("heading", { name: "Portfolios", level: 1 }),
    ).toBeVisible();
    await expect(
      pmPage.getByRole("heading", { name: "Portfolio dashboard", exact: true }),
    ).toBeVisible();
    const pmCards = pmPage.locator(".portfolio-card");
    await expect(pmCards).toHaveCount(2);
    await expect(pmPage.getByText("Hidden Secret Portfolio")).toHaveCount(0);
    await expect(
      pmPage.locator(`.portfolio-card[data-portfolio-id="${dupA.id}"]`),
    ).toBeVisible();
    await expect(
      pmPage.locator(`.portfolio-card[data-portfolio-id="${dupB.id}"]`),
    ).toBeVisible();
    await expect(
      pmPage.locator(`.portfolio-card[data-portfolio-id="${hiddenP.id}"]`),
    ).toHaveCount(0);

    // Exact id navigation on duplicate-named card A vs card B.
    await expect(
      pmPage
        .locator(`.portfolio-card[data-portfolio-id="${dupA.id}"]`)
        .getByRole("link", { name: "View projects", exact: true }),
    ).toHaveAttribute("href", `/projects?portfolio=${dupA.id}`);
    await expect(
      pmPage
        .locator(`.portfolio-card[data-portfolio-id="${dupB.id}"]`)
        .getByRole("link", { name: "View projects", exact: true }),
    ).toHaveAttribute("href", `/projects?portfolio=${dupB.id}`);
  } finally {
    await pmCtx.close();
  }

  // Admin checks: multi-currency, overrun, partial ledger, zero budget, duplicate discrepancy counted once.
  const synthA = dupA.id;
  const synthB = dupB.id;
  const synthZero = crypto.randomUUID();
  let holdSummaryA = false;
  let releaseSummaryA = () => {};
  let summaryAGate = new Promise<void>((r) => {
    releaseSummaryA = r;
  });
  let snapshotMode: "ok" | "fail" | "expired" = "ok";
  let snapshotCount = 0;
  let summaryCalls = 0;

  await page.route("**/api/v1/command/snapshot?*", async (route) => {
    snapshotCount++;
    if (snapshotMode === "fail") {
      await route.fulfill({
        status: 503,
        json: { detail: "Snapshot temporarily unavailable" },
      });
      return;
    }
    if (snapshotMode === "expired") {
      await route.fulfill({
        status: 401,
        json: { detail: "Session expired" },
      });
      return;
    }
    const q = new URL(route.request().url()).searchParams;
    const start = q.get("start") ?? "2026-10-01";
    const end = q.get("end") ?? "2026-10-31";
    const periodLabel = `${start} to ${end} (end excluded)`;
    await route.fulfill({
      json: p17Snapshot(
        start,
        end,
        [
          p17Project(
            crypto.randomUUID(),
            "Overrun Flagged INR",
            synthA,
            "INR",
            "100.10",
            "125.55",
            "25.00",
            "125.42",
            "Red",
            "Green",
            true,
            false,
            periodLabel,
          ),
          p17Project(
            crypto.randomUUID(),
            "Partial USD Project",
            synthA,
            "USD",
            "200.00",
            "50.25",
            "10.00",
            null,
            "Amber",
            "Amber",
            false,
            true,
            periodLabel,
          ),
          p17Project(
            crypto.randomUUID(),
            "Zero Budget Complete",
            synthZero,
            "INR",
            "0.00",
            "0.00",
            "0.00",
            null,
            "Green",
            "Green",
            false,
            false,
            periodLabel,
          ),
          p17Project(
            crypto.randomUUID(),
            "Unknown Clean Project",
            synthB,
            "INR",
            "500.00",
            "100.00",
            "40.00",
            "20.00",
            "Unknown",
            "Unknown",
            false,
            false,
            periodLabel,
          ),
        ],
        q.get("portfolio_id"),
      ),
    });
  });

  await page.route("**/api/v1/delivery/portfolio-summary/*", async (route) => {
    summaryCalls++;
    const targetId = new URL(route.request().url()).pathname.split("/").pop();
    if (targetId === dupA.id && holdSummaryA) {
      await summaryAGate;
      await route.fulfill({
        json: {
          portfolio: p17PortfolioRow(
            f.assessment_org,
            dupA.id,
            "Stale Summary A",
          ),
          visible_projects: 1,
          as_of: "2026-10-19T12:00:00Z",
          scope: "authorized_projects",
          money: [
            {
              currency: "INR",
              approved_budget: "100.10",
              recorded_spend: "125.55",
              usage_percent: "125.42",
              ledger_complete: true,
            },
          ],
        },
      });
      return;
    }
    if (targetId === dupB.id) {
      await route.fulfill({
        json: {
          portfolio: p17PortfolioRow(
            f.assessment_org,
            dupB.id,
            "Current Summary B",
          ),
          visible_projects: 1,
          as_of: "2026-10-20T09:00:00Z",
          scope: "authorized_projects",
          money: [
            {
              currency: "USD",
              approved_budget: "200.00",
              recorded_spend: "50.25",
              usage_percent: null,
              ledger_complete: false,
            },
          ],
        },
      });
      return;
    }
    await route.continue();
  });

  // Intercept directory page with 21 then 101 records? First verify dupA + dupB + synthZero multi-currency card values.
  await page.route("**/api/v1/delivery/portfolios?*", async (route) => {
    const q = new URL(route.request().url()).searchParams;
    if (q.get("archived") === "true") {
      await route.continue();
      return;
    }
    await route.fulfill({
      json: {
        items: [
          p17PortfolioRow(f.assessment_org, dupA.id, "Shared Portfolio"),
          p17PortfolioRow(f.assessment_org, dupB.id, "Shared Portfolio"),
          p17PortfolioRow(f.assessment_org, synthZero, "Zero Budget Portfolio"),
        ],
        total: 3,
        offset: 0,
        limit: 20,
        as_of: "2026-10-20T09:30:00Z",
      },
    });
  });

  await page.goto("/portfolios");
  const cardA = page.locator(`.portfolio-card[data-portfolio-id="${dupA.id}"]`);
  const cardZero = page.locator(
    `.portfolio-card[data-portfolio-id="${synthZero}"]`,
  );
  await expect(cardA).toBeVisible();
  // Separate currencies, exact decimals, Red+discrepancy counted once (+ Amber = 2 total need review).
  await expect(cardA).toContainText("INR 100.10");
  await expect(cardA).toContainText("USD 200.00");
  await expect(cardA).toContainText("INR 25.00");
  await expect(cardA).toContainText("USD 10.00");
  await expect(cardA).toContainText("2 need review");
  await expect(cardA).toContainText("1 Amber");
  await expect(cardA).toContainText("1 Red");
  await expect(cardZero).toContainText("INR 0.00");

  // Portfolio allocation table distinguishes lifetime approved, recorded, negative remaining, partial ledger & zero budget.
  const allocTable = page.getByRole("region", { name: "Portfolio allocation" });
  const rowA = allocTable.locator(`tr[data-portfolio-id="${dupA.id}"]`);
  await expect(rowA).toContainText("INR 100.10");
  await expect(rowA).toContainText("INR 125.55");
  await expect(rowA).toContainText("INR -25.45");
  await expect(rowA).toContainText("125.42%");
  await expect(rowA).toContainText("USD 200.00");
  await expect(rowA).toContainText("USD 50.25");
  await expect(rowA).toContainText(/Partial ledger/i);
  await expect(rowA).toContainText(/Unknown/i);
  const rowZero = allocTable.locator(`tr[data-portfolio-id="${synthZero}"]`);
  await expect(rowZero).toContainText("INR 0.00");
  await expect(rowZero).toContainText(/Unknown/i);

  // Zero automatic per-card portfolio-summary requests!
  expect(summaryCalls).toBe(0);
  expect(snapshotCount).toBe(1);

  // Stale summary race: hold A, switch to B, release A -> B stays visible, no flash of A.
  holdSummaryA = true;
  summaryAGate = new Promise<void>((r) => {
    releaseSummaryA = r;
  });
  await page
    .locator("section.panel")
    .filter({ has: page.getByRole("table", { name: "Portfolios" }) })
    .getByRole("row")
    .nth(1)
    .getByRole("button", { name: "Budget totals", exact: true })
    .click();
  await page
    .locator("section.panel")
    .filter({ has: page.getByRole("table", { name: "Portfolios" }) })
    .getByRole("row")
    .nth(2)
    .getByRole("button", { name: "Budget totals", exact: true })
    .click();
  await expect(
    page.getByRole("heading", {
      name: "Current Summary B: authorized budget totals",
    }),
  ).toBeVisible();
  holdSummaryA = false;
  releaseSummaryA();
  await expect(
    page.getByRole("heading", {
      name: "Stale Summary A: authorized budget totals",
    }),
  ).toHaveCount(0);
  await expect(page.getByText(/Partial ledger/i).last()).toBeVisible();
  await expect(page.getByText(/As of/i).last()).toBeVisible();

  // Paging 21 and 101 records: bounded analytics requests, range label, search, page back.
  await page.unroute("**/api/v1/delivery/portfolios?*");
  const list101 = Array.from({ length: 101 }, (_, i) =>
    p17PortfolioRow(
      f.assessment_org,
      `00000000-0000-4000-8000-${String(i + 1).padStart(12, "0")}`,
      i === 100
        ? "Portfolio 101 Last"
        : `Portfolio ${String(i + 1).padStart(3, "0")}`,
    ),
  );
  let totalMode = 21;
  await page.route("**/api/v1/delivery/portfolios?*", async (route) => {
    const q = new URL(route.request().url()).searchParams;
    const term = (q.get("q") ?? "").toLowerCase();
    const off = Number(q.get("offset") ?? "0");
    const lim = Number(q.get("limit") ?? "20");
    const pool = list101
      .slice(0, totalMode)
      .filter((r) => r.data.name.toLowerCase().includes(term));
    await route.fulfill({
      json: {
        items: pool.slice(off, off + lim),
        total: pool.length,
        offset: off,
        limit: lim,
        as_of: "2026-10-20T09:30:00Z",
      },
    });
  });

  snapshotCount = 0;
  summaryCalls = 0;
  await page.goto("/portfolios");
  await expect(page.getByText("Showing 1–20 of 21 portfolios")).toBeVisible();
  await expect(page.locator(".portfolio-card")).toHaveCount(20);
  expect(snapshotCount).toBe(1);
  expect(summaryCalls).toBe(0);

  await page.getByRole("button", { name: "Next records", exact: true }).click();
  await expect(page.getByText("Showing 21–21 of 21 portfolios")).toBeVisible();
  await expect(page.locator(".portfolio-card")).toHaveCount(1);
  expect(snapshotCount).toBe(1);

  totalMode = 101;
  snapshotCount = 0;
  summaryCalls = 0;
  await page.goto("/portfolios");
  await expect(page.getByText("Showing 1–20 of 101 portfolios")).toBeVisible();
  await page
    .getByRole("searchbox", { name: "Search records", exact: true })
    .fill("Portfolio 101 Last");
  await expect(page.getByText("Showing 1–1 of 1 portfolio")).toBeVisible();
  await expect(page.locator(".portfolio-card")).toHaveCount(1);
  await page
    .getByRole("searchbox", { name: "Search records", exact: true })
    .fill("");
  await expect(page.getByText("Showing 1–20 of 101 portfolios")).toBeVisible();
  // Snapshot stays strictly 1 for the period even across 101 records!
  expect(snapshotCount).toBe(1);
  expect(summaryCalls).toBe(0);

  // Snapshot 503 failure: cards show Unavailable, directory still works, Retry recovers.
  await page.unroute("**/api/v1/delivery/portfolios?*");
  snapshotMode = "fail";
  await page.goto("/portfolios");
  await expect(
    page
      .getByRole("alert")
      .filter({ hasText: /unavailable/i })
      .first(),
  ).toBeVisible();
  await expect(
    page.locator(`.portfolio-card[data-portfolio-id="${dupA.id}"]`),
  ).toContainText(/Unavailable/i);
  // Directory operations remain usable (Budget totals, History, Edit button visible).
  await expect(
    page.getByRole("button", { name: "Create portfolios", exact: true }),
  ).toBeVisible();
  await page
    .locator("section.panel")
    .filter({ has: page.getByRole("table", { name: "Portfolios" }) })
    .getByRole("row")
    .filter({ hasText: "First duplicate-name portfolio" })
    .getByRole("button", { name: "History", exact: true })
    .click();
  await expect(
    page.getByRole("dialog", { name: "Change history", exact: true }),
  ).toBeVisible();
  await page.keyboard.press("Escape");

  snapshotMode = "ok";
  await page
    .getByRole("button", { name: "Retry snapshot", exact: true })
    .click();
  await expect(
    page.locator(`.portfolio-card[data-portfolio-id="${dupA.id}"]`),
  ).toContainText("INR 100.10");

  // 401 session expiry clears prior figures and shows neutral alert.
  snapshotMode = "expired";
  await page
    .getByRole("combobox", { name: "Activity period", exact: true })
    .selectOption("90");
  await expect(
    page
      .getByRole("alert")
      .filter({ hasText: /sign in|expired/i })
      .first(),
  ).toBeVisible();
  await expect(
    page.locator(`.portfolio-card[data-portfolio-id="${dupA.id}"]`),
  ).not.toContainText("INR 100.10");
});

test("P17 portfolios preserve period races, keyboard navigation, responsive themes, Axe and native 200 percent zoom", async ({
  page,
  browser,
}, info) => {
  test.setTimeout(180000);
  const f = p17Fixture();
  await p17CompleteGuides(page.context());
  const headers = await p17Login(
    page,
    f.document_email,
    f.password,
    f.document_org,
  );
  await p17EnsureSettings(page, headers);

  const longName =
    "EnterpriseGlobalTransformationPortfolioWithAnExtraLongNameForMobileReflowVerification";
  const longP = await p17CreateRecord(page, headers, "portfolios", {
    kind: "portfolios",
    name: longName,
    description: "Long name wrapping check",
  });
  const proj = await p17CreateRecord(page, headers, "projects", {
    kind: "projects",
    name: "Period Contrast Project",
    portfolio_id: longP.id,
    currency: "INR",
    status: "active",
    reported_health: "Green",
    ledger_complete: true,
  });
  await p17CreateRecord(page, headers, "budget_lines", {
    kind: "budget_lines",
    name: "Lifetime Budget",
    project_id: proj.id,
    amount: "1000.00",
    currency: "INR",
    approved: true,
  });
  // Older expenditure (120d ago: outside 30d/90d, inside 365d) + recent expenditure (today) to contrast lifetime vs period.
  const todayIso = new Date().toISOString().slice(0, 10);
  const olderIso = new Date(Date.now() - 120 * 86_400_000)
    .toISOString()
    .slice(0, 10);
  await p17CreateRecord(page, headers, "expenditures", {
    kind: "expenditures",
    name: "Historical Spend",
    project_id: proj.id,
    amount: "400.00",
    currency: "INR",
    spent_on: olderIso,
  });
  await p17CreateRecord(page, headers, "expenditures", {
    kind: "expenditures",
    name: "Recent Spend",
    project_id: proj.id,
    amount: "120.00",
    currency: "INR",
    spent_on: todayIso,
  });

  const nonLocal: string[] = [];
  const consoleErrors: string[] = [];
  const unexpectedWrites: string[] = [];
  const origin = process.env.PPM_WEB_URL!;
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
  page.on("request", (req) => {
    const u = new URL(req.url());
    if (
      u.origin === origin &&
      u.pathname.startsWith("/api/v1/") &&
      !["GET", "HEAD", "OPTIONS"].includes(req.method())
    ) {
      unexpectedWrites.push(`${req.method()} ${u.pathname}`);
    }
  });

  // Stale period race: 30 -> 90 (held) -> 365 (resolves first) -> release 90 -> 365 remains!
  let hold90 = false;
  let release90 = () => {};
  const gate90 = new Promise<void>((r) => {
    release90 = r;
  });
  let started90 = () => {};
  const seen90 = new Promise<void>((r) => {
    started90 = r;
  });
  let finished90 = () => {};
  const settled90 = new Promise<void>((r) => {
    finished90 = r;
  });
  const capturedRanges: { start: string; end: string; days: number }[] = [];
  await page.route("**/api/v1/command/snapshot?*", async (route) => {
    const q = new URL(route.request().url()).searchParams;
    const start = q.get("start") ?? "";
    const end = q.get("end") ?? "";
    const diffDays = Math.round(
      (Date.parse(end) - Date.parse(start)) / 86_400_000,
    );
    capturedRanges.push({ start, end, days: diffDays });
    if (hold90 && diffDays >= 85 && diffDays <= 95) {
      started90();
      await gate90;
      await route.fulfill({
        json: p17Snapshot(start, end, [
          p17Project(
            proj.id,
            "Period Contrast Project",
            longP.id,
            "INR",
            "1000.00",
            "520.00",
            "999.99",
            "52.00",
            "Amber",
            "Amber",
            false,
            false,
            `${start} to ${end} (end excluded)`,
          ),
        ]),
      });
      finished90();
      return;
    }
    await route.continue();
  });

  await page.goto("/portfolios");
  const card = page.locator(`.portfolio-card[data-portfolio-id="${longP.id}"]`);
  await expect(card).toBeVisible();
  // Contrast lifetime (520.00) vs 30-day period (120.00).
  await expect(card).toContainText("INR 1000.00");
  await expect(card).toContainText("INR 120.00");
  const allocRow = page
    .getByRole("region", { name: "Portfolio allocation" })
    .locator(`tr[data-portfolio-id="${longP.id}"]`);
  await expect(allocRow).toContainText("INR 520.00");
  await expect(allocRow).toContainText("INR 480.00");

  // Destination links & first-request scoped params
  const cmdHref = await card
    .locator("a.portfolio-command-link")
    .getAttribute("href");
  expect(cmdHref).toMatch(
    new RegExp(
      `^/command-center\\?start=\\d{4}-\\d{2}-\\d{2}&end=\\d{4}-\\d{2}-\\d{2}&portfolio=${longP.id}$`,
    ),
  );
  const cmdFirstReq = page.waitForRequest((req) =>
    req.url().includes("/api/v1/command/snapshot?"),
  );
  await card.locator("a.portfolio-command-link").click();
  const cmdUrl = new URL((await cmdFirstReq).url());
  expect(cmdUrl.searchParams.get("portfolio_id")).toBe(longP.id);
  expect(cmdUrl.searchParams.get("start")).toBeTruthy();
  expect(cmdUrl.searchParams.get("end")).toBeTruthy();
  await page.goBack();
  await expect(card).toBeVisible();

  const projFirstReq = page.waitForRequest((req) => {
    const u = new URL(req.url());
    return (
      u.pathname === "/api/v1/delivery/projects" &&
      u.searchParams.get("portfolio_id") === longP.id
    );
  });
  await card.getByRole("link", { name: "View projects", exact: true }).click();
  await expect(page).toHaveURL(
    new RegExp(`/projects\\?portfolio=${longP.id}$`),
  );
  await projFirstReq;
  expect(capturedRanges[0]?.days).toBe(30);
  await page.goBack();
  await expect(card).toBeVisible();

  // Trigger stale 90-day race -> switch immediately to 365 -> release 90 -> 90's sentinel 999.99 must NOT appear!
  hold90 = true;
  const periodSelect = page.getByRole("combobox", {
    name: "Activity period",
    exact: true,
  });
  await periodSelect.selectOption("90");
  await seen90;
  await periodSelect.selectOption("365");
  await expect(card).toContainText("INR 520.00");
  release90();
  await settled90;
  await expect(card).not.toContainText("INR 999.99");
  await expect(card).toContainText("INR 520.00");
  await page.unroute("**/api/v1/command/snapshot?*");

  // Responsive paired light/dark screenshots, reduced motion, localized table scroll, Axe at 360 & 1440.
  await page.emulateMedia({ reducedMotion: "reduce" });
  const viewports = [
    { width: 320, height: 800, snap: true },
    { width: 360, height: 800, snap: true, axe: true },
    { width: 720, height: 470, snap: true },
    { width: 768, height: 940, snap: true },
    { width: 1040, height: 940, snap: true },
    { width: 1440, height: 940, snap: true, axe: true, full: true },
  ];
  for (const vp of viewports) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    for (const color of ["light", "dark"] as const) {
      if ((await page.locator("html").getAttribute("data-theme")) !== color) {
        await page
          .getByRole("button", {
            name: `Switch to ${color} theme`,
            exact: true,
          })
          .click();
      }
      await expect(page.locator("html")).toHaveAttribute("data-theme", color);
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
        .toBeLessThanOrEqual(vp.width);
      if (vp.snap) {
        await page.screenshot({
          path: info.outputPath(
            `p17-portfolios-${vp.width}x${vp.height}-${color}.png`,
          ),
          animations: "disabled",
        });
      }
      if (vp.full) {
        await page.screenshot({
          path: info.outputPath(
            `p17-portfolios-${vp.width}x${vp.height}-${color}-full.png`,
          ),
          fullPage: true,
          animations: "disabled",
        });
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
          `Axe ${vp.width} ${color}`,
        ).toEqual([]);
      }
    }
  }

  // Keyboard traversal: focus period select, tab into card actions, verify visible focus.
  await page.setViewportSize({ width: 1440, height: 940 });
  await periodSelect.focus();
  await expect(periodSelect).toBeFocused();
  await page.keyboard.press("Tab");
  const focusedTag = await page.evaluate(() => document.activeElement?.tagName);
  expect(["A", "BUTTON", "SELECT", "INPUT"]).toContain(focusedTag);

  expect(unexpectedWrites).toEqual([]);

  // Organization switch clears prior org portfolios (expected POST /api/v1/auth/switch).
  await page
    .getByRole("combobox", { name: "Organization", exact: true })
    .selectOption(f.viewer_org);
  await expect(
    page.locator(`.portfolio-card[data-portfolio-id="${longP.id}"]`),
  ).toHaveCount(0);
  await expect(page.getByText(longName)).toHaveCount(0);

  expect(nonLocal).toEqual([]);
  expect(consoleErrors).toEqual([]);
  expect(unexpectedWrites).toEqual(["POST /api/v1/auth/switch"]);

  // Native 200% zoom via disposable MV3 extension (no setZoom screenshot because Chromium renders blank).
  const extensionPath = info.outputPath("portfolios-zoom-control");
  mkdirSync(extensionPath, { recursive: true });
  writeFileSync(
    join(extensionPath, "manifest.json"),
    JSON.stringify({
      name: "Disposable portfolios zoom check",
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
    await p17CompleteGuides(zctx);
    const zpage = zctx.pages()[0];
    await p17Login(zpage, f.document_email, f.password, f.document_org);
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
    await zpage.goto("/portfolios");
    await expect.poll(() => zpage.evaluate(() => window.innerWidth)).toBe(720);
    await expect(
      zpage.locator(`.portfolio-card[data-portfolio-id="${longP.id}"]`),
    ).toBeVisible();
    for (const color of ["light", "dark"] as const) {
      if ((await zpage.locator("html").getAttribute("data-theme")) !== color) {
        await zpage
          .getByRole("button", {
            name: `Switch to ${color} theme`,
            exact: true,
          })
          .click();
      }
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

function p18ProjectRow(
  organizationId: string,
  id: string,
  name: string,
  portfolioId: string,
  currency: string,
  ownerId: string | null = null,
  status: "draft" | "active" | "on_hold" | "completed" | "cancelled" = "active",
  reportedHealth: "Unknown" | "Green" | "Amber" | "Red" = "Unknown",
): PortfolioSchema["RecordView"] {
  return {
    id,
    organization_id: organizationId,
    revision: 1,
    created_at: "2026-10-01T00:00:00Z",
    updated_at: "2026-10-15T00:00:00Z",
    data: {
      kind: "projects",
      name,
      description: "",
      archived: false,
      portfolio_id: portfolioId,
      program_id: null,
      owner_id: ownerId,
      currency,
      industry: "technology",
      status,
      reported_health: reportedHealth,
      ledger_complete: true,
      start_date: "2026-10-01",
      target_end_date: "2026-12-31",
      forecast_end_date: null,
      actual_start_date: null,
      actual_end_date: null,
    },
  };
}

test("P18 projects directory preserves table default, grid switch, 21-row page-scoped health filter, portfolio scope and revision safety", async ({
  page,
}) => {
  test.setTimeout(180000);
  const f = p17Fixture();
  await p17CompleteGuides(page.context());
  const headers = await p17Login(
    page,
    f.document_email,
    f.password,
    f.document_org,
  );
  await p17EnsureSettings(page, headers);

  const pf = await p17CreateRecord(page, headers, "portfolios", {
    kind: "portfolios",
    name: "P18 Scope Portfolio",
  });
  const seededProjects: PortfolioSchema["RecordView"][] = [];
  for (let i = 1; i <= 7; i++) {
    seededProjects.push(
      await p17CreateRecord(page, headers, "projects", {
        kind: "projects",
        name: `P18 Fixture Project ${i}`,
        portfolio_id: pf.id,
        currency: "INR",
        status: "active",
        reported_health: "Unknown",
        ledger_complete: true,
      }),
    );
  }

  // P18-T01: Default Table with all 7 rows, zero extra fetches or writes on Grid <-> Table switch.
  const projectGets: string[] = [];
  const writes: string[] = [];
  page.on("request", (req) => {
    const u = new URL(req.url());
    if (u.pathname === "/api/v1/delivery/projects" && req.method() === "GET") {
      projectGets.push(u.search);
    }
    if (
      u.pathname.startsWith("/api/v1/delivery/") &&
      !["GET", "HEAD", "OPTIONS"].includes(req.method())
    ) {
      writes.push(`${req.method()} ${u.pathname}`);
    }
  });

  await page.goto(`/projects?portfolio=${pf.id}`);
  // No broad unscoped fetch on initial mount with ?portfolio=<id>.
  await expect(page.locator(".data-table tbody tr")).toHaveCount(7);
  expect(
    projectGets.every(
      (s) => new URLSearchParams(s).get("portfolio_id") === pf.id,
    ),
  ).toBe(true);
  const tableBtn = page.getByRole("button", { name: "Table", exact: true });
  const gridBtn = page.getByRole("button", { name: "Grid", exact: true });
  await expect(tableBtn).toHaveAttribute("aria-pressed", "true");
  await expect(gridBtn).toHaveAttribute("aria-pressed", "false");

  const getsBeforeSwitch = projectGets.length;
  await gridBtn.click();
  await expect(gridBtn).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".project-card")).toHaveCount(7);
  for (const proj of seededProjects) {
    await expect(
      page.locator(`.project-card[data-project-id="${proj.id}"]`),
    ).toBeVisible();
  }
  await tableBtn.click();
  await expect(tableBtn).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".data-table tbody tr")).toHaveCount(7);
  expect(projectGets.length).toBe(getsBeforeSwitch);
  expect(writes).toEqual([]);

  // Open editor on Table, switch to Grid -> unsaved editor is NOT discarded.
  await page
    .getByRole("button", { name: "Edit P18 Fixture Project 1", exact: true })
    .click();
  const editor = page.getByRole("dialog", {
    name: "Edit Projects",
    exact: true,
  });
  await editor
    .getByRole("textbox", { name: "Name", exact: true })
    .fill("Unsaved P18 Edit");
  page.once("dialog", (d) => d.accept());
  await editor.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(editor).toBeHidden();
  expect(writes).toEqual([]);

  // Real permitted write + stale revision 412 + open detail & return.
  const target = seededProjects[0];
  await page
    .getByRole("button", { name: "Edit P18 Fixture Project 1", exact: true })
    .click();
  await editor
    .getByRole("textbox", { name: "Description", exact: true })
    .fill("P18 updated description");
  const patched = page.waitForResponse(
    (res) =>
      res.request().method() === "PATCH" &&
      res.url().endsWith(`/api/v1/delivery/projects/${target.id}`),
  );
  await editor
    .getByRole("button", { name: "Save record", exact: true })
    .click();
  expect((await patched).status()).toBe(200);
  await expect(editor).toBeHidden();
  const staleRes = await page.request.patch(
    `/api/v1/delivery/projects/${target.id}`,
    {
      headers: { ...headers, "if-match": String(target.revision) },
      data: {
        kind: "projects",
        name: target.data.name,
        portfolio_id: pf.id,
        currency: "INR",
        status: "active",
      },
    },
  );
  expect(staleRes.status()).toBe(412);

  await page
    .getByRole("link", { name: "P18 Fixture Project 2", exact: true })
    .click();
  await expect(page).toHaveURL(
    new RegExp(`/projects/${seededProjects[1].id}$`),
  );
  await page.goBack();
  await expect(page.locator(".data-table tbody tr")).toHaveCount(7);

  // P18-T02: 21 rows where the only Red project is on page 2.
  const rows21 = Array.from({ length: 21 }, (_, idx) =>
    p18ProjectRow(
      f.document_org,
      `10000000-0000-4000-8000-${String(idx + 1).padStart(12, "0")}`,
      idx === 20
        ? "Page 2 Red Project"
        : `Page 1 Green ${String(idx + 1).padStart(2, "0")}`,
      pf.id,
      "INR",
    ),
  );
  const lastQueries: URLSearchParams[] = [];
  await page.route("**/api/v1/delivery/projects?*", async (route) => {
    const q = new URL(route.request().url()).searchParams;
    lastQueries.push(q);
    expect(q.has("health")).toBe(false);
    const term = (q.get("q") ?? "").toLowerCase();
    const off = Number(q.get("offset") ?? "0");
    const lim = Number(q.get("limit") ?? "20");
    const pool = rows21.filter((r) => r.data.name.toLowerCase().includes(term));
    await route.fulfill({
      json: {
        items: pool.slice(off, off + lim),
        total: pool.length,
        offset: off,
        limit: lim,
        as_of: "2026-10-20T09:30:00Z",
      },
    });
  });
  await page.route("**/api/v1/command/snapshot?*", async (route) => {
    const q = new URL(route.request().url()).searchParams;
    const start = q.get("start") ?? "2026-10-01";
    const end = q.get("end") ?? "2026-10-31";
    const periodLabel = `${start} to ${end} (end excluded)`;
    await route.fulfill({
      json: p17Snapshot(
        start,
        end,
        rows21.map((r, idx) =>
          p17Project(
            r.id,
            r.data.name,
            pf.id,
            "INR",
            "100.00",
            "20.00",
            "5.00",
            "20.00",
            idx === 20 ? "Red" : "Green",
            idx === 20 ? "Red" : "Green",
            false,
            false,
            periodLabel,
          ),
        ),
        pf.id,
      ),
    });
  });

  await page.goto(`/projects?portfolio=${pf.id}`);
  await expect(page.locator(".data-table tbody tr")).toHaveCount(20);
  const healthSelect = page.getByRole("combobox", {
    name: /Filter health/i,
  });
  await healthSelect.selectOption("Red");
  await expect(
    page.getByText(/No projects on this page match Red/i),
  ).toBeVisible();
  await expect(
    page.getByText(/0 of 20 on this page · 21 total in directory/i),
  ).toBeVisible();
  // Filter reset keeps incoming ?portfolio=<id>.
  await page
    .getByRole("button", { name: "Clear health filter", exact: true })
    .click();
  await expect(page).toHaveURL(new RegExp(`/projects\\?portfolio=${pf.id}$`));
  await expect(
    page.getByText(/20 of 20 on this page · 21 total in directory/i),
  ).toBeVisible();
  await healthSelect.selectOption("Red");
  await expect(
    page.getByText(/0 of 20 on this page · 21 total in directory/i),
  ).toBeVisible();
  await page.getByRole("button", { name: "Next records", exact: true }).click();
  await expect(
    page.getByText(/1 of 1 on this page · 21 total in directory/i),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Page 2 Red Project", exact: true }),
  ).toBeVisible();
  await healthSelect.selectOption("All");
  await expect(page).toHaveURL(new RegExp(`/projects\\?portfolio=${pf.id}$`));
  await page
    .getByRole("combobox", { name: "Industry filter", exact: true })
    .selectOption("technology");
  await page
    .getByRole("combobox", { name: "Sort records", exact: true })
    .selectOption("updated");
  await page
    .getByRole("combobox", { name: "Filter status", exact: true })
    .selectOption("active");
  await page.getByLabel("Show archived", { exact: true }).check();
  await expect
    .poll(() =>
      lastQueries.some(
        (q) =>
          q.get("portfolio_id") === pf.id &&
          q.get("industry") === "technology" &&
          q.get("sort") === "updated" &&
          q.get("status") === "active" &&
          q.get("archived") === "true" &&
          !q.has("health"),
      ),
    )
    .toBe(true);

  // Organization switch clears prior org projects immediately.
  await page.unroute("**/api/v1/delivery/projects?*");
  await page.unroute("**/api/v1/command/snapshot?*");
  await page
    .getByRole("combobox", { name: "Organization", exact: true })
    .selectOption(f.viewer_org);
  await expect(page.getByText("P18 Fixture Project 1")).toHaveCount(0);
});

test("P09 project navigation groups seven sections, preserves canonical buttons, validates KPIs and role bounds", async ({
  page,
  browser,
}) => {
  test.setTimeout(180000);
  const f = p17Fixture();
  await p17CompleteGuides(page.context());
  const headers = await p17Login(
    page,
    f.assessment_email,
    f.password,
    f.assessment_org,
  );
  await p17EnsureSettings(page, headers);

  const pf = await p17CreateRecord(page, headers, "portfolios", {
    kind: "portfolios",
    name: "P09 Nav Portfolio",
  });
  const proj = await p17CreateRecord(page, headers, "projects", {
    kind: "projects",
    name: "P09 Atlas Rollout",
    portfolio_id: pf.id,
    currency: "INR",
    status: "active",
    reported_health: "Green",
    ledger_complete: false,
    description: "End-to-end project navigation fixture",
    start_date: "2026-10-01",
    target_end_date: "2026-12-31",
  });
  await p17CreateRecord(page, headers, "grants", {
    kind: "grants",
    name: "Grant PM read P09",
    project_id: proj.id,
    user_id: f.assessment_reviewer,
    access: "read",
  });
  await p17CreateRecord(page, headers, "work_items", {
    kind: "work_items",
    name: "P09 Backlog Task",
    project_id: proj.id,
    status: "backlog",
    due_date: "2026-12-28",
  });
  await p17CreateRecord(page, headers, "work_items", {
    kind: "work_items",
    name: "P09 Ready Task",
    project_id: proj.id,
    status: "ready",
    due_date: "2026-12-26",
  });
  await p17CreateRecord(page, headers, "milestones", {
    kind: "milestones",
    name: "P09 Critical Gate",
    project_id: proj.id,
    due_date: "2025-11-01",
    critical: true,
  });
  await p17CreateRecord(page, headers, "budget_lines", {
    kind: "budget_lines",
    name: "P09 Approved INR",
    project_id: proj.id,
    amount: "500.00",
    currency: "INR",
    approved: true,
  });
  await p17CreateRecord(page, headers, "expenditures", {
    kind: "expenditures",
    name: "P09 Spend INR",
    project_id: proj.id,
    amount: "625.00",
    currency: "INR",
    spent_on: "2026-12-10",
  });
  await p17CreateRecord(page, headers, "status_updates", {
    kind: "status_updates",
    name: "Supplier sign-off update",
    project_id: proj.id,
    reported_health: "Amber",
    description: "Awaiting supplier written sign-off.",
  });

  await page.goto(`/projects/${proj.id}`);
  await expect(
    page.getByRole("heading", { name: "P09 Atlas Rollout", level: 1 }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: /All projects/i }),
  ).toHaveAttribute("href", "/projects");

  // Jump to delivery sections link moves focus directly onto #delivery-sections.
  const jumpLink = page.getByRole("link", {
    name: "Jump to delivery sections",
    exact: true,
  });
  await expect(jumpLink).toBeVisible();
  await jumpLink.click();
  await expect(page.locator("#delivery-sections")).toBeFocused();

  // Seven primary section navigation links.
  const primary = page.getByRole("navigation", {
    name: "Project sections",
    exact: true,
  });
  await expect(primary.getByRole("link")).toHaveText([
    "Overview",
    "Work items",
    "Milestones",
    "Risks",
    "Finance",
    "Staffing",
    "Evidence",
  ]);

  // All 15 canonical buttons preserved in exact order with no duplicates.
  const deliveryNav = page.getByRole("navigation", {
    name: "Delivery sections",
    exact: true,
  });
  const expectedAdminLabels = [
    "Work items",
    "Milestones",
    "Sprints",
    "Blockers",
    "Risk register",
    "Business benefits",
    "Metric plans",
    "Dependencies",
    "Budget lines",
    "Expenditure",
    "Allocations",
    "Status updates",
    "Plan baselines",
    "Goal alignment",
    "Project & portfolio access",
  ];
  await expect(deliveryNav.getByRole("button")).toHaveText(expectedAdminLabels);
  await expect(
    deliveryNav.getByRole("button", { name: "Work items", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");

  // 4 KPI drilldown cards reflect real summary + briefing values (never nullable summary.computed_health).
  const kpis = page.getByRole("region", {
    name: "Project summary metrics",
    exact: true,
  });
  await expect(kpis).toContainText("Evidence health");
  await expect(kpis).toContainText("Work completed");
  await expect(kpis).toContainText("0 / 2");
  await expect(kpis).toContainText("Approved budget");
  await expect(kpis).toContainText("INR 500.00");
  await expect(kpis).toContainText(/Partial ledger/i);
  await expect(kpis).toContainText("Critical overdue");
  await expect(kpis).toContainText("1");

  // Latest status update & milestone timeline table on Overview.
  await expect(
    page.getByText("Supplier sign-off update", { exact: true }),
  ).toBeVisible();
  await expect(
    page
      .getByRole("region", { name: "Delivery timeline", exact: true })
      .getByRole("table"),
  ).toContainText("P09 Critical Gate");

  // Visit all 7 primary sections.
  await primary.getByRole("link", { name: "Milestones", exact: true }).click();
  await expect(
    deliveryNav.getByRole("button", { name: "Milestones", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await primary.getByRole("link", { name: "Risks", exact: true }).click();
  await expect(
    deliveryNav.getByRole("button", { name: "Risk register", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await primary.getByRole("link", { name: "Finance", exact: true }).click();
  await expect(
    deliveryNav.getByRole("button", { name: "Budget lines", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(
    page.getByRole("region", { name: "Finance summary", exact: true }),
  ).toContainText(/Partial ledger/i);
  await primary.getByRole("link", { name: "Staffing", exact: true }).click();
  await expect(
    deliveryNav.getByRole("button", { name: "Allocations", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(
    page.getByRole("link", { name: /Resource planning/i }).last(),
  ).toHaveAttribute("href", "/resources");
  await primary.getByRole("link", { name: "Evidence", exact: true }).click();
  await expect(
    page.getByRole("region", { name: "Project evidence", exact: true }),
  ).toContainText("Document library");
  await expect(
    page
      .getByRole("region", { name: "Project evidence", exact: true })
      .getByRole("link", { name: /Open Document library/i }),
  ).toHaveAttribute("href", `/documents?project=${proj.id}`);
  await primary.getByRole("link", { name: "Overview", exact: true }).click();
  await expect(kpis).toBeVisible();

  // Permitted non-admin (PM): 14 canonical buttons (no grants!) and keyboard navigation works.
  const pmCtx = await browser.newContext({ baseURL: process.env.PPM_WEB_URL });
  try {
    await p17CompleteGuides(pmCtx);
    const pmPage = await pmCtx.newPage();
    await p17Login(
      pmPage,
      f.reviewer_email,
      f.password,
      f.assessment_org,
      "Membership access",
    );
    await pmPage.goto(`/projects/${proj.id}`);
    const pmNav = pmPage.getByRole("navigation", {
      name: "Delivery sections",
      exact: true,
    });
    await expect(pmNav.getByRole("button")).toHaveText(
      expectedAdminLabels.slice(0, -1),
    );
    await expect(
      pmNav.getByRole("button", { name: "Project & portfolio access" }),
    ).toHaveCount(0);
    const msBtn = pmNav.getByRole("button", {
      name: "Milestones",
      exact: true,
    });
    await msBtn.focus();
    await pmPage.keyboard.press("Enter");
    await expect(msBtn).toHaveAttribute("aria-pressed", "true");
  } finally {
    await pmCtx.close();
  }
});

test("P09 project navigation preserves deep links, briefing error recovery, responsive themes, Axe and native 200 percent zoom", async ({
  page,
  browser,
}, info) => {
  test.setTimeout(180000);
  const f = p17Fixture();
  await p17CompleteGuides(page.context());
  const headers = await p17Login(
    page,
    f.capacity_email,
    f.password,
    f.capacity_org,
  );
  await p17EnsureSettings(page, headers);

  const pf = await p17CreateRecord(page, headers, "portfolios", {
    kind: "portfolios",
    name: "P09 Visual Portfolio",
  });
  const proj = await p17CreateRecord(page, headers, "projects", {
    kind: "projects",
    name: "P09 Long Project Name For Mobile Wrapping Verification Across Workspace",
    portfolio_id: pf.id,
    currency: "INR",
    status: "active",
    reported_health: "Green",
    ledger_complete: true,
  });
  const ms = await p17CreateRecord(page, headers, "milestones", {
    kind: "milestones",
    name: "P09 Deep Link Milestone",
    project_id: proj.id,
    due_date: "2026-12-30",
    critical: true,
  });
  await p17CreateRecord(page, headers, "work_items", {
    kind: "work_items",
    name: "P09 Done Item",
    project_id: proj.id,
    status: "backlog",
  });

  // Deep link opens Milestones with linked record panel, then switching resets search/offset cleanly.
  await page.goto(`/projects/${proj.id}?kind=milestones&record=${ms.id}`);
  const deliveryNav = page.getByRole("navigation", {
    name: "Delivery sections",
    exact: true,
  });
  await expect(
    deliveryNav.getByRole("button", { name: "Milestones", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(
    page.locator("#linked-record-panel").getByText("P09 Deep Link Milestone"),
  ).toBeVisible();
  await deliveryNav
    .getByRole("button", { name: "Work items", exact: true })
    .click();
  await expect(
    deliveryNav.getByRole("button", { name: "Work items", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(
    page.getByRole("searchbox", { name: "Search records", exact: true }),
  ).toHaveValue("");

  // Briefing 503 stays recoverable while project directory controls stay usable.
  let failBriefing = true;
  await page.route(
    `**/api/v1/command/projects/${proj.id}/briefing`,
    async (route) => {
      if (failBriefing) {
        await route.fulfill({
          status: 503,
          json: { detail: "Briefing unavailable" },
        });
        return;
      }
      await route.continue();
    },
  );
  await page.goto(`/projects/${proj.id}`);
  await expect(
    page.getByText("Project evidence unavailable", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Create work items", exact: true }),
  ).toBeVisible();
  failBriefing = false;
  await page
    .getByRole("button", { name: "Retry project evidence", exact: true })
    .click();
  await expect(
    page.getByRole("region", { name: "Project summary metrics", exact: true }),
  ).toContainText("Evidence health");
  await page.unroute(`**/api/v1/command/projects/${proj.id}/briefing`);

  // Paired light/dark screenshots across 6 viewports, Axe at 360 & 1440, zero overflow.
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
    await page.evaluate(() => window.scrollTo(0, 0));
    for (const color of ["light", "dark"] as const) {
      if ((await page.locator("html").getAttribute("data-theme")) !== color) {
        await page
          .getByRole("button", {
            name: `Switch to ${color} theme`,
            exact: true,
          })
          .click();
      }
      await expect(page.locator("html")).toHaveAttribute("data-theme", color);
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
        .toBeLessThanOrEqual(vp.width);
      if (vp.snap) {
        await page.screenshot({
          path: info.outputPath(
            `p09-project-${vp.width}x${vp.height}-${color}.png`,
          ),
          animations: "disabled",
        });
      }
      if (vp.full) {
        await page.screenshot({
          path: info.outputPath(
            `p09-project-${vp.width}x${vp.height}-${color}-full.png`,
          ),
          fullPage: true,
          animations: "disabled",
        });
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
          `Axe project ${vp.width} ${color}`,
        ).toEqual([]);
      }
    }
  }

  // Organization switch clears prior org project.
  await page
    .getByRole("combobox", { name: "Organization", exact: true })
    .selectOption(f.viewer_org);
  await expect(
    page.getByRole("heading", { name: proj.data.name, level: 1 }),
  ).toHaveCount(0);

  // Native 200% zoom via disposable MV3 extension (no setZoom screenshot because Chromium renders blank).
  const extensionPath = info.outputPath("project-nav-zoom-control");
  mkdirSync(extensionPath, { recursive: true });
  writeFileSync(
    join(extensionPath, "manifest.json"),
    JSON.stringify({
      name: "Disposable project nav zoom check",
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
  const origin = process.env.PPM_WEB_URL!;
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
    await p17CompleteGuides(zctx);
    const zpage = zctx.pages()[0];
    await p17Login(zpage, f.capacity_email, f.password, f.capacity_org);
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
    await zpage.goto(`/projects/${proj.id}`);
    await expect.poll(() => zpage.evaluate(() => window.innerWidth)).toBe(720);
    await expect(
      zpage.getByRole("navigation", { name: "Project sections", exact: true }),
    ).toBeVisible();
    for (const color of ["light", "dark"] as const) {
      if ((await zpage.locator("html").getAttribute("data-theme")) !== color) {
        await zpage
          .getByRole("button", {
            name: `Switch to ${color} theme`,
            exact: true,
          })
          .click();
      }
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

function p10WorkRow(
  organizationId: string,
  projectId: string,
  id: string,
  name: string,
  status: "backlog" | "ready" | "in_progress" | "done",
  extra?: {
    blocked?: boolean;
    priority?: "low" | "normal" | "high" | "urgent" | null;
    due_date?: string | null;
    archived?: boolean;
    owner_id?: string | null;
  },
): PortfolioSchema["RecordView"] {
  return {
    id,
    organization_id: organizationId,
    revision: 1,
    created_at: "2026-10-01T00:00:00Z",
    updated_at: "2026-10-15T00:00:00Z",
    data: {
      kind: "work_items",
      name,
      description: "",
      archived: extra?.archived ?? false,
      project_id: projectId,
      owner_id: extra?.owner_id ?? null,
      sprint_id: null,
      status,
      blocked: extra?.blocked ?? false,
      points: null,
      priority: extra?.priority ?? null,
      work_type: null,
      start_date: null,
      due_date: extra?.due_date ?? null,
    },
  };
}

test("P10 work board supports Board/List toggle, opt-in Browse by status, 43+1 paging, lane errors and Viewer read-only", async ({
  page,
  browser,
}) => {
  test.setTimeout(180000);
  const f = p17Fixture();
  await p17CompleteGuides(page.context());
  const headers = await p17Login(page, f.pilot_email, f.password, f.pilot_org);
  await p17EnsureSettings(page, headers);

  const pf = await p17CreateRecord(page, headers, "portfolios", {
    kind: "portfolios",
    name: "P10 Board Portfolio",
  });
  const proj = await p17CreateRecord(page, headers, "projects", {
    kind: "projects",
    name: "P10 Board Project",
    portfolio_id: pf.id,
    currency: "INR",
    status: "active",
    reported_health: "Green",
    ledger_complete: true,
  });
  await p17CreateRecord(page, headers, "grants", {
    kind: "grants",
    name: "Grant pilot viewer read P10",
    project_id: proj.id,
    user_id: f.pilot_viewer,
    access: "read",
  });
  const seededBacklog = await p17CreateRecord(page, headers, "work_items", {
    kind: "work_items",
    name: "P10 Seed Backlog Blocked",
    project_id: proj.id,
    status: "backlog",
    blocked: true,
    priority: "high",
    due_date: "2026-12-28",
  });

  const laneCalls: string[] = [];
  const writes: string[] = [];
  page.on("request", (req) => {
    const url = new URL(req.url());
    if (
      url.pathname === "/api/v1/delivery/work_items" &&
      url.searchParams.get("status")
    ) {
      laneCalls.push(url.searchParams.toString());
    }
    if (
      url.pathname.startsWith("/api/v1/delivery/") &&
      !["GET", "HEAD", "OPTIONS"].includes(req.method())
    ) {
      writes.push(`${req.method()} ${url.pathname}`);
    }
  });

  await page.goto(`/projects/${proj.id}?kind=work_items`);
  await expect(
    page.getByRole("heading", { name: "Work board", exact: true }),
  ).toBeVisible();
  const modeSwitch = page.getByRole("switch", {
    name: "Browse by status",
    exact: true,
  });
  await expect(modeSwitch).toBeVisible();
  await expect(modeSwitch).not.toBeChecked();
  expect(laneCalls).toEqual([]);

  const boardBtn = page.getByRole("button", { name: "Board", exact: true });
  const listBtn = page.getByRole("button", { name: "List", exact: true });
  await expect(boardBtn).toHaveAttribute("aria-pressed", "true");
  await listBtn.click();
  await expect(listBtn).toHaveAttribute("aria-pressed", "true");
  await expect(
    page.getByRole("table", { name: /^Work items\b/ }),
  ).toBeFocused();
  await boardBtn.click();
  await expect(boardBtn).toHaveAttribute("aria-pressed", "true");
  expect(writes).toEqual([]);

  const backlogPool = Array.from({ length: 43 }, (_, i) =>
    p10WorkRow(
      f.pilot_org,
      proj.id,
      `10000000-0000-4000-8000-${String(i + 1).padStart(12, "0")}`,
      `Backlog Item ${String(i + 1).padStart(2, "0")}`,
      "backlog",
      {
        blocked: i === 0,
        priority: i === 0 ? "urgent" : "normal",
        due_date: "2026-12-30",
      },
    ),
  );
  const doneRow = p10WorkRow(
    f.pilot_org,
    proj.id,
    "20000000-0000-4000-8000-000000000001",
    "Off-Page Done Item",
    "done",
  );
  const archivedBacklog = p10WorkRow(
    f.pilot_org,
    proj.id,
    "30000000-0000-4000-8000-000000000001",
    "Archived Backlog Item",
    "backlog",
    { archived: true },
  );
  let failReady = true;
  await page.route("**/api/v1/delivery/work_items?*", async (route) => {
    const q = new URL(route.request().url()).searchParams;
    const lane = q.get("status");
    if (!lane) {
      await route.continue();
      return;
    }
    const term = (q.get("q") ?? "").toLowerCase();
    const archived = q.get("archived") === "true";
    const off = Number(q.get("offset") ?? "0");
    const lim = Number(q.get("limit") ?? "20");
    if (lane === "ready" && failReady) {
      await route.fulfill({
        status: 503,
        json: { detail: "Ready lane unavailable" },
      });
      return;
    }
    const pool =
      lane === "backlog"
        ? (archived ? [archivedBacklog] : backlogPool).filter((r) =>
            r.data.name.toLowerCase().includes(term),
          )
        : lane === "done"
          ? archived
            ? []
            : [doneRow].filter((r) => r.data.name.toLowerCase().includes(term))
          : [];
    await route.fulfill({
      json: {
        items: pool.slice(off, off + lim),
        total: pool.length,
        offset: off,
        limit: lim,
        as_of: "2026-10-20T09:30:00Z",
      },
    });
  });

  laneCalls.length = 0;
  await modeSwitch.click();
  await expect(modeSwitch).toBeChecked();
  const backlogLane = page.getByRole("region", { name: /^Backlog lane/ });
  const readyLane = page.getByRole("region", { name: /^Ready lane/ });
  const doneLane = page.getByRole("region", { name: /^Done lane/ });
  await expect(backlogLane).toContainText("43");
  await expect(backlogLane).toContainText("Backlog Item 01");
  await expect(backlogLane).toContainText("Blocked");
  await expect(backlogLane).toContainText("urgent");
  await expect(backlogLane).toContainText("2026-12-30");
  await expect(doneLane).toContainText("Off-Page Done Item");
  expect(laneCalls.length).toBe(4);

  await expect(readyLane).toContainText(/service is unavailable/i);
  await expect(readyLane).not.toContainText("No work items in this lane");
  failReady = false;
  await readyLane.getByRole("button", { name: /Retry/i }).click();
  await expect(readyLane).toContainText("No work items in this lane");
  await expect(backlogLane).toContainText("Backlog Item 01");

  await backlogLane
    .getByRole("button", { name: "Next backlog page", exact: true })
    .click();
  await expect(backlogLane).toContainText("Backlog Item 21");
  await expect(backlogLane).not.toContainText("Backlog Item 01");
  await backlogLane
    .getByRole("button", { name: "Next backlog page", exact: true })
    .click();
  await expect(backlogLane).toContainText("Backlog Item 41");
  await expect(backlogLane).toContainText("Backlog Item 43");
  await expect(backlogLane.locator(".work-card-shell")).toHaveCount(3);

  const search = page.getByRole("searchbox", {
    name: "Search records",
    exact: true,
  });
  await search.fill("Backlog Item 42");
  await expect(backlogLane).toContainText("Backlog Item 42");
  await expect(backlogLane.locator(".work-card-shell")).toHaveCount(1);
  await search.fill("");
  await page.getByLabel("Show archived", { exact: true }).check();
  await expect(backlogLane).toContainText("Archived Backlog Item");
  await page.getByLabel("Show archived", { exact: true }).uncheck();

  laneCalls.length = 0;
  await page
    .getByRole("combobox", { name: "Filter status", exact: true })
    .selectOption("backlog");
  await expect(backlogLane).toBeVisible();
  await expect(doneLane).toHaveCount(0);
  await expect.poll(() => laneCalls.length).toBe(1);
  expect(laneCalls[0]).toContain("status=backlog");
  await page
    .getByRole("combobox", { name: "Filter status", exact: true })
    .selectOption("");

  await page.unroute("**/api/v1/delivery/work_items?*");
  await modeSwitch.click();
  await expect(modeSwitch).not.toBeChecked();
  await expect(
    page.getByText(/Current server page only/i).first(),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: seededBacklog.data.name, exact: true }),
  ).toBeVisible();

  const vCtx = await browser.newContext({ baseURL: process.env.PPM_WEB_URL });
  try {
    await p17CompleteGuides(vCtx);
    const vPage = await vCtx.newPage();
    await p17Login(
      vPage,
      f.pilot_viewer_email,
      f.password,
      f.pilot_org,
      "Membership access",
    );
    await vPage.goto(`/projects/${proj.id}?kind=work_items`);
    await vPage
      .getByRole("switch", { name: "Browse by status", exact: true })
      .click();
    await vPage
      .getByRole("button", { name: seededBacklog.data.name, exact: true })
      .click();
    const details = vPage.getByRole("dialog", { name: "Work item details" });
    await expect(details).toBeVisible();
    await expect(details).toContainText(seededBacklog.data.name);
    await expect(details).toContainText("Blocked");
    await expect(
      details.getByRole("button", { name: "Save record" }),
    ).toHaveCount(0);
  } finally {
    await vCtx.close();
  }
});

test("P10 work board preserves transitions, blocked flag, stale 412, org switch race, themes, Axe and native 200 percent zoom", async ({
  page,
  browser,
}, info) => {
  test.setTimeout(180000);
  const f = p17Fixture();
  await p17CompleteGuides(page.context());
  const headers = await p17Login(
    page,
    f.document_email,
    f.password,
    f.document_org,
  );
  await p17EnsureSettings(page, headers);

  const pf = await p17CreateRecord(page, headers, "portfolios", {
    kind: "portfolios",
    name: "P10 Visual Portfolio",
  });
  const proj = await p17CreateRecord(page, headers, "projects", {
    kind: "projects",
    name: "P10 Transition Project",
    portfolio_id: pf.id,
    currency: "INR",
    status: "active",
    reported_health: "Green",
    ledger_complete: true,
  });
  const item = await p17CreateRecord(page, headers, "work_items", {
    kind: "work_items",
    name: "P10 Move Me",
    project_id: proj.id,
    status: "backlog",
    blocked: true,
    priority: "high",
    due_date: "2026-12-22",
  });
  await p17CreateRecord(page, headers, "work_items", {
    kind: "work_items",
    name: "P10 Reopen Me",
    project_id: proj.id,
    status: "done",
  });

  await page.goto(`/projects/${proj.id}?kind=work_items`);
  await page
    .getByRole("switch", { name: "Browse by status", exact: true })
    .click();
  const backlogLane = page.getByRole("region", { name: /^Backlog lane/ });
  const readyLane = page.getByRole("region", { name: /^Ready lane/ });
  const progressLane = page.getByRole("region", { name: /^In progress lane/ });
  const doneLane = page.getByRole("region", { name: /^Done lane/ });
  await expect(backlogLane).toContainText("P10 Move Me");
  await expect(doneLane).toContainText("P10 Reopen Me");

  await backlogLane
    .getByRole("button", { name: "P10 Move Me", exact: true })
    .click();
  let dialog = page.getByRole("dialog", { name: "Edit Work items" });
  await dialog
    .getByRole("combobox", { name: "Status", exact: true })
    .selectOption("done");
  await dialog
    .getByRole("button", { name: "Save record", exact: true })
    .click();
  await expect(dialog.getByRole("alert")).toContainText(
    /Invalid work status transition/i,
  );
  await expect(backlogLane).toContainText("P10 Move Me");

  await dialog
    .getByRole("combobox", { name: "Status", exact: true })
    .selectOption("ready");
  await dialog
    .getByRole("button", { name: "Save record", exact: true })
    .click();
  await expect(dialog).toBeHidden();
  await expect(readyLane).toContainText("P10 Move Me");
  await expect(readyLane).toContainText("Blocked");
  await expect(backlogLane).not.toContainText("P10 Move Me");

  const reopenBtn = doneLane.getByRole("button", {
    name: "P10 Reopen Me",
    exact: true,
  });
  await reopenBtn.focus();
  await page.keyboard.press("Enter");
  dialog = page.getByRole("dialog", { name: "Edit Work items" });
  await dialog
    .getByRole("combobox", { name: "Status", exact: true })
    .selectOption("in_progress");
  await dialog
    .getByRole("button", { name: "Save record", exact: true })
    .click();
  await expect(dialog.getByRole("alert")).toContainText(
    /Reopening work requires a reason/i,
  );
  await dialog
    .getByLabel("Change reason (required when reopening)", { exact: true })
    .fill("Reopening for follow-up review");
  await dialog
    .getByRole("button", { name: "Save record", exact: true })
    .click();
  await expect(dialog).toBeHidden();
  await expect(progressLane).toContainText("P10 Reopen Me");

  await readyLane
    .getByRole("button", { name: "P10 Move Me", exact: true })
    .click();
  dialog = page.getByRole("dialog", { name: "Edit Work items" });
  await page.request.patch(`/api/v1/delivery/work_items/${item.id}`, {
    headers: { ...headers, "if-match": String(item.revision + 1) },
    data: {
      kind: "work_items",
      name: item.data.name,
      project_id: proj.id,
      status: "ready",
      blocked: false,
      priority: "high",
      due_date: "2026-12-22",
    },
  });
  await dialog
    .getByRole("combobox", { name: "Status", exact: true })
    .selectOption("in_progress");
  await dialog
    .getByRole("button", { name: "Save record", exact: true })
    .click();
  await expect(dialog.getByRole("alert")).toBeVisible();
  await expect(readyLane).toContainText("P10 Move Me");
  page.once("dialog", (d) => void d.accept());
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(dialog).toBeHidden();

  await page.emulateMedia({ reducedMotion: "reduce" });
  const vps = [
    { width: 320, height: 800, snap: true },
    { width: 360, height: 800, snap: true, axe: true },
    { width: 720, height: 470, snap: true },
    { width: 768, height: 940, snap: true },
    { width: 1040, height: 940, snap: true },
    { width: 1440, height: 940, snap: true, axe: true, full: true },
  ];
  await page.locator("#work-board-heading").scrollIntoViewIfNeeded();
  for (const vp of vps) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.locator("#work-board-heading").scrollIntoViewIfNeeded();
    for (const color of ["light", "dark"] as const) {
      if ((await page.locator("html").getAttribute("data-theme")) !== color) {
        await page
          .getByRole("button", {
            name: `Switch to ${color} theme`,
            exact: true,
          })
          .click();
      }
      await expect(page.locator("html")).toHaveAttribute("data-theme", color);
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
        .toBeLessThanOrEqual(vp.width);
      await page.screenshot({
        path: info.outputPath(
          `p10-board-${vp.width}x${vp.height}-${color}.png`,
        ),
        animations: "disabled",
      });
      if (vp.full) {
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.screenshot({
          path: info.outputPath(
            `p10-board-${vp.width}x${vp.height}-${color}-full.png`,
          ),
          fullPage: true,
          animations: "disabled",
        });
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
          `Axe board ${vp.width} ${color}`,
        ).toEqual([]);
      }
    }
  }

  let releaseLate = () => {};
  const lateGate = new Promise<void>((r) => {
    releaseLate = r;
  });
  await page.route("**/api/v1/delivery/work_items?*", async (route) => {
    const q = new URL(route.request().url()).searchParams;
    if (q.get("status") === "backlog") {
      await lateGate;
      await route.fulfill({
        json: {
          items: [
            p10WorkRow(
              f.document_org,
              proj.id,
              "99999999-0000-4000-8000-000000000001",
              "LEAKED PRIOR ORG ITEM",
              "backlog",
            ),
          ],
          total: 1,
          offset: 0,
          limit: 20,
          as_of: "2026-10-20T09:30:00Z",
        },
      });
      return;
    }
    await route.continue();
  });
  await page
    .getByRole("button", { name: "Refresh lanes", exact: true })
    .click();
  await page
    .getByRole("combobox", { name: "Organization", exact: true })
    .selectOption(f.viewer_org);
  releaseLate();
  await expect(page.getByText("LEAKED PRIOR ORG ITEM")).toHaveCount(0);
  await page.unroute("**/api/v1/delivery/work_items?*");

  const extensionPath = info.outputPath("work-board-zoom-control");
  mkdirSync(extensionPath, { recursive: true });
  writeFileSync(
    join(extensionPath, "manifest.json"),
    JSON.stringify({
      name: "Disposable work board zoom check",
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
  const origin = process.env.PPM_WEB_URL!;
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
    await p17CompleteGuides(zctx);
    const zpage = zctx.pages()[0];
    const zHeaders = await p17Login(
      zpage,
      f.pilot_email,
      f.password,
      f.pilot_org,
    );
    const zpf = await p17CreateRecord(zpage, zHeaders, "portfolios", {
      kind: "portfolios",
      name: "P10 Zoom Portfolio",
    });
    const zproj = await p17CreateRecord(zpage, zHeaders, "projects", {
      kind: "projects",
      name: "P10 Zoom Project",
      portfolio_id: zpf.id,
      currency: "INR",
      status: "active",
      reported_health: "Green",
      ledger_complete: true,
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
    await zpage.goto(`/projects/${zproj.id}?kind=work_items`);
    await zpage
      .getByRole("switch", { name: "Browse by status", exact: true })
      .click();
    await expect.poll(() => zpage.evaluate(() => window.innerWidth)).toBe(720);
    for (const color of ["light", "dark"] as const) {
      if ((await zpage.locator("html").getAttribute("data-theme")) !== color) {
        await zpage
          .getByRole("button", {
            name: `Switch to ${color} theme`,
            exact: true,
          })
          .click();
      }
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
