import { test, expect, completeGuides } from "./test";
import AxeBuilder from "@axe-core/playwright";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const outDir = "artifacts/local/p15-evidence";

function ensureOut() {
  mkdirSync(outDir, { recursive: true });
}

async function signIn(
  page: import("@playwright/test").Page,
  email: string,
  password: string,
  orgId: string,
) {
  await page.goto("/login");
  await page.getByLabel("Email address", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Sign out", exact: true }),
  ).toBeVisible();
  const orgSelect = page.getByRole("combobox", {
    name: "Organization",
    exact: true,
  });
  if ((await orgSelect.count()) > 0) {
    await orgSelect.selectOption(orgId);
  }
}

async function getCsrf(page: import("@playwright/test").Page) {
  const cookies = await page.context().cookies();
  return cookies.find((c) => c.name === "ppm_csrf")!.value;
}

async function setTheme(
  page: import("@playwright/test").Page,
  theme: "light" | "dark",
) {
  await page.evaluate((next) => {
    document.documentElement.setAttribute("data-theme", next);
    localStorage.setItem("ppm-theme", next);
  }, theme);
}

test("P15 nine-step presentation review-only mode guards writes, downloads, AI posts, dirty edits, pending saves and keeps outside routes intact", async ({
  browser,
}) => {
  test.setTimeout(180000);
  test.skip(
    !process.env.PPM_IDENTITY_FIXTURE,
    "Use the isolated browser runner",
  );
  ensureOut();
  const f = JSON.parse(readFileSync(process.env.PPM_IDENTITY_FIXTURE!, "utf8"));
  const context = await browser.newContext({
    viewport: { width: 1440, height: 940 },
  });
  await completeGuides(context);
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  const pageErrors: string[] = [];
  page.on("pageerror", (e) => pageErrors.push(e.message));
  const reqLog: string[] = [];
  let recordReviewOnlyReqs = false;
  const reviewOnlyReqs: { method: string; path: string }[] = [];
  page.on("request", (req) => {
    const url = new URL(req.url());
    if (url.pathname.startsWith("/api/v1/")) {
      reqLog.push(`${req.method()} ${url.pathname}`);
      if (recordReviewOnlyReqs) {
        reviewOnlyReqs.push({ method: req.method(), path: url.pathname });
      }
    }
  });

  await signIn(page, f.pilot_email, f.password, f.pilot_org);
  const csrf = await getCsrf(page);
  const apiHeaders = {
    origin: process.env.PPM_WEB_URL!,
    "x-csrf-token": csrf,
    "x-organization-id": f.pilot_org,
  };

  async function apiPost(path: string, data: Record<string, unknown>) {
    const r = await page.request.post(path, {
      headers: { ...apiHeaders, "idempotency-key": crypto.randomUUID() },
      data,
    });
    expect(r.status(), await r.text()).toBeLessThan(300);
    return r.json();
  }

  const portfolio = await apiPost("/api/v1/delivery/portfolios", {
    kind: "portfolios",
    name: "P15 disposable portfolio",
  });
  const project = await apiPost("/api/v1/delivery/projects", {
    kind: "projects",
    name: "P15 Apollo walkthrough",
    description: "Disposable project for Prompt 15 presentation checks",
    portfolio_id: portfolio.id,
    currency: "INR",
    reported_health: "Amber",
    start_date: "2026-10-01",
    target_end_date: "2026-12-30",
    forecast_end_date: "2027-01-10",
  });
  await apiPost("/api/v1/delivery/grants", {
    kind: "grants",
    name: "P15 viewer read",
    description: "Allow disposable Viewer access to P15 walkthrough project",
    archived: false,
    user_id: f.pilot_viewer,
    project_id: project.id,
    portfolio_id: null,
    access: "read",
  });
  await apiPost("/api/v1/delivery/milestones", {
    kind: "milestones",
    name: "P15 gate alpha",
    project_id: project.id,
    due_date: "2026-12-28",
    critical: true,
  });
  await apiPost("/api/v1/delivery/work_items", {
    kind: "work_items",
    name: "P15 review task",
    project_id: project.id,
    due_date: "2026-12-27",
    status: "in_progress",
  });
  await apiPost("/api/v1/delivery/budget_lines", {
    kind: "budget_lines",
    name: "P15 approved funding",
    project_id: project.id,
    amount: "100000.00",
    currency: "INR",
    approved: true,
  });
  const contentB64 = Buffer.from(
    "Prompt 15 verification document content for read-only preview.",
    "utf8",
  ).toString("base64");
  const uploaded = await apiPost("/api/v1/documents", {
    title: "P15 Charter Brief",
    category: "charter",
    project_id: project.id,
    document_id: null,
    filename: "p15-charter.txt",
    content_base64: contentB64,
  });
  const docId: string = uploaded.document.id;
  await expect
    .poll(
      async () => {
        const res = await page.request.get(`/api/v1/documents/${docId}`, {
          headers: apiHeaders,
        });
        if (!res.ok()) return "error";
        const body = await res.json();
        return body.versions?.[0]?.status ?? "unknown";
      },
      { timeout: 60000 },
    )
    .toBe("ready");

  // Capture pre-fix screenshots when requested before asserting new UI.
  await page.goto(`/present/${project.id}?step=1`);
  await expect(
    page.getByText(`${project.data.name} · Step 1 of 9`, { exact: true }),
  ).toBeVisible();
  if (process.env.P15_CAPTURE_BEFORE === "1") {
    for (const theme of ["light", "dark"] as const) {
      await setTheme(page, theme);
      for (const vp of [
        { width: 1440, height: 940 },
        { width: 360, height: 800 },
      ]) {
        await page.setViewportSize(vp);
        await page.waitForTimeout(150);
        await page.screenshot({
          path: join(outDir, `before-${theme}-${vp.width}.png`),
          fullPage: true,
        });
      }
    }
    await setTheme(page, "light");
    await page.setViewportSize({ width: 1440, height: 940 });
  }

  // Ordinary mode is the default on entry.
  const reviewToggle = page.getByRole("button", { name: /^Review only/ });
  await expect(reviewToggle).toBeVisible();
  await expect(reviewToggle).toHaveAttribute("aria-pressed", "false");

  // Named progress dots expose accessible names and aria-current="step".
  const dot1 = page.getByRole("button", {
    name: /^Step 1 of 9: Start with the portfolio/,
  });
  await expect(dot1).toHaveAttribute("aria-current", "step");

  // Step 2 (ordinary mode, Admin): Edit project is visible; test dirty-editor & pending guards.
  await page
    .getByRole("navigation", { name: "Presentation controls", exact: true })
    .getByRole("button", { name: "Next", exact: true })
    .click();
  await expect(page).toHaveURL(/step=2$/);
  await expect(
    page.getByRole("button", { name: "Edit project", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Edit project", exact: true }).click();
  const editDialog = page.getByRole("dialog", { name: "Edit Projects" });
  await expect(editDialog).toBeVisible();
  const nameInput = editDialog.getByLabel("Name", { exact: true });
  await nameInput.fill("P15 unsaved draft");
  await nameInput.press("ArrowRight");
  await expect(page).toHaveURL(/step=2$/);

  // Attempting to switch step while dirty triggers confirmation; Keep editing preserves draft.
  await page
    .getByRole("navigation", { name: "Presentation controls", exact: true })
    .getByRole("button", { name: "Next", exact: true })
    .evaluate((el) => (el as HTMLButtonElement).click());
  const discardDialog = page.getByRole("dialog", {
    name: "Discard unsaved changes?",
  });
  await expect(discardDialog).toBeVisible();
  await discardDialog
    .getByRole("button", { name: "Keep editing", exact: true })
    .click();
  await expect(page).toHaveURL(/step=2$/);
  await expect(nameInput).toHaveValue("P15 unsaved draft");

  // Attempting to toggle Review only while dirty also asks before discarding.
  await reviewToggle.evaluate((el) => (el as HTMLButtonElement).click());
  await expect(discardDialog).toBeVisible();
  await discardDialog
    .getByRole("button", { name: "Keep editing", exact: true })
    .click();
  await expect(reviewToggle).toHaveAttribute("aria-pressed", "false");
  await expect(nameInput).toHaveValue("P15 unsaved draft");

  // Attempting Exit while dirty also asks before leaving.
  await page
    .getByRole("link", { name: "Exit", exact: true })
    .evaluate((el) => (el as HTMLAnchorElement).click());
  await expect(discardDialog).toBeVisible();
  await discardDialog
    .getByRole("button", { name: "Keep editing", exact: true })
    .click();
  await expect(page).toHaveURL(/step=2$/);

  // Pending save blocks double-submit and blocks switching step or mode.
  const patchGate = {
    started: false,
    count: 0,
    release: null as (() => void) | null,
  };
  await page.route(`**/api/v1/delivery/projects/${project.id}`, async (r) => {
    if (r.request().method() === "PATCH") {
      patchGate.count += 1;
      patchGate.started = true;
      await new Promise<void>((resolve) => {
        patchGate.release = resolve;
      });
      await r.fulfill({
        status: 503,
        contentType: "application/json",
        body: JSON.stringify({ detail: "Temporary test hold" }),
      });
      return;
    }
    await r.continue();
  });
  await editDialog
    .getByRole("button", { name: "Save record", exact: true })
    .click();
  await expect.poll(() => patchGate.started).toBe(true);
  await expect(
    editDialog.getByRole("button", { name: "Saving…" }),
  ).toBeDisabled();
  await page
    .getByRole("navigation", { name: "Presentation controls", exact: true })
    .getByRole("button", { name: "Next", exact: true })
    .evaluate((el) => (el as HTMLButtonElement).click());
  await expect(
    page
      .getByRole("alert")
      .filter({ hasText: /Wait for it to finish before switching/ }),
  ).toBeVisible();
  await reviewToggle.evaluate((el) => (el as HTMLButtonElement).click());
  await expect(reviewToggle).toHaveAttribute("aria-pressed", "false");
  expect(patchGate.count).toBe(1);
  patchGate.release?.();
  await expect(
    editDialog.getByRole("alert").filter({ hasText: /unsaved values/ }),
  ).toBeVisible();
  await expect(nameInput).toHaveValue("P15 unsaved draft");
  await page.unroute(`**/api/v1/delivery/projects/${project.id}`);

  page.once("dialog", (d) => void d.accept());
  await editDialog.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(editDialog).toHaveCount(0);

  // Confirm ordinary mode shows write/download/AI controls on steps 6 and 8.
  await page.goto(`/present/${project.id}?step=6`);
  await expect(
    page.getByRole("heading", { name: "Upload evidence", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Open P15 Charter Brief", exact: true })
    .click();
  await expect(
    page.getByRole("button", {
      name: "Download verified original",
      exact: true,
    }),
  ).toBeVisible();
  await page.goto(`/present/${project.id}?step=8`);
  await expect(page.getByLabel("Message", { exact: true })).toBeVisible();
  await expect(
    page.getByText("Offline records lookup", { exact: true }),
  ).toBeVisible();

  // Enable Review only and walk all 9 steps recording network method + pathname.
  await page.goto(`/present/${project.id}?step=1`);
  await reviewToggle.click();
  await expect(reviewToggle).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText(/Local UI mode/i)).toBeVisible();
  await expect(
    page.getByText(/outside Presentation use their usual permissions/i),
  ).toBeVisible();

  recordReviewOnlyReqs = true;
  reviewOnlyReqs.length = 0;

  // Step 1
  await expect(
    page.getByRole("heading", { name: "Start with the portfolio" }),
  ).toBeVisible();
  await page
    .getByRole("navigation", { name: "Presentation controls", exact: true })
    .getByRole("button", { name: "Next", exact: true })
    .click();

  // Step 2: Edit project hidden; Project history available
  await expect(page).toHaveURL(/step=2$/);
  await expect(
    page.getByRole("button", { name: "Edit project", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Project history", exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: /^Create / })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Edit / })).toHaveCount(0);

  // Step 3 via dot click
  await page
    .getByRole("button", { name: /^Step 3 of 9: Explain evidence health/ })
    .click();
  await expect(page).toHaveURL(/step=3$/);
  await expect(
    page.getByRole("button", {
      name: /^Step 3 of 9: Explain evidence health/,
    }),
  ).toHaveAttribute("aria-current", "step");
  await expect(
    page.getByRole("heading", { name: "Evidence health", exact: true }),
  ).toBeVisible();

  // Step 4: Delivery milestones + Work items read-only modal copy
  await page.keyboard.press("ArrowRight");
  await expect(page).toHaveURL(/step=4$/);
  await expect(page.getByRole("button", { name: /^Create / })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Edit / })).toHaveCount(0);
  await page
    .getByRole("navigation", { name: "Delivery sections", exact: true })
    .getByRole("button", { name: "Work items", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "P15 review task", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "P15 review task", exact: true })
    .click();
  const readonlyModal = page.getByRole("dialog", { name: "Work item details" });
  await expect(readonlyModal).toBeVisible();
  await expect(readonlyModal).toContainText(
    "Review only is enabled; your permissions are unchanged.",
  );
  await readonlyModal
    .getByRole("button", { name: "Close", exact: true })
    .click();

  // Step 5: Budget lines read-only
  await page
    .getByRole("navigation", { name: "Presentation controls", exact: true })
    .getByRole("button", { name: "Next", exact: true })
    .click();
  await expect(page).toHaveURL(/step=5$/);
  await expect(page.getByText("P15 approved funding")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Create / })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Edit / })).toHaveCount(0);

  // Step 6: Documents metadata & preview visible; writes & download-ticket suppressed
  await page
    .getByRole("navigation", { name: "Presentation controls", exact: true })
    .getByRole("button", { name: "Next", exact: true })
    .click();
  await expect(page).toHaveURL(/step=6$/);
  await expect(
    page.locator(".presentation-stage, .presentation-guide").first(),
  ).not.toContainText("download the verified original");
  await expect(
    page.getByRole("heading", { name: "Upload evidence", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Store and process source" }),
  ).toHaveCount(0);
  await page
    .getByRole("button", { name: "Open P15 Charter Brief", exact: true })
    .click();
  await expect(
    page.getByText("Prompt 15 verification document content"),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Download verified original" }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Reprocess version" }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Cancel processing" }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Save governance" }),
  ).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Delete source" })).toHaveCount(
    0,
  );
  await expect(
    page.getByRole("button", { name: "Link released attachment" }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Purge previewed orphans" }),
  ).toHaveCount(0);

  // Step 7: Forecast GET refresh works
  await page
    .getByRole("navigation", { name: "Presentation controls", exact: true })
    .getByRole("button", { name: "Next", exact: true })
    .click();
  await expect(page).toHaveURL(/step=7$/);
  await page
    .getByRole("button", { name: "Refresh forecast", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Milestone forecast", exact: true }),
  ).toBeVisible();

  // Step 8: No composer form, no offline question POST form; deterministic briefing visible
  await page
    .getByRole("navigation", { name: "Presentation controls", exact: true })
    .getByRole("button", { name: "Next", exact: true })
    .click();
  await expect(page).toHaveURL(/step=8$/);
  await expect(
    page.locator(".presentation-stage, .presentation-guide").first(),
  ).not.toContainText("Type a question");
  await expect(page.getByLabel("Message", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Send message" })).toHaveCount(
    0,
  );
  await expect(
    page.getByRole("button", { name: "Ask project question" }),
  ).toHaveCount(0);
  await expect(
    page.getByText(/POST requests are suppressed/i).first(),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Evidence health", exact: true }),
  ).toBeVisible();
  await page.keyboard.press("Enter");

  // Step 9: Recap & Exit returns to project
  await page
    .getByRole("navigation", { name: "Presentation controls", exact: true })
    .getByRole("button", { name: "Next", exact: true })
    .click();
  await expect(page).toHaveURL(/step=9$/);
  await expect(
    page.getByRole("heading", { name: "Recap and return", exact: true }),
  ).toBeFocused();
  await expect(
    page
      .getByRole("navigation", { name: "Presentation controls", exact: true })
      .getByRole("button", { name: "Next", exact: true }),
  ).toBeDisabled();

  recordReviewOnlyReqs = false;
  const forbidden = reviewOnlyReqs.filter(
    (r) =>
      r.method !== "GET" &&
      (r.path.startsWith("/api/v1/delivery/") ||
        r.path.startsWith("/api/v1/documents/") ||
        r.path.startsWith("/api/v1/ai/chat") ||
        r.path.startsWith("/api/v1/ai/project-answer") ||
        r.path.includes("download-ticket")),
  );
  expect(forbidden, JSON.stringify(reviewOnlyReqs)).toEqual([]);

  await page.getByRole("link", { name: "Exit", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/projects/${project.id}$`));

  // Re-entry confirms Review only defaults back to OFF (not persisted).
  await page.goto(`/present/${project.id}?step=1`);
  await expect(
    page.getByRole("button", { name: /^Review only/ }),
  ).toHaveAttribute("aria-pressed", "false");

  // Independent routes retain full original capabilities (P15-T03).
  await page.goto(`/projects/${project.id}`);
  await expect(
    page.getByRole("button", { name: "Edit project", exact: true }),
  ).toBeVisible();
  await page.goto("/documents");
  await expect(
    page.getByRole("heading", { name: "Upload evidence", exact: true }),
  ).toBeVisible();
  await page.goto(`/ai?project=${project.id}`);
  await expect(page.getByLabel("Message", { exact: true })).toBeVisible();

  await context.close();

  // Restricted user (Viewer) walks all 9 steps with Review only OFF and ON.
  const viewerContext = await browser.newContext({
    viewport: { width: 1280, height: 800 },
  });
  await completeGuides(viewerContext);
  const viewerPage = await viewerContext.newPage();
  viewerPage.setDefaultTimeout(20000);
  viewerPage.on("pageerror", (e) => pageErrors.push(e.message));
  const viewerReviewReqs: { method: string; path: string }[] = [];
  let recordViewer = false;
  viewerPage.on("request", (req) => {
    const url = new URL(req.url());
    if (recordViewer && url.pathname.startsWith("/api/v1/")) {
      viewerReviewReqs.push({ method: req.method(), path: url.pathname });
    }
  });
  await signIn(viewerPage, f.pilot_viewer_email, f.password, f.pilot_org);
  await viewerPage.goto(`/present/${project.id}?step=1`);
  const viewerToggle = viewerPage.getByRole("button", { name: /^Review only/ });
  await expect(viewerToggle).toHaveAttribute("aria-pressed", "false");
  for (let s = 1; s <= 9; s += 1) {
    await expect(
      viewerPage.getByText(`Step ${s} of 9`, { exact: false }).first(),
    ).toBeVisible();
    if (s < 9) {
      await viewerPage
        .getByRole("navigation", { name: "Presentation controls", exact: true })
        .getByRole("button", { name: "Next", exact: true })
        .click();
    }
  }
  await viewerPage.goto(`/present/${project.id}?step=1`);
  await viewerToggle.click();
  await expect(viewerToggle).toHaveAttribute("aria-pressed", "true");
  recordViewer = true;
  for (let s = 1; s <= 9; s += 1) {
    await expect(viewerPage).toHaveURL(new RegExp(`step=${s}$`));
    await expect(
      viewerPage.getByRole("button", { name: /^Create / }),
    ).toHaveCount(0);
    await expect(
      viewerPage.getByRole("button", { name: /^Edit / }),
    ).toHaveCount(0);
    if (s < 9) {
      await viewerPage
        .getByRole("navigation", { name: "Presentation controls", exact: true })
        .getByRole("button", { name: "Next", exact: true })
        .click();
    }
  }
  recordViewer = false;
  expect(
    viewerReviewReqs.filter(
      (r) =>
        r.method !== "GET" &&
        (r.path.startsWith("/api/v1/delivery/") ||
          r.path.startsWith("/api/v1/documents/") ||
          r.path.startsWith("/api/v1/ai/chat") ||
          r.path.startsWith("/api/v1/ai/project-answer") ||
          r.path.includes("download-ticket")),
    ),
  ).toEqual([]);
  await viewerContext.close();

  writeFileSync(
    join(outDir, "requests.txt"),
    [...new Set(reqLog)].join("\n") + "\n",
    "utf8",
  );
  expect(pageErrors).toEqual([]);
});

test("P15 presentation visual matrix, dark stage, keyboard focus, error retry, reduced motion, Axe and native 200 percent zoom", async ({
  browser,
}) => {
  test.setTimeout(180000);
  test.skip(
    !process.env.PPM_IDENTITY_FIXTURE,
    "Use the isolated browser runner",
  );
  ensureOut();
  const f = JSON.parse(readFileSync(process.env.PPM_IDENTITY_FIXTURE!, "utf8"));
  const context = await browser.newContext({
    viewport: { width: 1440, height: 940 },
    reducedMotion: "reduce",
  });
  await completeGuides(context);
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  const pageErrors: string[] = [];
  page.on("pageerror", (e) => pageErrors.push(e.message));

  await signIn(page, f.pilot_email, f.password, f.pilot_org);

  // Error + retry on initial presentation load
  let failProject = true;
  await page.route(
    `**/api/v1/delivery/projects/${f.pilot_project}`,
    async (r) => {
      if (failProject && r.request().method() === "GET") {
        failProject = false;
        await r.fulfill({
          status: 503,
          contentType: "application/json",
          body: JSON.stringify({ detail: "Temporary load failure" }),
        });
        return;
      }
      await r.continue();
    },
  );
  await page.goto(`/present/${f.pilot_project}?step=1`);
  await expect(
    page.getByRole("heading", {
      name: "Presentation unavailable",
      exact: true,
    }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Retry presentation", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Start with the portfolio" }),
  ).toBeVisible();
  await page.unroute(`**/api/v1/delivery/projects/${f.pilot_project}`);

  // Confirm new dark stage progress navigation and Review only control exist before captures.
  await expect(
    page.getByRole("button", { name: /^Review only/ }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", {
      name: /^Step 1 of 9: Start with the portfolio/,
    }),
  ).toHaveAttribute("aria-current", "step");
  await expect(page.getByText("Visible projects")).toBeVisible();

  // Responsive & theme matrix across 320, 360, 768, 1040, 1440
  const viewports = [
    { width: 320, height: 800, save: true },
    { width: 360, height: 800, save: true },
    { width: 768, height: 1000, save: true },
    { width: 1040, height: 900, save: false },
    { width: 1440, height: 940, save: true },
  ];
  for (const theme of ["light", "dark"] as const) {
    await setTheme(page, theme);
    for (const vp of viewports) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.waitForTimeout(120);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth + 1,
      );
      expect(overflow, `Overflow at ${theme} ${vp.width}px`).toBe(true);
      if (vp.save) {
        await page.screenshot({
          path: join(outDir, `after-${theme}-${vp.width}.png`),
          fullPage: false,
        });
      }
      if (vp.width === 1440) {
        await page.screenshot({
          path: join(outDir, `after-${theme}-1440-full.png`),
          fullPage: true,
        });
      }
    }
    await page.setViewportSize({ width: 1440, height: 940 });
    expect(
      (
        await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
          .analyze()
      ).violations,
      `Axe step 1 ${theme}`,
    ).toEqual([]);
  }

  // Review only captures & Axe on steps 6 and 8
  await page.getByRole("button", { name: /^Review only/ }).click();
  for (const step of [6, 8]) {
    await page
      .getByRole("button", { name: new RegExp(`^Step ${step} of 9:`) })
      .click();
    await expect(page).toHaveURL(new RegExp(`step=${step}$`));
    await expect(page.locator("#presentation-title")).toBeFocused();
    for (const theme of ["light", "dark"] as const) {
      await setTheme(page, theme);
      await page.setViewportSize({ width: 1440, height: 940 });
      await page.waitForTimeout(150);
      await page.screenshot({
        path: join(outDir, `after-review-step${step}-${theme}-1440.png`),
        fullPage: false,
      });
      expect(
        (
          await new AxeBuilder({ page })
            .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
            .analyze()
        ).violations,
        `Axe review step ${step} ${theme}`,
      ).toEqual([]);
    }
  }

  // Save session cookies before testing expired-session 401 for the zoom context.
  const savedCookies = await context.cookies();

  // Expired session 401 redirects or blocks cleanly without leaking details
  await page.route("**/api/v1/auth/me", (r) =>
    r.fulfill({
      status: 401,
      contentType: "application/json",
      body: JSON.stringify({ detail: "Session expired" }),
    }),
  );
  await page.route("**/api/v1/auth/refresh", (r) =>
    r.fulfill({
      status: 401,
      contentType: "application/json",
      body: JSON.stringify({ detail: "Session expired" }),
    }),
  );
  await page.goto(`/present/${f.pilot_project}?step=1`);
  await expect(
    page.getByRole("link", { name: "Go to sign in", exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: /^Review only/ })).toHaveCount(
    0,
  );
  await page.unroute("**/api/v1/auth/me");
  await page.unroute("**/api/v1/auth/refresh");
  await context.close();

  // Native 200% zoom check via disposable MV3 extension (absolute path!)
  const origin = process.env.PPM_WEB_URL!;
  const extensionPath = join(process.cwd(), outDir, "zoom-ext");
  mkdirSync(extensionPath, { recursive: true });
  writeFileSync(
    join(extensionPath, "manifest.json"),
    JSON.stringify({
      name: "Disposable presentation zoom check",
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
  const zoomCtx = await browser.browserType().launchPersistentContext("", {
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
    await completeGuides(zoomCtx);
    await zoomCtx.addCookies(savedCookies);
    const zPage = zoomCtx.pages()[0];
    await zPage.goto(`/present/${f.pilot_project}?step=1`);
    await expect(
      zPage.getByRole("button", { name: /^Review only/ }),
    ).toBeVisible();
    const ext =
      zoomCtx.serviceWorkers()[0] ??
      (await zoomCtx.waitForEvent("serviceworker"));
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
    await expect.poll(() => zPage.evaluate(() => window.innerWidth)).toBe(720);
    for (const color of ["light", "dark"] as const) {
      await setTheme(zPage, color);
      await zPage.waitForTimeout(180);
      expect(
        await zPage.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth + 1,
        ),
        `Overflow at 200% zoom ${color}`,
      ).toBe(true);
      await zPage.screenshot({
        path: join(outDir, `after-zoom200-${color}-1440.png`),
        fullPage: false,
      });
    }
  } finally {
    await zoomCtx.close();
  }

  expect(pageErrors).toEqual([]);
});
