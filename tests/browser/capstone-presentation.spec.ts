import AxeBuilder from "@axe-core/playwright";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { expect, test, type Locator } from "./test";

const origin = "http://localhost:3107";
const portal = "Customer Onboarding Portal";
const mode = process.env.CAPSTONE_PRESENTATION;
test.skip(
  process.env.PPM_CAPSTONE !== "1" ||
    process.env.PPM_WEB_URL !== origin ||
    !["desktop", "projector"].includes(mode || ""),
  "Use the documented disposable rehearsal command",
);
test.use({ trace: "off", screenshot: "off", video: "off" });

test("rehearse the complete capstone presentation", async ({
  context,
  page,
}, info) => {
  test.setTimeout(120_000);
  const viewport =
    mode === "projector"
      ? { width: 1280, height: 720 }
      : { width: 1920, height: 1080 };
  await page.setViewportSize(viewport);
  const credentials = JSON.parse(
    readFileSync("artifacts/local/capstone/credentials.json", "utf8"),
  );
  const saved = JSON.parse(
    readFileSync("artifacts/local/capstone/delay-experiment.json", "utf8"),
  );
  const expectedDigest = hash(
    readFileSync("tests/fixtures/capstone-release-review.pdf"),
  );
  const external = new Set<string>();
  const errors: string[] = [];
  const consoleErrors: string[] = [];
  const checks: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });
  await context.route(/^https?:/, async (route) => {
    const target = new URL(route.request().url());
    if (target.origin === origin) {
      await route.continue();
    } else {
      external.add(target.origin);
      await route.abort("internetdisconnected");
    }
  });

  async function keyboard(control: Locator, key = "Enter") {
    await control.focus();
    await expect(control).toBeFocused();
    await page.keyboard.press(key);
  }

  async function capture(file: string, content: Locator) {
    await expect(content).toBeVisible();
    await expect
      .poll(() =>
        page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth + 1,
        ),
      )
      .toBe(true);
    await content.screenshot({
      path: info.outputPath(file),
      animations: "disabled",
    });
  }

  async function accessibility(label: string) {
    const audit = await new AxeBuilder({ page }).analyze();
    const critical = audit.violations.filter(
      (violation) =>
        violation.impact === "critical" || violation.impact === "serious",
    );
    expect(
      critical.map(({ id, nodes }) => ({
        id,
        nodes: nodes.map((node) => node.target),
      })),
      label,
    ).toEqual([]);
    checks.push(label);
  }

  await page.goto("/login");
  await page
    .getByLabel("Email address", { exact: true })
    .fill(credentials.people.asha.email);
  await page
    .getByLabel("Password", { exact: true })
    .fill(credentials.people.asha.password);
  await keyboard(page.getByRole("button", { name: "Sign in", exact: true }));
  await page.waitForURL("**/account");
  await page.goto("/portfolios");
  const card = page
    .getByRole("row")
    .filter({ hasText: "Customer Experience Portfolio" });
  await expect(card).toBeVisible();
  const chartLink = card.getByRole("link", { name: "Open command center" });
  const snapshotRoute = "**/api/v1/command/snapshot?*";
  let release: () => void = () => {};
  const hold = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(snapshotRoute, async (route) => {
    await hold;
    await route.continue();
  });
  try {
    await keyboard(chartLink);
    await expect(
      page.getByText("Loading authorized source records…"),
    ).toBeVisible();
  } finally {
    release();
    await page.unrouteAll({ behavior: "wait" });
  }
  checks.push("Dashboard loading state, then real response");
  const commandCard = page
    .locator("section.panel")
    .filter({ has: page.getByRole("heading", { name: portal, exact: true }) });
  await expect(commandCard.getByText("Health discrepancy")).toBeVisible();
  await expect(commandCard).toContainText("Reported Green");
  await expect(commandCard).toContainText("Evidence Green");
  await capture("01-portfolio-warning.png", commandCard);

  const chart = page.locator("section.chart-frame").filter({
    has: page.getByRole("heading", { name: "Portfolio evidence health" }),
  });
  await expect(
    chart.getByText(/Customer Onboarding Portal · 98.25/),
  ).toBeVisible();
  await keyboard(
    chart.getByText("View chart data table", { exact: true }),
    "Space",
  );
  await expect(chart.getByRole("table")).toContainText("98.25");
  await accessibility("Command Center chart and equivalent table");
  const warning = commandCard.getByRole("button", {
    name: "Inspect Overdue critical milestones",
    exact: true,
  });
  await keyboard(warning, "Space");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Requirements agreed");
  await expect(dialog).toContainText("Portal release");
  await page.keyboard.press("Tab");
  await expect(
    dialog.getByRole("region", { name: "Source facts" }),
  ).toBeFocused();
  await capture("02-two-critical-milestones.png", dialog);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(warning).toBeFocused();
  checks.push(
    "Keyboard opens chart and evidence; dialog contains focus; Escape restores it",
  );

  await keyboard(commandCard.getByRole("link", { name: portal, exact: true }));
  await expect(
    page.getByRole("heading", { name: portal, exact: true }),
  ).toBeVisible();
  const money = page
    .locator(".metrics-grid")
    .filter({ hasText: "Approved budget" });
  await expect(money).toContainText(/200000|200,000/);
  await expect(
    money
      .locator(".metric-card")
      .filter({ hasText: "Recorded expenditure" })
      .locator("strong"),
  ).toHaveText(/^INR (?:20,000|20000)(?:\.00)?$/);
  await expect(money).toContainText("Partial ledger · recorded entries only");
  await capture("03-budget-and-ledger.png", money);
  for (const [tab, row, value] of [
    ["Milestones", "Requirements agreed", "Actual finish: Not recorded"],
    ["Budget lines", "Portal delivery budget", "200000"],
    ["Expenditure", "Portal design workshop", "20000"],
    ["Allocations", "portal allocation", "hours per day: 4"],
  ]) {
    await keyboard(page.getByRole("button", { name: tab, exact: true }));
    const table = page.getByRole("region", {
      name: tab + " table",
      exact: true,
    });
    await expect(table.getByRole("row").filter({ hasText: row })).toContainText(
      value,
    );
    if (tab === "Allocations") {
      await expect(table).toContainText("2026-10-12");
      await expect(table).toContainText("2026-11-07");
      await capture("04-capacity-allocation.png", table);
    }
  }
  const projectURL = page.url();
  await keyboard(page.getByRole("link", { name: "Supporting documents" }));
  await keyboard(
    page.getByRole("button", {
      name: "Open Portal release review",
      exact: true,
    }),
  );
  await expect(page.getByText(expectedDigest, { exact: false })).toBeVisible();
  const download = page.waitForEvent("download");
  const downloadButton = page.getByRole("button", {
    name: "Download verified original",
  });
  await keyboard(downloadButton);
  const file = await download;
  expect(file.suggestedFilename()).toBe("portal-release-review.pdf");
  expect(hash(readFileSync((await file.path())!))).toBe(expectedDigest);
  await downloadButton.scrollIntoViewIfNeeded();
  await page.screenshot({
    path: info.outputPath("05-verified-document.png"),
    animations: "disabled",
  });
  await accessibility("Document original and preview");

  await page.goto(projectURL);
  const assistantLink = page.getByRole("link", {
    name: "Ask about this project",
  });
  await keyboard(assistantLink);
  await page.getByText("Offline records lookup", { exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Provider status", exact: true }),
  ).toBeVisible();
  const provider = await page.request.get("/api/v1/ai/status");
  expect(provider.ok()).toBe(true);
  expect((await provider.json()).enabled).toBe(false);
  const answer = page.getByRole("region", { name: "Project answer" });
  const askAttention = page.getByRole("button", {
    name: "Why does this project need attention?",
  });
  await keyboard(askAttention);
  await expect(answer).toContainText("Deterministic · no model call");
  await expect(answer).toContainText("reported Green status conflicts");
  await capture("06-deterministic-answer.png", answer);
  await accessibility("Deterministic answer and citation links");
  await keyboard(
    answer
      .getByRole("link", { name: "Requirements agreed", exact: true })
      .last(),
  );
  const citation = page.getByRole("region", {
    name: "Milestones table",
    exact: true,
  });
  await expect(
    citation.getByRole("row").filter({ hasText: "Requirements agreed" }),
  ).toContainText("Actual finish: Not recorded");
  await capture("07-milestone-citation.png", citation);
  await keyboard(assistantLink);
  await page.getByText("Offline records lookup", { exact: true }).click();
  await keyboard(
    page.getByRole("button", { name: "What changed against its baseline?" }),
  );
  await expect(answer).toContainText(
    "The frozen baseline finish was 2026-11-06",
  );
  await expect(answer).toContainText("Current forecast finish is 2026-11-06");
  await expect(answer).toContainText("Finish variance is 0 working days");
  await keyboard(answer.getByRole("link", { name: /Portal approved plan/ }));
  await expect(
    page.getByRole("heading", { name: "Immutable plan history" }),
  ).toBeVisible();
  await expect(page.getByText(/Version 1 ·/).first()).toBeVisible();

  await keyboard(page.getByRole("link", { name: "Inspect delay research" }));
  const caseStudy = page.getByRole("region", {
    name: "Held-out delay example",
  });
  await expect(caseStudy).toContainText("2025-09-01");
  await expect(caseStudy).toContainText("Ridge predicted 3.10 days");
  await expect(caseStudy).toContainText("Eventual actual 11 days");
  const comparison = page.getByRole("region", {
    name: "Model comparison table",
  });
  await expect(
    comparison.getByRole("row").filter({ hasText: "constant mean" }),
  ).toContainText("3.1667");
  await expect(
    comparison.getByRole("row").filter({ hasText: "ridge" }),
  ).toContainText("3.4375");
  await capture("08-model-comparison.png", comparison);
  await capture("09-held-out-case.png", caseStudy);
  await accessibility("Research comparison and held-out case");
  const artifact = page.waitForEvent("download");
  await keyboard(
    page.getByRole("button", { name: "Download model card & artifacts" }),
  );
  const bundle = JSON.parse(
    readFileSync((await (await artifact).path())!, "utf8"),
  );
  expect(bundle.run_id).toBe(saved.run_id);
  expect(bundle.model_card.result_hash).toBe(saved.model_card.result_hash);
  expect(consoleErrors).toEqual([]);

  // Exercise a transient assistant error only after the unmocked journey and captures.
  await page.goto(projectURL);
  await keyboard(assistantLink);
  await page.getByText("Offline records lookup", { exact: true }).click();
  await page.route(
    "**/api/v1/ai/project-answer",
    (route) =>
      route.fulfill({
        status: 503,
        json: {
          error: {
            message: "Presentation test: service temporarily unavailable.",
          },
        },
      }),
    { times: 1 },
  );
  await keyboard(askAttention);
  await expect(
    page.getByRole("alert").filter({ hasText: "temporarily unavailable" }),
  ).toBeVisible();
  await expect(answer).toHaveCount(0);
  await keyboard(askAttention);
  await expect(answer).toContainText("Deterministic · no model call");
  checks.push(
    "Injected assistant 503 displayed; retry returned a real cited answer",
  );
  expect(errors).toEqual([]);
  expect([...external]).toEqual([]);

  writeFileSync(
    info.outputPath("acceptance.json"),
    JSON.stringify(
      {
        viewport,
        checks,
        documentSha256: expectedDigest,
        runId: bundle.run_id,
        resultHash: bundle.model_card.result_hash,
        modelEnabled: false,
        externalOriginsRequested: [...external],
        unhandledPageErrors: errors,
        errorProbe:
          "One deliberately injected assistant HTTP 503 after successful captures",
      },
      null,
      2,
    ) + "\n",
  );
});

function hash(data: Buffer) {
  return createHash("sha256").update(data).digest("hex");
}
