import { test, expect, completeGuides, type Page } from "./test";
import AxeBuilder from "@axe-core/playwright";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { components } from "@ppm/contracts/schema";

type S = components["schemas"];
const stamp = "2026-10-20T09:30:00Z";
const digest = "a".repeat(64);
const navigation = (page: Page) =>
  page.getByRole("navigation", { name: "History and model registry" });
const region = (page: Page) =>
  page.getByRole("region", { name: "Model card", exact: true });
async function changeTheme(page: Page, theme: "light" | "dark") {
  if ((await page.locator("html").getAttribute("data-theme")) !== theme)
    await page
      .getByRole("button", {
        name: "Switch to " + theme + " theme",
        exact: true,
      })
      .click();
}

test("P20 history and registry compare authorized evaluation evidence and preserve workflows", async ({
  browser,
}, info) => {
  test.setTimeout(210000);
  test.skip(!process.env.PPM_IDENTITY_FIXTURE, "Use isolated browser runner");
  const f: {
    ai_email: string;
    ai_org: string;
    viewer_org: string;
    password: string;
  } = JSON.parse(readFileSync(process.env.PPM_IDENTITY_FIXTURE!, "utf8"));
  const origin = process.env.PPM_WEB_URL!;
  const out = "artifacts/local/p20-models";
  const extension = info.outputPath("models-zoom-control");
  mkdirSync(out, { recursive: true });
  mkdirSync(extension, { recursive: true });
  writeFileSync(
    join(extension, "manifest.json"),
    JSON.stringify({
      name: "Disposable models zoom test",
      manifest_version: 3,
      version: "1.0.0",
      permissions: ["tabs"],
      background: { service_worker: "worker.js" },
    }),
  );
  writeFileSync(
    join(extension, "worker.js"),
    "chrome.runtime.onInstalled.addListener(() => {});",
  );
  const ctx = await browser.browserType().launchPersistentContext("", {
    channel: "chromium",
    baseURL: origin,
    viewport: { width: 1440, height: 940 },
    reducedMotion: "reduce",
    ignoreDefaultArgs: ["--disable-extensions"],
    args: [
      "--disable-extensions-except=" + extension,
      "--load-extension=" + extension,
    ],
  });
  try {
    await completeGuides(ctx);
    const page = ctx.pages()[0];
    page.setDefaultTimeout(10000);
    let remote = 0;
    await ctx.route(/^https?:\/\//, (route) => {
      if (new URL(route.request().url()).origin === origin)
        return route.continue();
      remote++;
      return route.abort();
    });
    await page.goto("/login");
    await page.getByLabel("Email address", { exact: true }).fill(f.ai_email);
    await page.getByLabel("Password", { exact: true }).fill(f.password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    const org = page.getByRole("combobox", {
      name: "Organization",
      exact: true,
    });
    await expect(org).toBeVisible();
    if ((await org.inputValue()) !== f.ai_org) {
      const switched = page.waitForResponse(
        (response) =>
          response.url().endsWith("/api/v1/auth/switch") &&
          response.request().method() === "POST",
      );
      await org.selectOption(f.ai_org);
      expect((await switched).status()).toBe(200);
    }
    await expect(
      page.getByRole("heading", { name: "Organization members", exact: true }),
    ).toBeVisible();
    const csrf = (await ctx.cookies()).find(
      (c) => c.name === "ppm_csrf",
    )!.value;
    const headers = {
      origin,
      "x-organization-id": f.ai_org,
      "x-csrf-token": csrf,
    };
    async function create(
      data: Record<string, unknown> & { kind: string },
    ): Promise<S["RecordView"]> {
      const res = await page.request.post("/api/v1/delivery/" + data.kind, {
        headers: { ...headers, "idempotency-key": crypto.randomUUID() },
        data,
      });
      expect(res.status(), await res.text()).toBe(201);
      return res.json();
    }
    const settings = await page.request.get(
      "/api/v1/delivery/settings?limit=100",
      { headers },
    );
    expect(settings.status(), "Authorized disposable settings lookup").toBe(
      200,
    );
    const current: S["PageView"] = await settings.json();
    if (!current.items.length)
      await create({
        kind: "settings",
        name: "Evaluation settings",
        timezone: "UTC",
        currency: "USD",
      });
    const portfolio = await create({
      kind: "portfolios",
      name: "Evaluation portfolio",
    });
    const projectFields = {
      kind: "projects",
      name: "Evaluation project",
      portfolio_id: portfolio.id,
      currency: "USD",
      start_date: "2026-10-01",
      target_end_date: "2026-11-01",
    };
    const project = await create(projectFields);
    const sameName = await create(projectFields);
    expect(sameName.id).not.toBe(project.id);
    const history: S["MLHistoryView"] = {
      id: crypto.randomUUID(),
      project_id: project.id,
      name: "Disposable history",
      created_at: stamp,
      digest,
      manifest: { lineage: "synthetic" },
      version: 1,
      withdrawn: false,
    };
    const dataset: S["DatasetView"] = {
      id: crypto.randomUUID(),
      history_id: history.id,
      project_id: project.id,
      digest,
      created_at: stamp,
      manifest: {
        target: "delay",
        lineage: "synthetic",
        eligibility: "demo_only",
      },
    };
    const delay: S["RunView"] = {
      id: crypto.randomUUID(),
      project_id: project.id,
      dataset_id: dataset.id,
      created_at: stamp,
      status: "succeeded",
      card: {
        target: "delay",
        lineage: "synthetic",
        eligibility: "demo_only",
        selected: "ridge",
        counts: { train: 50, validation: 20, test: 20 },
        reasons: [],
        limitations: ["No models are released."],
        promotion: "BLOCKED — models disabled",
        baseline_comparison: { metric: "mae", baseline: 1, selected: 3 },
        candidates: {
          constant_mean: { validation: { mae: 5 }, test: { mae: 1 } },
          ridge: { validation: { mae: 0 }, test: { mae: 3 } },
          random_forest: { validation: { mae: 2 }, test: { mae: null } },
        },
      },
    };
    const overrun: S["RunView"] = {
      ...delay,
      id: crypto.randomUUID(),
      card: {
        target: "overrun",
        lineage: "real",
        eligibility: "BLOCKED",
        selected: "ridge",
        candidates: { ridge: { validation: { mae: 0 }, test: { mae: null } } },
      },
    };
    const risk: S["RunView"] = {
      ...delay,
      id: crypto.randomUUID(),
      card: {
        target: "risk",
        lineage: "synthetic",
        selected: "logistic",
        baseline_comparison: { metric: "brier", baseline: 0.4, selected: 0.3 },
        candidates: {
          constant_prior: {
            validation: { brier: 0.5 },
            test: { brier: 0.4, pr_auc: 0, recall: 0 },
          },
          logistic: {
            validation: { brier: 0.1 },
            test: { brier: 0.3, pr_auc: 0.2, recall: 0.3 },
          },
          random_forest: {
            validation: { brier: 0.2 },
            test: { brier: 0, pr_auc: 1, recall: 1 },
          },
        },
      },
    };
    const makeModel = (
      run_id: string,
      project_id = project.id,
    ): S["RegistryView"] => ({
      id: crypto.randomUUID(),
      run_id,
      project_id,
      state: "candidate",
      revision: 3,
      head_revision: 2,
      current_id: null,
      created_at: stamp,
      eligibility: {
        contract: "model-eligibility-v1",
        evidence_digest: digest,
        promotion_enabled: false,
        serving_enabled: false,
        status: "BLOCKED",
        reasons: ["models_disabled"],
      },
      evidence: {
        contract: "model-eligibility-v1",
        artifact_hash: digest,
        baseline: {},
        calibration: {},
        card_hash: digest,
        code_hash: digest,
        dataset_hash: digest,
        dataset_id: dataset.id,
        entity: "project",
        history_id: history.id,
        horizon_days: 30,
        library_versions: {},
        lineage: "synthetic",
        metrics: {},
        run_id,
        serve_schema_hash: digest,
        source_hash: digest,
        source_provenance: {},
        split_policy: {},
        target: "delay",
        train_schema_hash: digest,
        units: "calendar_days",
      },
    });
    const mismatch = makeModel(delay.id, sameName.id);
    let match = makeModel(delay.id);
    const missing = makeModel(crypto.randomUUID());
    let unavailable = true;
    let stalled = false;
    let intercepted = false;
    let completed = false;
    let release: () => void = () => {};
    const hold = new Promise<void>((resolve) => {
      release = resolve;
    });
    let conflict = true;
    let empty = false;
    let registryEmpty = false;
    let delayedWrite = false;
    let finishWrite: () => void = () => {};
    const holdWrite = new Promise<void>((resolve) => {
      finishWrite = resolve;
    });
    let registryReads = 0;
    let runPostStarted = false;
    let releaseRun: () => void = () => {};
    const holdRun = new Promise<void>((resolve) => {
      releaseRun = resolve;
    });
    let statusProbe: "initial" | "poll" | "done" = "done";
    const mutations: string[] = [];
    const observations: string[] = [];
    const errors: string[] = [];
    let readModels = 0;
    page.on("pageerror", (error) => errors.push(error.message));
    await page.route("**/api/v1/ml/**", async (route) => {
      const req = route.request();
      const url = new URL(req.url());
      const p = url.pathname.slice("/api/v1/ml".length);
      const activeOrg = req.headers()["x-organization-id"];
      observations.push(
        req.method() +
          " " +
          p.replace(
            /[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}/g,
            "[fixture-id]",
          ) +
          " " +
          (activeOrg === f.ai_org ? "admin" : "viewer"),
      );
      if (activeOrg === f.viewer_org) {
        expect(req.method()).toBe("GET");
        expect(p).toBe("/registry");
        return route.fulfill({
          status: 403,
          json: { error: { message: "Admin access required" } },
        });
      }
      expect(activeOrg).toBe(f.ai_org);
      if (req.method() === "GET") {
        if (p === "/histories") return route.fulfill({ json: [history] });
        if (p === "/datasets") return route.fulfill({ json: [dataset] });
        if (p === "/runs") {
          readModels++;
          return route.fulfill({ json: empty ? [] : [delay, overrun, risk] });
        }
        if (p === "/runs/" + delay.id && statusProbe === "initial") {
          statusProbe = "poll";
          return route.fulfill({ json: { ...delay, status: "queued" } });
        }
        if (p === "/runs/" + delay.id && statusProbe === "poll") {
          statusProbe = "done";
          return route.fulfill({
            status: 503,
            json: { error: { message: "Temporary evaluation status failure" } },
          });
        }
        if (p.startsWith("/runs/"))
          return route.fulfill({
            json:
              [delay, overrun, risk].find(
                (entry) => entry.id === p.split("/").at(-1),
              ) ?? delay,
          });
        if (p === "/registry") {
          registryReads++;
          if (unavailable)
            return route.fulfill({
              status: 503,
              json: {
                error: { message: "Registry storage is unavailable on 0020" },
              },
            });
          return route.fulfill({
            json: registryEmpty ? [] : [mismatch, match, missing],
          });
        }
        if (p.startsWith("/registry/")) {
          const id = p.split("/").at(-1);
          const waiting = stalled && id === mismatch.id;
          if (waiting) {
            intercepted = true;
            await hold;
          }
          try {
            return await route.fulfill({
              json:
                [mismatch, match, missing].find((model) => model.id === id) ??
                missing,
            });
          } catch (problem) {
            if (!waiting) throw problem;
          } finally {
            if (waiting) completed = true;
          }
        }
        await route.abort();
        throw new Error("Unexpected ML read " + p);
      }
      expect(req.method()).toBe("POST");
      expect(req.headers()["idempotency-key"]).toMatch(/^[a-f0-9-]{36}$/);
      mutations.push(p);
      const payload: unknown = req.postDataJSON();
      const headers = req.headers();
      expect(headers["x-csrf-token"]).toBeTruthy();
      observations.push(
        "  body fields " +
          Object.keys(payload as Record<string, unknown>)
            .sort()
            .join(", ") +
          " · csrf and idempotency present" +
          (headers["if-match"] ? " · If-Match present" : ""),
      );
      if (p === "/histories") {
        expect(payload).toMatchObject({
          project_id: project.id,
          lineage: "synthetic",
          records: [],
        });
        return route.fulfill({ status: 201, json: history });
      }
      if (p === "/datasets") {
        expect(payload).toMatchObject({
          history_id: history.id,
          target: "delay",
          horizon_days: 30,
        });
        return route.fulfill({ status: 201, json: dataset });
      }
      if (p === "/runs") {
        expect(payload).toEqual({ dataset_id: dataset.id });
        runPostStarted = true;
        await holdRun;
        return route.fulfill({ status: 201, json: delay });
      }
      if (p === "/registry") {
        expect(payload).toEqual({ run_id: delay.id, entity: "project" });
        return route.fulfill({ status: 201, json: match });
      }
      if (p === "/registry/" + match.id + "/transitions") {
        expect(req.headers()["if-match"]).toBe(String(match.revision));
        expect(payload).toMatchObject({
          action: "evaluate",
          head_revision: 2,
          evidence_digest: digest,
          reason: expect.any(String),
        });
        expect((payload as S["RegistryAction"]).reason.trim()).not.toBe("");
        match = { ...match, revision: match.revision + 1 };
        if (conflict) {
          conflict = false;
          delayedWrite = true;
          await holdWrite;
          return route.fulfill({
            status: 412,
            json: { error: { message: "Reload the current revision" } },
          });
        }
        return route.fulfill({
          json: { status: "APPLIED", state: match.state, action: "evaluate" },
        });
      }
      if (p === "/feedback") {
        expect(payload).toEqual({
          project_id: project.id,
          inference_id: null,
          metric_name: "actual_delay_days",
          actual_value: 0,
        });
        return route.fulfill({
          status: 201,
          json: {
            id: history.id,
            metric_name: "actual_delay_days",
            actual_value: 0,
          },
        });
      }
      await route.abort();
      throw new Error("Unexpected ML mutation " + p);
    });
    async function captureBefore(surface: string) {
      for (const theme of ["light", "dark"] as const) {
        await changeTheme(page, theme);
        for (const [width, height] of [
          [360, 800],
          [1440, 940],
        ]) {
          await page.setViewportSize({ width, height });
          await page.screenshot({
            path: join(
              out,
              surface + "-before-" + theme + "-" + width + ".png",
            ),
            fullPage: true,
          });
        }
      }
    }
    async function capture(
      surface: string,
      locator: ReturnType<Page["locator"]>,
      list: ReturnType<Page["locator"]>,
    ) {
      for (const theme of ["light", "dark"] as const) {
        await changeTheme(page, theme);
        for (const width of [320, 360, 720, 768, 1040, 1440]) {
          await page.setViewportSize({
            width,
            height: width === 720 ? 470 : width <= 360 ? 800 : 940,
          });
          expect(
            await page.evaluate(() => document.documentElement.scrollWidth),
          ).toBeLessThanOrEqual(width + 1);
          const listBox = await list.boundingBox();
          const detailBox = await locator.boundingBox();
          expect(
            listBox && detailBox,
            "Both evaluation panels are rendered",
          ).toBeTruthy();
          if (listBox && detailBox) {
            if (width >= 1040)
              expect(detailBox.x).toBeGreaterThan(
                listBox.x + listBox.width - 1,
              );
            else
              expect(detailBox.y).toBeGreaterThan(
                listBox.y + listBox.height - 1,
              );
          }
          await locator.scrollIntoViewIfNeeded();
          await page.screenshot({
            path: join(out, surface + "-" + theme + "-" + width + ".png"),
          });
          if (width === 1440)
            await page.screenshot({
              path: join(out, surface + "-" + theme + "-1440-full.png"),
              fullPage: true,
            });
        }
        const axe = await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
          .analyze();
        expect(axe.violations.map((v) => v.id)).toEqual([]);
      }
    }
    await page.goto("/ml");
    const runSelect = page.getByRole("combobox", {
      name: "Saved model card",
      exact: true,
    });
    await runSelect.selectOption(delay.id);
    const card = region(page);
    await expect(
      card.getByRole("heading", { name: "Model card · succeeded" }),
    ).toBeVisible();
    const comparison = page.getByRole("region", {
      name: "Validation comparison",
      exact: true,
    });
    if (!(await navigation(page).count())) {
      await captureBefore("history");
      await expect
        .soft(
          navigation(page),
          "Expected real History and Model registry navigation",
        )
        .toBeVisible({ timeout: 1000 });
      await expect
        .soft(
          comparison,
          "Expected a validation comparison with the recorded baseline",
        )
        .toBeVisible({ timeout: 1000 });
      unavailable = false;
      await page.goto("/ml/registry");
      await expect(
        page.getByRole("region", { name: "Registered models", exact: true }),
      ).toBeVisible();
      await captureBefore("registry");
      await expect
        .soft(
          page.getByRole("button", {
            name: "Inspect model " + match.id,
            exact: true,
          }),
          "Expected accessible authoritative model detail",
        )
        .toBeVisible({ timeout: 1000 });
      return;
    }
    await expect(
      navigation(page).getByRole("link", { name: "History", exact: true }),
    ).toHaveAttribute("aria-current", "page");
    const table = card.getByRole("table");
    await expect(table.getByRole("row")).toHaveCount(4);
    await expect(table.getByRole("row", { name: /ridge/ })).toContainText(
      "0.0000",
    );
    await expect(
      table.getByRole("row", { name: /random forest/ }),
    ).toContainText("Unavailable");
    await expect(comparison).toContainText("5.0000");
    await expect(comparison).toContainText("0.0000");
    await expect(card).toContainText("MAE (days)");
    await expect(
      card.getByRole("link", { name: "Project forecasts", exact: true }),
    ).toHaveAttribute("href", "/projects/" + project.id + "/forecasts");
    await runSelect.selectOption(overrun.id);
    await expect(card).toContainText("MAE (percentage points)");
    await expect(table.getByRole("row")).toHaveCount(2);
    await expect(comparison).toHaveCount(0);
    await runSelect.selectOption(risk.id);
    await expect(card).toContainText("Brier score");
    await expect(table.getByRole("row", { name: /logistic/ })).toContainText(
      "selected",
    );
    await expect(
      table.getByRole("row", { name: /random forest/ }),
    ).not.toContainText("selected");
    expect(mutations).toEqual([]);
    await runSelect.selectOption(delay.id);
    const tableRegion = card.getByRole("region", {
      name: "Model comparison table",
      exact: true,
    });
    await tableRegion.focus();
    await expect(tableRegion).toBeFocused();
    await expect(tableRegion).toHaveAttribute("tabindex", "0");
    await tableRegion.press("Tab");
    await expect(
      card.getByText("Training and release limits", { exact: true }),
    ).toBeFocused();
    await capture(
      "history",
      card,
      page.getByRole("heading", { name: "Evaluation runs", exact: true }),
    );
    await page.getByLabel("History import JSON", { exact: true }).fill(
      JSON.stringify({
        project_id: project.id,
        name: history.name,
        lineage: "synthetic",
        origin: "disposable fixture",
        license: "organization-authorized",
        privacy: "aggregate-numeric-no-personal-data",
        permitted_use: "local-research",
        authorized: true,
        label_declaration: "synthetic-fixture",
        records: [],
      } satisfies S["HistoryInput"]),
    );
    await page
      .getByRole("button", { name: "Import history version", exact: true })
      .click();
    await expect(page.getByText(/Imported version 1/)).toBeVisible();
    await page
      .getByRole("button", { name: "Build dataset version", exact: true })
      .click();
    await expect(page.getByText(/Dataset frozen/)).toBeVisible();
    await page
      .getByRole("button", { name: "Run CPU baseline", exact: true })
      .click();
    try {
      await expect.poll(() => runPostStarted).toBe(true);
      await runSelect.selectOption(risk.id);
      await expect(card).toContainText("Brier score");
    } finally {
      releaseRun();
    }
    await expect(page.getByText(/Baseline queued/)).toBeVisible();
    await expect(runSelect).toHaveValue(risk.id);
    statusProbe = "initial";
    await runSelect.selectOption(delay.id);
    await expect(
      page.getByText("Temporary evaluation status failure", { exact: true }),
    ).toBeVisible();
    await page
      .getByRole("button", { name: "Retry run status", exact: true })
      .click();
    await expect(
      card.getByRole("heading", {
        name: "Model card · succeeded",
        exact: true,
      }),
    ).toBeVisible();
    await navigation(page)
      .getByRole("link", { name: "Model registry", exact: true })
      .click();
    await expect(
      navigation(page).getByRole("link", {
        name: "Model registry",
        exact: true,
      }),
    ).toHaveAttribute("aria-current", "page");
    await expect(
      page.getByText("Registry storage is unavailable on 0020", {
        exact: true,
      }),
    ).toBeVisible();
    unavailable = false;
    await page
      .getByRole("button", { name: "Retry registry", exact: true })
      .click();
    const inspect = (id: string) =>
      page.getByRole("button", { name: "Inspect model " + id, exact: true });
    const detail = page.getByRole("region", {
      name: "Model evaluation card",
      exact: true,
    });
    await inspect(missing.id).press("Enter");
    await expect(detail).toContainText(
      "No related evaluation matches both the run and project.",
    );
    await inspect(mismatch.id).click();
    await expect(detail).toContainText(sameName.id);
    await expect(
      detail.getByRole("region", { name: "Related evaluation", exact: true }),
    ).toHaveCount(0);
    stalled = true;
    await inspect(mismatch.id).click();
    await expect(
      page.getByRole("status").filter({ hasText: "Loading registry entry" }),
    ).toBeVisible();
    await expect.poll(() => intercepted).toBe(true);
    await inspect(match.id).press("Enter");
    await expect(detail).toContainText(match.id);
    await expect(
      detail.getByRole("region", {
        name: "Validation comparison",
        exact: true,
      }),
    ).toBeVisible();
    release();
    await expect.poll(() => completed).toBe(true);
    await expect(detail).not.toContainText(mismatch.id);
    await expect(detail).toContainText(digest);
    await expect(detail).toContainText("Serving is disabled.");
    await detail
      .getByRole("button", { name: "Close details", exact: true })
      .press("Enter");
    await expect(inspect(match.id)).toBeFocused();
    await inspect(match.id).press("Enter");
    await expect(detail).toContainText(match.id);
    await capture(
      "registry",
      detail,
      page.getByRole("region", { name: "Registered models", exact: true }),
    );
    const worker =
      ctx.serviceWorkers()[0] ??
      (await ctx.waitForEvent("serviceworker", { timeout: 10000 }));
    const zoom = await worker.evaluate(async (url) => {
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
      const [tab] = await tabs.query({ url: url + "/*" });
      if (tab?.id === undefined)
        throw new Error("Disposable model tab missing");
      await tabs.setZoom(tab.id, 2);
      return tabs.getZoom(tab.id);
    }, origin);
    expect(zoom).toBe(2);
    await expect.poll(() => page.evaluate(() => innerWidth)).toBe(720);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(721);
    await page
      .getByRole("textbox", { name: "Inspect model UUID", exact: true })
      .fill(match.id);
    await page.getByRole("button", { name: "Inspect", exact: true }).click();
    await expect(detail).toContainText(match.id);
    await page
      .getByRole("combobox", { name: "Trained Run", exact: true })
      .selectOption(delay.id);
    await page
      .getByRole("button", { name: "Register candidate", exact: true })
      .click();
    await expect(
      page.getByRole("status").filter({ hasText: /^Registered candidate / }),
    ).toBeVisible();
    const evaluate = page
      .getByRole("row")
      .filter({ has: inspect(match.id) })
      .getByRole("button", { name: "Evaluate", exact: true });
    await evaluate.click();
    await expect.poll(() => delayedWrite).toBe(true);
    const inFlight = page.getByRole("button", {
      name: "Evaluating…",
      exact: true,
    });
    await expect(inFlight).toBeDisabled();
    await inFlight.dispatchEvent("click");
    expect(
      mutations.filter((path) => path.endsWith("/transitions")),
    ).toHaveLength(1);
    finishWrite();
    await expect(
      page.getByText("Reload the current revision", { exact: true }),
    ).toBeVisible();
    await expect(detail).toContainText("r4");
    await evaluate.click();
    await expect(page.getByText(/evaluated: APPLIED/)).toBeVisible();
    await page
      .getByLabel("Project ID (UUID) *", { exact: true })
      .fill(project.id);
    await page
      .getByLabel("Metric Name *", { exact: true })
      .fill("actual_delay_days");
    await page.getByLabel("Actual Value *", { exact: true }).fill("0");
    await page
      .getByRole("button", {
        name: "Submit Ground-Truth Feedback",
        exact: true,
      })
      .click();
    await expect(
      page.getByText(/Ground truth recorded successfully/),
    ).toBeVisible();
    expect(mutations).toEqual([
      "/histories",
      "/datasets",
      "/runs",
      "/registry",
      "/registry/" + match.id + "/transitions",
      "/registry/" + match.id + "/transitions",
      "/feedback",
    ]);
    expect(registryReads).toBeGreaterThanOrEqual(2);
    const priorReads = readModels;
    await org.selectOption(f.viewer_org);
    await expect(
      page.getByText(
        "Model registry requires Admin in the active organization.",
        { exact: true },
      ),
    ).toBeVisible();
    await page.reload();
    await expect(
      page.getByText(
        "Model registry requires Admin in the active organization.",
        { exact: true },
      ),
    ).toBeVisible();
    await expect(detail).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "Register candidate", exact: true }),
    ).toHaveCount(0);
    await navigation(page)
      .getByRole("link", { name: "History", exact: true })
      .click();
    await expect(page.getByText(/requires Admin/)).toBeVisible();
    await page.reload();
    await expect(page.getByText(/requires Admin/)).toBeVisible();
    expect(readModels).toBe(priorReads);
    await org.selectOption(f.ai_org);
    await expect(runSelect).toBeVisible();
    await runSelect.selectOption(delay.id);
    await card
      .getByRole("link", { name: "Project forecasts", exact: true })
      .click();
    await expect(page).toHaveURL(
      origin + "/projects/" + project.id + "/forecasts",
    );
    await expect(
      page.getByRole("heading", { name: "ML Forecasts", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText(String(project.data.name), { exact: true }).first(),
    ).toBeVisible();
    await page.goto("/ml");
    await page
      .getByRole("link", { name: "Try delay prediction", exact: true })
      .click();
    await expect(
      page.getByRole("heading", {
        name: "Project delay prediction",
        exact: true,
      }),
    ).toBeVisible();
    empty = true;
    await page.goto("/ml");
    await expect(
      page.getByText("No baseline runs yet.", { exact: true }),
    ).toBeVisible();
    registryEmpty = true;
    await page.goto("/ml/registry");
    await expect(
      page.getByText("No models registered yet.", { exact: true }),
    ).toBeVisible();

    const priorMlRequests = observations.length;
    let refreshCalls = 0;
    const expired = {
      status: 401,
      json: { error: { message: "The session expired." } },
    };
    await page.route("**/api/v1/auth/me", (route) => route.fulfill(expired));
    await page.route("**/api/v1/auth/refresh", (route) => {
      refreshCalls++;
      return route.fulfill(expired);
    });
    await page.reload();
    await expect(
      page.getByRole("link", { name: "Go to sign in", exact: true }),
    ).toBeVisible();
    expect(refreshCalls).toBe(1);
    expect(observations).toHaveLength(priorMlRequests);
    expect(errors).toEqual([]);
    expect(remote).toBe(0);
    writeFileSync(join(out, "requests.txt"), observations.join("\n"));
  } finally {
    await ctx.close();
  }
});
