import { completeGuides, test, expect, type Page } from "./test";
import AxeBuilder from "@axe-core/playwright";
import { readFileSync } from "node:fs";

async function accessible(page: Page) {
  const result = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(
    result.violations.map((v) => ({
      id: v.id,
      nodes: v.nodes.map((n) => n.target),
    })),
  ).toEqual([]);
}
test("enterprise shell: themes, keyboard, responsive, gallery and permissions", async ({
  page,
}) => {
  test.setTimeout(120000);
  const fixturePath = process.env.PPM_IDENTITY_FIXTURE;
  test.skip(!fixturePath, "Use the isolated identity browser runner");
  const fixture = JSON.parse(readFileSync(fixturePath!, "utf8"));
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/login");
  await accessible(page);
  await page.getByLabel("Email address", { exact: true }).fill(fixture.email);
  await page.getByLabel("Password", { exact: true }).fill(fixture.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Active organization" }),
  ).toBeVisible();
  await page
    .getByRole("combobox", { name: "Organization", exact: true })
    .selectOption(fixture.admin_org);
  await expect(
    page.getByRole("heading", { name: "Organization members" }),
  ).toBeVisible();
  await accessible(page);
  // Confirm destructive actions without revoking this acceptance session.
  await page
    .getByRole("button", { name: "Revoke current", exact: true })
    .click();
  await expect(
    page.getByRole("dialog", { name: "Revoke session?" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Revoke current", exact: true }),
  ).toBeFocused();
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /Welcome,/ })).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(
    page.getByRole("link", { name: "Skip to main content" }),
  ).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("#main-content")).toBeFocused();
  await page.keyboard.press("Control+k");
  await expect(
    page.getByRole("dialog", { name: "Workspace commands" }),
  ).toBeVisible();
  await page.getByLabel("Find a page").fill("account");
  await page.keyboard.press("ArrowDown");
  await expect(
    page
      .getByRole("navigation", { name: "Available commands" })
      .getByRole("link", { name: "Account & access" }),
  ).toBeFocused();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Open notifications" }).click();
  await accessible(page);
  await page.keyboard.press("Escape");
  await expect(
    page.getByRole("button", { name: "Open notifications" }),
  ).toBeFocused();
  for (const theme of ["light", "dark"]) {
    if ((await page.locator("html").getAttribute("data-theme")) !== theme)
      await page
        .getByRole("button", { name: `Switch to ${theme} theme` })
        .click();
    for (const width of [360, 768, 1440]) {
      await page.setViewportSize({ width, height: 1000 });
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
      await accessible(page);
      await page.screenshot({
        path: `artifacts/local/sprint03-home-${theme}-${width}.png`,
        fullPage: true,
      });
    }
  }
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/design-system");
  await expect(
    page.getByRole("heading", { name: "Component gallery" }),
  ).toBeVisible();
  await expect(page.locator(".skeleton div").first()).toHaveCSS(
    "animation-name",
    "none",
  );
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(page.getByText("Page 2 of 2")).toBeVisible();
  await page.getByLabel("Filter Example activities").fill("governance");
  await expect(
    page.getByRole("cell", { name: "Governance review", exact: true }),
  ).toBeVisible();
  await expect(page.getByText("Page 1 of 1")).toBeVisible();
  await page.getByLabel("Filter Example activities").fill("no such item");
  await expect(
    page.getByText("No matching records. Try a different filter."),
  ).toBeVisible();
  await page.getByLabel("Filter Example activities").fill("");
  await page.getByRole("button", { name: /Activity/ }).click();
  await expect(
    page.getByRole("columnheader", { name: /Activity/ }),
  ).toHaveAttribute("aria-sort", "ascending");
  await page.getByText("View chart data table").click();
  await accessible(page);
  await page.getByRole("button", { name: "Open example drawer" }).click();
  await accessible(page);
  await page.keyboard.press("Escape");
  await expect(
    page.getByRole("button", { name: "Open example drawer" }),
  ).toBeFocused();
  await page.setViewportSize({ width: 360, height: 800 });
  await page.getByRole("button", { name: "Open navigation" }).click();
  await accessible(page);
  await page.keyboard.press("Escape");
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(360);
  await page.goto("/account");
  await page
    .getByRole("combobox", { name: "Organization", exact: true })
    .selectOption(fixture.viewer_org);
  await expect(
    page.getByRole("heading", { name: "Membership access" }),
  ).toBeVisible();
  await page.keyboard.press("Control+k");
  await expect(
    page
      .getByRole("navigation", { name: "Available commands" })
      .getByRole("link", { name: "Organization members" }),
  ).toHaveCount(0);
  await page.keyboard.press("Escape");
  await accessible(page);
  expect(errors).toEqual([]);
});

// These regressions cover domain flows; tutorial.spec.ts exercises first-run onboarding.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const read = Storage.prototype.getItem;
    Storage.prototype.getItem = function (key: string) {
      return key.startsWith("ppm-tutorial-v1:")
        ? JSON.stringify({ version: 1, status: "completed", step: 7 })
        : read.call(this, key);
    };
  });
});

test("shared shell preserves navigation through the responsive rail and keyboard drawer", async ({
  page,
}) => {
  test.setTimeout(120000);
  const fixturePath = process.env.PPM_IDENTITY_FIXTURE;
  if (!fixturePath) throw new Error("Use the isolated identity browser runner");
  const fixture = JSON.parse(readFileSync(fixturePath, "utf8")) as {
    capacity_email: string;
    capacity_org: string;
    password: string;
  };
  await page.goto("/login");
  await page
    .getByLabel("Email address", { exact: true })
    .fill(fixture.capacity_email);
  await page.getByLabel("Password", { exact: true }).fill(fixture.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page
    .getByRole("combobox", { name: "Organization", exact: true })
    .selectOption(fixture.capacity_org);
  await expect(
    page.getByRole("heading", { name: "Organization members" }),
  ).toBeVisible();

  const longName =
    "Portfolio Planning and Delivery for International Operations and Transformation — Südamerika, Europa and Asia";
  await page.goto("/account");
  await page.getByRole("button", { name: "Edit name", exact: true }).click();
  await page.getByLabel("Organization name", { exact: true }).fill(longName);
  await page
    .getByRole("button", { name: "Save organization name", exact: true })
    .click();
  await expect(
    page.getByRole("status").filter({ hasText: "Organization name saved." }),
  ).toBeVisible();
  await page.goto("/command-center");
  await expect(
    page.getByRole("heading", { name: "Command center", exact: true }),
  ).toBeVisible();

  const menu = page.getByRole("button", {
    name: "Open navigation",
    exact: true,
  });
  const nav = page.getByRole("navigation", {
    name: "Primary navigation",
    exact: true,
  });
  const main = page.locator("#main-content");
  const header = page.locator(".topbar");
  const role = page.getByRole("combobox", {
    name: "Organization",
    exact: true,
  });
  const search = page.getByRole("button", {
    name: "Search workspace commands",
    exact: true,
  });
  await expect(role.locator("option:checked")).toContainText(longName);
  const desktopPaths = await nav
    .getByRole("link")
    .evaluateAll((links) => links.map((link) => link.getAttribute("href")));
  for (const [width, rail] of [
    [1031, 205],
    [1190, 205],
    [1440, 232],
    [1500, 250],
  ]) {
    await test.step(width + "px desktop rail", async () => {
      await page.setViewportSize({ width, height: 940 });
      await expect(menu).toBeHidden();
      await expect(nav).toHaveCount(1);
      await expect(page.locator(".sidebar")).toHaveCSS("width", rail + "px");
      await expect(header).toHaveCSS("height", "68px");
      await expect(nav.locator('[aria-current="page"]')).toHaveText(
        "Command center",
      );
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
    });
  }
  for (const width of [320, 360, 768, 1030]) {
    await test.step(width + "px navigation drawer", async () => {
      await page.setViewportSize({ width, height: 800 });
      await expect(menu).toBeVisible();
      await expect(role).toBeVisible();
      await expect(search).toBeVisible();
      await expect(nav).toHaveCount(0);
      const before = await page.evaluate(() => document.body.style.overflow);
      await menu.click();
      await expect(menu).toHaveAttribute("aria-expanded", "true");
      const drawer = page.getByRole("dialog", {
        name: "Navigation",
        exact: true,
      });
      const close = drawer.getByRole("button", {
        name: "Close Navigation",
        exact: true,
      });
      await expect(
        drawer
          .getByRole("navigation", { name: "Primary navigation" })
          .locator('[aria-current="page"]'),
      ).toHaveText("Command center");
      await expect(close).toBeFocused();
      expect(
        await nav
          .getByRole("link")
          .evaluateAll((links) =>
            links.map((link) => link.getAttribute("href")),
          ),
      ).toEqual(desktopPaths);
      await page.keyboard.press("Shift+Tab");
      await expect(drawer.locator("a").last()).toBeFocused();
      await page.keyboard.press("Tab");
      await expect(close).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(drawer).toBeHidden();
      await expect(menu).toBeFocused();
      await expect(menu).toHaveAttribute("aria-expanded", "false");
      expect(await page.evaluate(() => document.body.style.overflow)).toBe(
        before,
      );
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
    });
  }
  await menu.click();
  await page.mouse.click(1028, 300);
  await expect(
    page.getByRole("dialog", { name: "Navigation", exact: true }),
  ).toBeHidden();
  await expect(menu).toBeFocused();
  await menu.click();
  await page.setViewportSize({ width: 1031, height: 800 });
  await expect(
    page.getByRole("dialog", { name: "Navigation", exact: true }),
  ).toBeHidden();
  await expect(
    nav.getByRole("link", { name: "Command center", exact: true }),
  ).toBeFocused();

  await main.focus();
  await page.keyboard.press("Control+k");
  const commands = page.getByRole("dialog", {
    name: "Workspace commands",
    exact: true,
  });
  const query = commands.getByRole("searchbox", {
    name: "Find a page",
    exact: true,
  });
  await expect(query).toBeFocused();
  await query.fill("Portfolio");
  await page.keyboard.press("Control+k");
  await expect(commands).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(commands).toBeHidden();
  await expect(main).toBeFocused();
  const notifications = page.getByRole("button", {
    name: "Open notifications",
    exact: true,
  });
  await notifications.click();
  await page.keyboard.press("Control+k");
  await expect(
    page.getByRole("dialog", { name: "Notifications", exact: true }),
  ).toBeVisible();
  await expect(commands).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(notifications).toBeFocused();
  await page.setViewportSize({ width: 360, height: 800 });
  await menu.click();
  await nav.getByRole("link", { name: "Projects", exact: true }).click();
  await expect(page).toHaveURL(/\/projects$/);
  await expect(
    page.getByRole("dialog", { name: "Navigation", exact: true }),
  ).toBeHidden();
  await page
    .getByRole("searchbox", { name: "Search records", exact: true })
    .fill("scope");
  await page.keyboard.press("Control+k");
  await expect(commands).toBeHidden();
});

test("navigation marks the most specific available route in all three organization roles", async ({
  browser,
}, info) => {
  test.setTimeout(200000);
  const fixturePath = process.env.PPM_IDENTITY_FIXTURE;
  if (!fixturePath) throw new Error("Use the isolated identity browser runner");
  const fixture = JSON.parse(readFileSync(fixturePath, "utf8")) as {
    email: string;
    password: string;
    admin_org: string;
    viewer_org: string;
    reviewer_email: string;
    assessment_org: string;
    agent_email: string;
    agent_project: string;
  };
  const common = [
    "/",
    "/projects",
    "/portfolios",
    "/resources",
    "/assessments",
    "/command-center",
    "/documents",
    "/integrations",
    "/ai",
    "/agents",
    "/ml",
    "/ml/registry",
    "/account",
    "/design-system",
  ];
  const adminOnly = ["/organization", "/account#members"];
  const origin = process.env.PPM_WEB_URL;
  if (!origin) throw new Error("Missing isolated browser origin");
  const observed: string[] = [];
  for (const [role, email, organization] of [
    ["Admin", fixture.email, fixture.admin_org],
    ["Project Manager", fixture.reviewer_email, fixture.assessment_org],
    ["Viewer", fixture.email, fixture.viewer_org],
  ]) {
    await test.step(role + " navigation destinations", async () => {
      const context = await browser.newContext({
        baseURL: origin,
        viewport: { width: 1440, height: 940 },
      });
      try {
        await completeGuides(context);
        const page = await context.newPage();
        await page.goto("/login");
        await page.getByLabel("Email address", { exact: true }).fill(email);
        await page
          .getByLabel("Password", { exact: true })
          .fill(fixture.password);
        await page
          .getByRole("button", { name: "Sign in", exact: true })
          .click();
        const selector = page.getByRole("combobox", {
          name: "Organization",
          exact: true,
        });
        await selector.selectOption(organization);
        await expect(selector.locator("option:checked")).toContainText(role);
        const nav = page.getByRole("navigation", {
          name: "Primary navigation",
          exact: true,
        });
        const paths = role === "Admin" ? [...common, ...adminOnly] : common;
        await expect(nav.getByRole("link")).toHaveCount(paths.length);
        for (const path of paths) {
          const destination = nav.locator(`a[href="${path}"]`);
          await expect(destination).toBeVisible();
          await destination.click();
          await expect(page).toHaveURL(origin + path);
          if (!path.includes("#")) {
            await expect(nav.locator('[aria-current="page"]')).toHaveCount(1);
            await expect(nav.locator('[aria-current="page"]')).toHaveAttribute(
              "href",
              path,
            );
          }
          observed.push(role + "\t" + path);
        }
        if (role !== "Admin") {
          for (const path of adminOnly)
            await expect(nav.locator(`a[href="${path}"]`)).toHaveCount(0);
          expect(
            (await page.request.get("/api/v1/organization/members")).status(),
          ).toBe(403);
        }
        await page
          .getByRole("link", { name: "Service diagnostics", exact: false })
          .click();
        await expect(page).toHaveURL(origin + "/system");
        await expect(
          page.getByRole("heading", { name: "Foundation status", exact: true }),
        ).toBeVisible();
      } finally {
        await context.close();
      }
    });
  }

  const context = await browser.newContext({
    baseURL: origin,
    viewport: { width: 1440, height: 940 },
  });
  try {
    await completeGuides(context);
    const page = await context.newPage();
    await page.goto("/login");
    await page
      .getByLabel("Email address", { exact: true })
      .fill(fixture.agent_email);
    await page.getByLabel("Password", { exact: true }).fill(fixture.password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(
      page.getByRole("button", { name: "Sign out", exact: true }),
    ).toBeVisible();
    for (const [path, name] of [
      ["/projects/" + fixture.agent_project + "/forecasts", "ML Forecasts"],
      ["/present/" + fixture.agent_project + "?step=8", "Project presentation"],
    ]) {
      await page.goto(path);
      await expect(
        page
          .getByRole("navigation", { name: "Primary navigation" })
          .locator('[aria-current="page"]'),
      ).toHaveAttribute("href", "/projects");
      await expect(
        page.locator(".topbar").getByText(name, { exact: true }),
      ).toBeVisible();
      await expect(page.getByRole("banner")).toHaveCount(1);
    }
  } finally {
    await context.close();
  }
  await info.attach("shell-navigation-by-role", {
    body: observed.join("\n"),
    contentType: "text/plain",
  });
});
