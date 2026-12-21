import { test, expect, completeGuides, type Locator } from "./test";
import AxeBuilder from "@axe-core/playwright";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";

test("resource planning preserves split capacity, snapshots, privacy and responsive access", async ({
  page,
}) => {
  test.setTimeout(120000);
  test.skip(!process.env.PPM_IDENTITY_FIXTURE, "Use isolated browser runner");
  const f = JSON.parse(readFileSync(process.env.PPM_IDENTITY_FIXTURE!, "utf8"));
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
        "x-organization-id": f.capacity_org,
        "idempotency-key": crypto.randomUUID(),
      },
      data: { kind, name: kind, ...values },
    });
    expect(r.status(), await r.text()).toBe(201);
    return r.json();
  }
  await create("settings", { timezone: "America/New_York", currency: "USD" });
  const portfolio = await create("portfolios", { name: "Capacity portfolio" });
  const project = await create("projects", {
    name: "North project",
    portfolio_id: portfolio.id,
    currency: "USD",
  });
  const second = await create("projects", {
    name: "South project",
    portfolio_id: portfolio.id,
    currency: "USD",
  });
  await page.goto("/resources");
  await expect(
    page.getByRole("heading", { name: "Resource planning", exact: true }),
  ).toBeVisible();
  async function editor(
    kind: string,
    label: string,
    name: string,
  ): Promise<Locator> {
    await page
      .getByRole("combobox", { name: "Planning records", exact: true })
      .selectOption(kind);
    await page
      .getByRole("button", {
        name: `Create ${label.toLowerCase()}`,
        exact: true,
      })
      .click();
    const dialog = page.getByRole("dialog", {
      name: `Create ${label}`,
      exact: true,
    });
    await dialog.getByLabel("Name", { exact: true }).fill(name);
    return dialog;
  }
  async function save(dialog: Locator) {
    await dialog
      .getByRole("button", { name: "Save record", exact: true })
      .click();
    await expect(dialog).not.toBeVisible();
  }
  let dialog = await editor(
    "resources",
    "Resource profiles",
    "Alex — capacity fixture",
  );
  await save(dialog);
  await page
    .getByRole("combobox", { name: "Resource profile", exact: true })
    .selectOption({ label: "Alex — capacity fixture" });
  await page.getByLabel("From date", { exact: true }).fill("2026-03-09");
  await page
    .getByLabel("Until date (excluded)", { exact: true })
    .fill("2026-03-16");
  dialog = await editor("calendars", "Working calendars", "Half time New York");
  await dialog
    .getByLabel("IANA timezone", { exact: true })
    .fill("America/New_York");
  for (const day of ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"])
    await dialog.getByLabel(`${day} hours`, { exact: true }).fill("4");
  await save(dialog);
  dialog = await editor("availability", "Availability", "2026 schedule");
  await dialog.getByLabel("Start date", { exact: true }).fill("2026-01-01");
  await dialog
    .getByLabel("End date (excluded)", { exact: true })
    .fill("2027-01-01");
  const calendarChoice = dialog.getByRole("combobox", {
    name: "Calendar version",
    exact: true,
  });
  await expect(
    calendarChoice
      .getByRole("option")
      .filter({ hasText: "Half time New York" }),
  ).toHaveCount(1);
  await calendarChoice.selectOption({
    label: (await calendarChoice
      .getByRole("option")
      .filter({ hasText: "Half time New York" })
      .textContent())!,
  });
  await save(dialog);
  for (const [id, name] of [
    [project.id, "North allocation"],
    [second.id, "South allocation"],
  ]) {
    dialog = await editor("allocations", "Allocations", name);
    await dialog.getByLabel("Start date", { exact: true }).fill("2026-03-09");
    await dialog
      .getByLabel("End date (excluded)", { exact: true })
      .fill("2026-03-16");
    await dialog
      .getByRole("combobox", { name: "Project", exact: true })
      .selectOption(id);
    await dialog
      .getByLabel("Hours per scheduled day", { exact: true })
      .fill("3");
    await save(dialog);
  }
  const metric = (label: string) =>
    page
      .locator(".metric-card")
      .filter({ has: page.getByText(label, { exact: true }) })
      .locator("strong");
  await expect(metric("Available hours")).toHaveText("20.00");
  await expect(metric("Allocated hours")).toHaveText("30.00");
  await expect(metric("Planned utilization %")).toHaveText("150.00");
  await expect(
    page.getByText("Sensitive effort is restricted", { exact: true }),
  ).toBeVisible();
  dialog = await editor("time_off", "Approved time off", "Approved leave");
  await dialog.getByLabel("Start date", { exact: true }).fill("2026-03-11");
  await dialog
    .getByLabel("End date (excluded)", { exact: true })
    .fill("2026-03-13");
  await dialog.getByLabel("Hours per scheduled day", { exact: true }).fill("4");
  await save(dialog);
  await expect(metric("Available hours")).toHaveText("12.00");
  await expect(metric("Excess hours")).toHaveText("18.00");
  dialog = await editor(
    "capacity_snapshots",
    "Allocation snapshots",
    "Approved allocation plan",
  );
  await dialog.getByLabel("Start date", { exact: true }).fill("2026-03-09");
  await dialog
    .getByLabel("End date (excluded)", { exact: true })
    .fill("2026-03-16");
  await save(dialog);
  await page
    .getByRole("button", { name: "View snapshot", exact: true })
    .click();
  await expect(
    page.getByRole("dialog").getByText("Captured daily plan", { exact: true }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await page
    .getByRole("combobox", { name: "Planning records", exact: true })
    .selectOption("allocations");
  await expect(
    page.getByRole("rowheader", { name: /^North allocation/ }),
  ).toBeVisible();
  await page.reload();
  await page
    .getByRole("combobox", { name: "Resource profile", exact: true })
    .selectOption({ label: "Alex — capacity fixture" });
  await page.getByLabel("From date", { exact: true }).fill("2026-03-09");
  await page
    .getByLabel("Until date (excluded)", { exact: true })
    .fill("2026-03-16");
  await page
    .getByRole("combobox", { name: "Planning records", exact: true })
    .selectOption("allocations");
  await expect(metric("Excess hours")).toHaveText("18.00");
  expect(
    (
      await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
        .analyze()
    ).violations.map((v) => v.id),
  ).toEqual([]);
  await page.screenshot({
    path: "artifacts/local/sprint05-resources-desktop.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 360, height: 800 });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(360);
  await page.screenshot({
    path: "artifacts/local/sprint05-resources-mobile.png",
    fullPage: true,
  });
  await page
    .getByRole("combobox", { name: "Organization", exact: true })
    .selectOption(f.viewer_org);
  await expect(
    page.getByText("Alex — capacity fixture", { exact: true }),
  ).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Create / })).toHaveCount(0);
});

import { join } from "node:path";
import type { components } from "@ppm/contracts/schema";

type CapacitySchema = components["schemas"];
const capacityFixture: {
  [date: string]: [
    available: string | null,
    allocated: string,
    excess: string | null,
    zone: string | null,
  ];
} = {
  "2026-04-29": ["8", "3", "0", "America/Los_Angeles"],
  "2026-04-30": ["0", "0.25", "0.25", "America/Los_Angeles"],
  "2026-05-01": [null, "1", null, null],
  "2026-05-02": ["0", "0", "0", "Asia/Kolkata"],
  "2026-05-03": ["0", "0", "0", "Asia/Kolkata"],
  "2026-05-04": ["4", "3", "0", "Asia/Kolkata"],
};

test("P11 resource day review preserves reconciliation, scope, focus and permissions", async ({
  browser,
}, info) => {
  test.setTimeout(120000);
  test.skip(!process.env.PPM_IDENTITY_FIXTURE, "Use isolated browser runner");
  const f = JSON.parse(readFileSync(process.env.PPM_IDENTITY_FIXTURE!, "utf8"));
  const origin = process.env.PPM_WEB_URL!;
  const directory = info.outputPath("capacity-zoom-control");
  const out = "artifacts/local/p11-capacity";
  mkdirSync(out, { recursive: true });
  mkdirSync(directory, { recursive: true });
  writeFileSync(
    join(directory, "manifest.json"),
    JSON.stringify({
      name: "Disposable capacity zoom test",
      manifest_version: 3,
      version: "1.0.0",
      permissions: ["tabs"],
      background: { service_worker: "worker.js" },
    }),
  );
  writeFileSync(
    join(directory, "worker.js"),
    "chrome.runtime.onInstalled.addListener(() => {});",
  );
  const ctx = await browser.browserType().launchPersistentContext("", {
    channel: "chromium",
    baseURL: origin,
    viewport: { width: 1440, height: 940 },
    reducedMotion: "reduce",
    ignoreDefaultArgs: ["--disable-extensions"],
    args: [
      "--disable-extensions-except=" + directory,
      "--load-extension=" + directory,
    ],
  });
  try {
    await completeGuides(ctx);
    const page = ctx.pages()[0];
    const org = page.getByRole("combobox", {
      name: "Organization",
      exact: true,
    });
    const makeRecord = (
      data: CapacitySchema["RecordView"]["data"],
    ): CapacitySchema["RecordView"] => ({
      id: crypto.randomUUID(),
      created_at: "2026-04-29T00:00:00Z",
      updated_at: "2026-04-29T00:00:00Z",
      revision: 1,
      organization_id: f.pilot_org,
      data,
    });
    const whole = makeRecord({
      kind: "resources",
      name: "Planner with a long authorized resource name",
      archived: false,
      description: "",
    });
    const partial = makeRecord({
      kind: "resources",
      name: "Partial resource fixture",
      archived: false,
      description: "",
    });
    const requests: string[] = [];
    const mutations: string[] = [];
    const pageErrors: string[] = [];
    let deny = false;
    let delay = false;

    let lateSeen = false;
    let lateDone = false;
    let releaseLate: () => void = () => {};
    const late = new Promise<void>((resolve) => {
      releaseLate = resolve;
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));
    page.on("request", (req) => {
      const url = new URL(req.url());
      if (
        url.pathname.startsWith("/api/v1/capacity/") ||
        url.pathname.startsWith("/api/v1/delivery/")
      ) {
        requests.push(req.method() + " " + url.pathname);
        if (req.method() !== "GET")
          mutations.push(req.method() + " " + url.pathname);
      }
    });
    await ctx.route(/^https?:\/\//, (route) => {
      if (new URL(route.request().url()).origin !== origin)
        return route.abort();
      return route.continue();
    });
    await page.route("**/api/v1/delivery/resources?*", (route) => {
      expect(route.request().headers()["x-organization-id"]).toBe(f.pilot_org);
      const pageView: CapacitySchema["PageView"] = {
        items: [whole, partial],
        limit: 25,
        offset: 0,
        total: 2,
        as_of: "2026-05-04T00:00:00Z",
      };
      return route.fulfill({ json: pageView });
    });
    await page.route("**/api/v1/capacity/resources/*?*", async (route) => {
      expect(route.request().method()).toBe("GET");
      expect(route.request().headers()["x-organization-id"]).toBe(f.pilot_org);
      const url = new URL(route.request().url());
      const record = url.pathname.endsWith(whole.id) ? whole : partial;
      if (deny) return route.fulfill({ status: 403, json: {} });
      const delayed = delay && record === whole;
      if (delayed) {
        lateSeen = true;
        await late;
      }
      const start = url.searchParams.get("start")!;
      const end = url.searchParams.get("end")!;
      const full = record === whole;
      const days: CapacitySchema["CapacityDay"][] = Object.entries(
        capacityFixture,
      )
        .filter(([day]) => start <= day && day < end)
        .map(([day, [available, allocated, excess, zone]]) => ({
          day,
          timezone: zone,
          calendar_id: zone ? whole.id : null,
          available_hours: available,
          allocated_hours: allocated,
          excess_hours: full ? excess : null,
          planned_percent: full && available === "8" ? "37.5" : null,
          actual_hours: null,
          actual_percent: null,
          overtime_hours: null,
          effort_complete: false,
        }));
      const summary: CapacitySchema["CapacityView"] = {
        resource_id: record.id,
        resource_name: record.data.name,
        start_date: start,
        end_date: end,
        scope: full ? "full_resource" : "visible_projects_only",
        can_manage: full,
        can_effort: full,
        days,
        weeks: [
          {
            start_date: start,
            end_date: end,
            available_hours: null,
            allocated_hours: "7.25",
            excess_hours: null,
            planned_percent: null,
          },
        ],
        available_hours: null,
        allocated_hours: "7.25",
        excess_hours: null,
        planned_percent: null,
        actual_hours: null,
        actual_percent: null,
        effort_complete: false,
        as_of: "2026-05-04T00:00:00Z",
        metric_version: "capacity-v1",
      };
      await route.fulfill({ json: summary }).catch((problem: unknown) => {
        if (!delayed) throw problem;
      });
      if (delayed) lateDone = true;
    });
    async function login(email: string) {
      await page.goto("/login");
      await page.getByLabel("Email address", { exact: true }).fill(email);
      await page.getByLabel("Password", { exact: true }).fill(f.password);
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      await expect(org).toBeVisible();
      if ((await org.inputValue()) !== f.pilot_org)
        await org.selectOption(f.pilot_org);
    }
    async function choose(id: string) {
      await page
        .getByRole("combobox", { name: "Resource profile", exact: true })
        .selectOption(id);
    }
    async function theme(color: "light" | "dark") {
      if ((await page.locator("html").getAttribute("data-theme")) !== color)
        await page
          .getByRole("button", {
            name: "Switch to " + color + " theme",
            exact: true,
          })
          .click();
    }
    await login(f.pilot_email);
    await page.goto("/resources");
    await page.getByLabel("From date", { exact: true }).fill("2026-04-29");
    await page
      .getByLabel("Until date (excluded)", { exact: true })
      .fill("2026-05-05");
    await choose(whole.id);
    const metric = (label: string) =>
      page
        .locator(".metric-card")
        .filter({ has: page.getByText(label, { exact: true }) })
        .locator("strong");
    const daily = page.getByRole("region", {
      name: "Daily capacity",
      exact: true,
    });
    const weekly = page.getByRole("region", {
      name: "Weekly capacity reconciliation",
      exact: true,
    });
    await expect(daily.getByRole("row")).toHaveCount(7);
    await expect(metric("Allocated hours")).toHaveText("7.25");
    const day = page.getByRole("button", { name: /^Thu 2026-04-30/ });
    const review = page.getByRole("heading", {
      name: "Days to review",
      exact: true,
    });
    if (!(await review.count())) {
      for (const color of ["light", "dark"] as const) {
        await theme(color);
        for (const [width, height] of [
          [360, 800],
          [1440, 940],
        ]) {
          await page.setViewportSize({ width, height });
          await page.screenshot({
            path: join(out, "before-" + color + "-" + width + ".png"),
            fullPage: true,
          });
        }
      }
      await expect
        .soft(review, "Expected Days to review")
        .toBeVisible({ timeout: 1000 });
      await expect
        .soft(day, "Expected an interactive civil day")
        .toBeVisible({ timeout: 1000 });
      await expect
        .soft(metric("Confirmed overload"), "Expected an overload summary")
        .toBeVisible({ timeout: 1000 });
      return;
    }
    const baseline = await weekly.innerText();
    const initialReads = requests.length;
    await expect(metric("Confirmed overload")).toHaveText("1 day");
    await expect(metric("Calendar coverage")).toHaveText("5 of 6 days");
    await expect(
      page.getByText("Partial timesheets: actual utilization is unknown", {
        exact: true,
      }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: /^Sat 2026-05-02/ }),
    ).toContainText("Day off");
    await expect(
      page.getByRole("button", { name: /^Fri 2026-05-01/ }),
    ).toContainText("Unknown excess");
    const openDay = async (capture?: string) => {
      await day.press("Enter");
      const dialog = page.getByRole("dialog", {
        name: "Capacity for Thu 2026-04-30",
      });
      await expect(dialog).toBeVisible();
      await expect(dialog).toContainText("America/Los_Angeles");
      await expect(dialog).toContainText("0.25 h");
      await expect(dialog).toContainText("0.00 h");
      await expect(dialog).toContainText("Over capacity");
      if (capture) await page.screenshot({ path: join(out, capture) });
      await page.keyboard.press("Escape");
      await expect(day).toBeFocused();
    };
    await openDay();
    await page
      .getByRole("button", { name: "Over capacity (1)", exact: true })
      .press("Enter");
    await expect(
      page.getByRole("heading", { name: "Daily capacity", exact: true }),
    ).toBeFocused();
    await expect(daily.getByRole("row")).toHaveCount(2);
    await expect(daily.getByRole("caption")).toContainText("Over capacity");
    await expect(daily.getByRole("row", { name: /2026-04-30/ })).toContainText(
      "0.25",
    );
    await page
      .getByRole("button", { name: "Unknown excess (1)", exact: true })
      .press("Enter");
    await expect(daily.getByRole("row", { name: /2026-05-01/ })).toBeVisible();
    expect(await weekly.innerText()).toBe(baseline);
    await expect(metric("Allocated hours")).toHaveText("7.25");
    await expect(
      page.getByRole("group", { name: "Daily heatmap" }).getByRole("button"),
    ).toHaveCount(6);
    await page
      .getByRole("button", { name: "All days (6)", exact: true })
      .press("Enter");
    await expect(daily.getByRole("row")).toHaveCount(7);
    expect(requests.length).toBe(initialReads);
    for (const color of ["light", "dark"] as const) {
      await theme(color);
      for (const width of [320, 360, 720, 768, 1040, 1440]) {
        await page.setViewportSize({
          width,
          height: width === 720 ? 470 : width <= 360 ? 800 : 940,
        });
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth),
        ).toBeLessThanOrEqual(width + 1);
        await day.scrollIntoViewIfNeeded();
        if (width === 360 || width === 1440)
          await openDay("day-" + color + "-" + width + ".png");
        await page.screenshot({
          path: join(out, color + "-" + width + ".png"),
          fullPage: false,
        });
        if (width === 1440)
          await page.screenshot({
            path: join(out, color + "-1440-full.png"),
            fullPage: true,
          });
      }
      const axe = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
        .analyze();
      expect(axe.violations.map((v) => v.id)).toEqual([]);
    }
    const ext =
      ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent("serviceworker"));
    const zoom = await ext.evaluate(async (address) => {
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
      const [tab] = await tabs.query({ url: address + "/*" });
      if (tab?.id === undefined) throw new Error("Test browser tab missing");
      await tabs.setZoom(tab.id, 2);
      return tabs.getZoom(tab.id);
    }, origin);
    expect(zoom).toBe(2);
    await expect.poll(() => page.evaluate(() => innerWidth)).toBe(720);
    for (const color of ["light", "dark"] as const) {
      await theme(color);
      await openDay();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(721);
    }

    delay = true;
    await page.getByLabel("From date", { exact: true }).fill("2026-04-30");
    await expect.poll(() => lateSeen).toBe(true);
    await choose(partial.id);
    await expect(
      page.getByRole("heading", {
        name: "Partial resource fixture: capacity heatmap",
      }),
    ).toBeVisible();
    releaseLate();
    await expect.poll(() => lateDone).toBe(true);
    await expect(
      page.getByText(whole.data.name + ": capacity heatmap", { exact: true }),
    ).toHaveCount(0);
    await expect(metric("Confirmed overload")).toHaveText("Unknown");
    await expect(
      page.getByRole("button", { name: /^Over capacity/ }),
    ).toBeDisabled();
    await expect(
      page.getByRole("button", { name: "All days (5)", exact: true }),
    ).toHaveAttribute("aria-pressed", "true");
    await expect(
      daily.getByRole("rowheader", { name: "2026-04-29" }),
    ).toHaveCount(0);
    deny = true;
    await page
      .getByLabel("Until date (excluded)", { exact: true })
      .fill("2026-05-04");
    await expect(
      page.getByText("Staffing could not load", { exact: true }),
    ).toBeVisible();
    await expect(review).toHaveCount(0);
    deny = false;
    await page.getByRole("button", { name: "Reload", exact: true }).click();
    await expect(review).toBeVisible();
    expect(pageErrors).toEqual([]);
    expect(mutations).toEqual([]);
    writeFileSync(join(out, "requests.txt"), requests.join("\n"));
  } finally {
    await ctx.close();
  }
});
