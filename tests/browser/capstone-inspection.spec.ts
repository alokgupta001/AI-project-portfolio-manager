import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./test";

test.skip(
  process.env.PPM_CAPSTONE !== "1" ||
    process.env.PPM_WEB_URL !== "http://localhost:3107",
  "Requires the disposable capstone environment",
);
test.use({ trace: "off", screenshot: "off", video: "off" });

test("project links open grounded answers and the held-out delay research case", async ({
  page,
}, info) => {
  test.setTimeout(90_000);
  const credentials = JSON.parse(
    readFileSync("artifacts/local/capstone/credentials.json", "utf8"),
  );
  const manifest = JSON.parse(
    readFileSync("artifacts/local/capstone/manifest.json", "utf8"),
  );
  const portal = "Customer Onboarding Portal";
  const project = manifest["projects:" + portal];

  await page.goto("/login");
  await page
    .getByLabel("Email address", { exact: true })
    .fill(credentials.people.asha.email);
  await page
    .getByLabel("Password", { exact: true })
    .fill(credentials.people.asha.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.waitForURL("**/account");
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/portfolios");
  const dashboard = page.getByRole("heading", { name: "Portfolio dashboard" });
  const health = page.getByRole("region", { name: "Project health" });
  await expect(dashboard).toBeVisible();
  await expect(health).toBeVisible();
  const queue = page.getByRole("region", { name: "Needs a closer look" });
  await expect(
    queue.getByRole("link", { name: /Customer Onboarding Portal/ }),
  ).toContainText("2 overdue critical milestones");
  const unknown = health.getByRole("button", { name: /^Unknown/ });
  await unknown.focus();
  await page.keyboard.press("Enter");
  await expect(unknown).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("region", { name: "Unknown" })).toBeVisible();
  await page.getByRole("button", { name: "Clear filter" }).click();
  await page.screenshot({ path: info.outputPath("portfolio-dashboard.png") });
  for (const width of [768, 360]) {
    await page.setViewportSize({ width, height: 800 });
    await expect(
      health.getByRole("button", { name: /^At risk/ }),
    ).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
  }
  await page.screenshot({ path: info.outputPath("portfolio-mobile.png") });
  await page.setViewportSize({ width: 1280, height: 720 });
  const issues = await new AxeBuilder({ page })
    .include(".portfolio-dashboard")
    .analyze();
  expect(
    issues.violations.filter((v) =>
      ["serious", "critical"].includes(v.impact ?? ""),
    ),
  ).toEqual([]);
  await page.getByRole("button", { name: "Switch to dark theme" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  const darkIssues = await new AxeBuilder({ page })
    .include(".portfolio-dashboard")
    .analyze();
  expect(
    darkIssues.violations.filter((v) =>
      ["serious", "critical"].includes(v.impact ?? ""),
    ),
  ).toEqual([]);
  await page.getByRole("button", { name: "Switch to light theme" }).click();
  await queue.getByRole("link", { name: /Customer Onboarding Portal/ }).click();
  await expect(page.getByLabel("Portfolio", { exact: true })).toHaveValue(
    manifest["portfolios:Customer Experience Portfolio"],
  );
  await page
    .getByRole("heading", { name: portal, exact: true })
    .getByRole("link")
    .click();
  await page.getByRole("link", { name: "Ask about this project" }).click();
  await page.getByText("Offline records lookup", { exact: true }).click();
  await expect(
    page.getByRole("combobox", {
      name: "Chat project (optional)",
      exact: true,
    }),
  ).toHaveValue(project);
  const attention = page.getByRole("button", {
    name: "Why does this project need attention?",
  });
  const answer = page.getByRole("region", { name: "Project answer" });
  await attention.click();
  await expect(answer).toContainText("Deterministic · no model call");
  await expect(answer).toContainText("reported Green status conflicts");
  await expect(answer).toContainText("2 critical milestones are overdue");
  await expect(answer).toContainText("Requirements agreed was due 2026-10-14");
  await expect(answer).toContainText("Portal release was due 2026-11-06");
  await page.screenshot({ path: info.outputPath("deterministic-answer.png") });
  await answer
    .getByRole("link", { name: "Requirements agreed", exact: true })
    .last()
    .click();
  await expect(
    page
      .getByRole("region", { name: "Milestones table", exact: true })
      .getByRole("row")
      .filter({ hasText: "Requirements agreed" }),
  ).toContainText("Actual finish: Not recorded");

  await page.getByRole("link", { name: "Ask about this project" }).click();
  await page.getByText("Offline records lookup", { exact: true }).click();
  await page
    .getByRole("button", { name: "What changed against its baseline?" })
    .click();
  await expect(answer).toContainText(
    "The frozen baseline finish was 2026-11-06",
  );
  await expect(answer).toContainText("Current forecast finish is 2026-11-06");
  await expect(answer).toContainText("Finish variance is 0 working days");
  await answer
    .getByRole("link", { name: "Portal approved plan", exact: false })
    .click();
  await expect(
    page.getByText("Version 1 ·", { exact: false }).first(),
  ).toBeVisible();

  await page.getByRole("link", { name: "Ask about this project" }).click();
  await page.getByText("Offline records lookup", { exact: true }).click();
  await attention.click();
  await expect(answer).toContainText("Requirements agreed");
  await page
    .getByRole("combobox", { name: "Chat project (optional)", exact: true })
    .selectOption({ label: "Records Archive" });
  await expect(answer).toHaveCount(0);
  await page.getByText("Offline records lookup", { exact: true }).click();
  await attention.click();
  await expect(
    answer.getByRole("heading", { name: "Records Archive" }),
  ).toBeVisible();
  await expect(answer).not.toContainText("Requirements agreed");
  await page
    .getByLabel("Project question", { exact: true })
    .fill("Who should receive a promotion?");
  await page.getByRole("button", { name: "Ask project question" }).click();
  await expect(answer).toContainText("outside the supported project checks");
  await expect(answer.getByRole("link")).toHaveCount(0);

  await page.goto(`/projects/${project}`);
  await page.getByRole("link", { name: "Inspect delay research" }).click();
  const caseStudy = page.getByRole("region", {
    name: "Held-out delay example",
  });
  await expect(caseStudy).toContainText("Separate synthetic historical case");
  await expect(caseStudy).toContainText("Eventual actual");
  await expect(page.getByRole("table", { name: /MAE \(days\)/ })).toContainText(
    "constant mean",
  );
  const scenario = page.getByRole("region", { name: "Try the trained model" });
  const bugs = scenario.getByRole("spinbutton", { name: "Open bugs" });
  const predict = scenario.getByRole("button", { name: "Predict delay" });
  await expect(bugs).toHaveValue("5");
  await predict.focus();
  await page.keyboard.press("Enter");
  await expect(scenario.getByRole("status")).toContainText("3.10 days");
  await bugs.fill("15");
  await expect(scenario.getByRole("status")).toHaveCount(0);
  await page.route(
    "**/api/v1/ml/runs/*/artifacts",
    (route) =>
      route.fulfill({
        status: 404,
        json: { detail: "Saved model unavailable" },
      }),
    { times: 1 },
  );
  await predict.click();
  await expect(scenario.getByRole("alert")).toBeVisible();
  await expect(scenario.getByRole("status")).toHaveCount(0);
  await predict.click();
  await expect(scenario.getByRole("status")).toContainText("4.92 days");
  await expect(caseStudy).toContainText("Eventual actual 11 days");
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: info.outputPath("delay-prediction.png") });
});
