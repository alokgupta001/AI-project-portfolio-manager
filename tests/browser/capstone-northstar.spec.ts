import AxeBuilder from "@axe-core/playwright";
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "./test";

test.skip(
  process.env.PPM_CAPSTONE !== "1" ||
    !["http://localhost:3107", "http://localhost:3108"].includes(
      process.env.PPM_WEB_URL || "",
    ),
  "Requires the isolated capstone demo",
);
test.use({ trace: "off", screenshot: "off", video: "off" });

const projectName = "Customer Onboarding Portal";
const healthQuestion = "Why does this project have this health status?";

async function portal(page: Page) {
  const privateDir =
    process.env.PPM_CAPSTONE_FIXTURES || "artifacts/local/capstone";
  const { people } = JSON.parse(
    readFileSync(`${privateDir}/credentials.json`, "utf8"),
  );
  const keys = JSON.parse(readFileSync(`${privateDir}/manifest.json`, "utf8"));
  await page.goto("/login");
  await page
    .getByLabel("Email address", { exact: true })
    .fill(people.asha.email);
  await page.getByLabel("Password", { exact: true }).fill(people.asha.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.waitForURL("**/account");
  const path = `/projects/${keys["projects:" + projectName]}`;
  await page.goto(path);
  await expect(
    page.getByRole("heading", { name: projectName, exact: true }),
  ).toBeVisible();
  return path;
}

test("Northstar health, persisted delivery edits, fresh answers and model inference agree", async ({
  page,
}, info) => {
  test.setTimeout(90_000);
  page.setDefaultTimeout(10_000);
  await page.route(
    "**/api/v1/command/projects/*/briefing",
    (route) =>
      route.fulfill({
        status: 503,
        json: { detail: "Evidence temporarily unavailable" },
      }),
    { times: 1 },
  );
  const path = await portal(page);
  await expect(
    page.getByRole("heading", { name: "Project evidence unavailable" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Retry project evidence" }).click();
  const health = page.getByRole("region", {
    name: "Evidence health",
    exact: true,
  });
  const forecast = page.getByRole("region", {
    name: "Milestone forecast",
    exact: true,
  });
  const answer = page.getByRole("region", {
    name: "Project answer",
    exact: true,
  });
  const milestones = page.getByRole("button", {
    name: "Milestones",
    exact: true,
  });
  const workItems = page.getByRole("button", {
    name: "Work items",
    exact: true,
  });
  const editTask = () =>
    page
      .getByRole("button", {
        name: "Edit Confirm onboarding requirements",
        exact: true,
      })
      .click();
  const editGate = () =>
    page
      .getByRole("button", { name: "Edit Requirements agreed", exact: true })
      .click();
  const dialog = page.getByRole("dialog");
  const actual = dialog.getByLabel("Actual finish", { exact: true });
  const blocked = dialog.getByRole("checkbox", {
    name: "Blocked",
    exact: true,
  });
  let previousDate: string | undefined;
  let previousBlocked: boolean | undefined;

  async function save() {
    await dialog
      .getByRole("button", { name: "Save record", exact: true })
      .click();
    await expect(dialog).toBeHidden();
    await expect(
      page.getByText("Record saved.", { exact: true }),
    ).toBeVisible();
  }

  await expect(health).toContainText("98.25 health points");
  await health.getByText("Show health evidence").click();
  await expect(
    health.getByText("2 overdue critical milestones.", { exact: true }),
  ).toBeVisible();
  await expect(health.getByText("Capacity component · 25%")).toBeVisible();
  await expect(forecast).toContainText("Pilot readiness review");
  const time = forecast.locator("time").last();
  const before = await time.getAttribute("datetime");
  await expect(time).toBeVisible();
  await expect(forecast).toContainText("Synthetic training data");
  await forecast.getByRole("button", { name: "Refresh forecast" }).click();
  await expect(time).not.toHaveAttribute("datetime", before || "");
  await page.screenshot({ path: info.outputPath("northstar-briefing.png") });

  await page.getByRole("link", { name: "Ask about this project" }).click();
  await page.getByText("Offline records lookup", { exact: true }).click();
  await page.getByRole("button", { name: healthQuestion, exact: true }).click();
  await expect(answer).toContainText("Evidence health is Green");
  await expect(answer).toContainText("2 critical milestones are overdue");
  await expect(answer).toContainText(
    "Capacity component (25%) is 0.0 risk points",
  );
  await page
    .getByRole("button", {
      name: "Which overdue tasks need attention first, and why?",
    })
    .click();
  await expect(answer).toContainText("Confirm onboarding requirements");
  await page
    .getByLabel("Project question", { exact: true })
    .fill("Who owns that task?");
  await page.getByRole("button", { name: "Ask project question" }).click();
  await expect(answer).toContainText(
    "Confirm onboarding requirements is assigned to Priya Manager",
  );

  for (const [prompt, expected] of [
    ["Give me a 30-second status update.", "3 open work item(s)"],
    [
      "What is the next milestone, and what could put it at risk?",
      "Pilot readiness review",
    ],
    ["What changed since the last update?", "Portal weekly update"],
  ]) {
    await page.getByRole("button", { name: prompt, exact: true }).click();
    await expect(answer).toContainText(expected);
  }

  try {
    await page.goto(path);
    await milestones.click();
    await editGate();
    previousDate = await actual.inputValue();
    const changed = previousDate ? "" : "2026-10-14";
    await actual.fill(changed);
    await save();
    await expect(
      health.getByText(
        changed
          ? "1 overdue critical milestone."
          : "2 overdue critical milestones.",
        { exact: true },
      ),
    ).toBeVisible();
    await page.reload();
    await expect(health).toContainText(
      changed
        ? "1 overdue critical milestone."
        : "2 overdue critical milestones.",
    );
    await page.getByRole("link", { name: "Ask about this project" }).click();
    await page.getByText("Offline records lookup", { exact: true }).click();
    await page
      .getByRole("button", { name: healthQuestion, exact: true })
      .click();
    await expect(answer).toContainText(
      changed
        ? "One critical milestone is overdue"
        : "2 critical milestones are overdue",
    );

    await page.goto(path);
    await workItems.click();
    await editTask();
    previousBlocked = await blocked.isChecked();
    await blocked.setChecked(!previousBlocked);
    await save();
    const blockedCount = previousBlocked ? "0" : "1";
    await expect(
      forecast.getByText("Blocked open work").locator(".."),
    ).toContainText(blockedCount);
    await page.reload();
    await expect(
      forecast.getByText("Blocked open work").locator(".."),
    ).toContainText(blockedCount);
    await page.getByRole("link", { name: "Ask about this project" }).click();
    await page.getByText("Offline records lookup", { exact: true }).click();
    await page
      .getByRole("button", {
        name: "What does the ML result tell me about this project?",
      })
      .click();
    await expect(answer).toContainText(
      `${blockedCount} blocked open work items.`,
    );
  } finally {
    await page.goto(path);
    if (previousBlocked !== undefined) {
      await editTask();
      await blocked.setChecked(previousBlocked);
      await save();
    }
    if (previousDate !== undefined) {
      await milestones.click();
      await editGate();
      await actual.fill(previousDate);
      await save();
    }
  }
});

test("the guided route exposes every live step and keeps the project on exit and restart", async ({
  page,
}, info) => {
  test.setTimeout(100_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  const path = await portal(page);
  await page
    .getByRole("link", { name: "Present project", exact: true })
    .click();
  await expect(page).toHaveURL(/\/present\//);
  const guide = page.locator(".presentation-guide");
  const next = guide.getByRole("button", { name: "Next", exact: true });
  const stepTitle = guide.getByRole("heading");
  await expect(stepTitle).toHaveText("Start with the portfolio");
  await expect(guide).toContainText("Step 1 of 9");
  const filters = page.getByRole("region", {
    name: "Project health",
    exact: true,
  });
  await filters.getByRole("button", { name: /^On track/ }).click();
  await page.getByRole("button", { name: "Clear filter" }).click();
  await expect(guide.getByRole("button", { name: "Back" })).toBeDisabled();
  await stepTitle.focus();
  await page.keyboard.press("ArrowRight");
  await expect(stepTitle).toHaveText("Open the project overview");
  await page.getByRole("button", { name: "Project history" }).click();
  await expect(
    page.getByRole("dialog", { name: "Change history" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Close Change history" }).click();
  await next.click();
  await expect(stepTitle).toHaveText("Explain evidence health");
  await page.getByText("Show health evidence", { exact: true }).click();
  await expect(
    page.getByText("Capacity component · 25%", { exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(guide).toContainText("Step 3 of 9");
  await expect(stepTitle).toBeFocused();
  await page.screenshot({
    path: info.outputPath("northstar-presentation.png"),
  });

  await next.click();
  await expect(
    page.getByRole("region", { name: "Milestones table", exact: true }),
  ).toContainText("Pilot readiness review");
  await page.getByRole("button", { name: "Work items", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Work board" })).toBeVisible();
  await next.click();
  await expect(
    page.getByRole("region", { name: "Budget lines table", exact: true }),
  ).toContainText("Portal delivery budget");
  await page.getByRole("button", { name: "Expenditure", exact: true }).click();
  await expect(
    page.getByRole("region", { name: "Expenditure table", exact: true }),
  ).toContainText("Portal design workshop");
  await page.getByRole("button", { name: "Allocations", exact: true }).click();
  await expect(
    page.getByRole("region", { name: "Allocations table", exact: true }),
  ).toContainText("capstone pilot allocation");
  await next.click();
  await page
    .getByRole("button", { name: "Open Portal release review", exact: true })
    .click();
  const download = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Download verified original" })
    .click();
  expect((await download).suggestedFilename()).toBe(
    "portal-release-review.pdf",
  );
  await next.click();
  await page.getByText("Model evaluation", { exact: true }).click();
  await expect(page.getByText(/Brier loss 0.140 versus 0.240/)).toBeVisible();
  await page.getByRole("button", { name: "Refresh forecast" }).click();
  await next.click();
  await page.getByText("Offline records lookup", { exact: true }).click();
  await page.getByRole("button", { name: healthQuestion, exact: true }).click();
  await expect(
    page.getByRole("region", { name: "Project answer" }),
  ).toContainText("Evidence health is Green");
  await page.getByRole("textbox", { name: "Message" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(guide).toContainText("Step 8 of 9");
  await next.click();
  await expect(stepTitle).toHaveText("Recap and return");
  await expect(next).toBeDisabled();
  await guide.getByRole("button", { name: "Back" }).click();
  await expect(guide).toContainText("Step 8 of 9");
  await guide.getByRole("link", { name: "Exit", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(path + "$"));
  await page
    .getByRole("link", { name: "Present project", exact: true })
    .click();
  await expect(guide).toContainText("Step 1 of 9");
  await next.click();
  await guide.getByRole("button", { name: "Restart", exact: true }).click();
  await expect(guide).toContainText("Step 1 of 9");
  for (const width of [360, 768]) {
    await page.setViewportSize({ width, height: 700 });
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
      .toBeLessThanOrEqual(width);
  }
  const issues = await new AxeBuilder({ page })
    .include(".presentation-guide")
    .analyze();
  expect(
    issues.violations.filter((violation) =>
      ["serious", "critical"].includes(violation.impact || ""),
    ),
  ).toEqual([]);
});
