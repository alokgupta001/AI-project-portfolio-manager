import { join } from "node:path";
import type { components } from "@ppm/contracts/schema";
import { test, expect, completeGuides } from "./test";
import AxeBuilder from "@axe-core/playwright";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";

test("assessment builder, autosave, private evidence and independent review", async ({
  page,
}) => {
  test.setTimeout(120000);
  test.skip(!process.env.PPM_IDENTITY_FIXTURE, "Use isolated browser runner");
  const f = JSON.parse(readFileSync(process.env.PPM_IDENTITY_FIXTURE!, "utf8"));
  async function login(email: string) {
    await page.goto("/login");
    await page.getByLabel("Email address", { exact: true }).fill(email);
    await page.getByLabel("Password", { exact: true }).fill(f.password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(
      page.getByRole("button", { name: "Sign out", exact: true }),
    ).toBeVisible();
  }
  await login(f.assessment_email);
  await page.goto("/assessments");
  await expect(
    page.getByRole("heading", { name: "Maturity assessments", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Create framework", exact: true })
    .click();
  let dialog = page.getByRole("dialog");
  await dialog
    .getByLabel("Framework name", { exact: true })
    .fill("Browser governance");
  await dialog.getByRole("button", { name: "Save framework draft" }).click();
  await expect(
    page.getByRole("heading", { name: "Browser governance" }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Publish version", exact: true })
    .click();
  await expect(
    page.getByText("Published version 1", { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Assign assessment", exact: true })
    .click();
  dialog = page.getByRole("dialog");
  await dialog
    .getByLabel("Assessment name", { exact: true })
    .fill("Browser assessment");
  await dialog
    .getByRole("combobox", { name: /^Respondent/ })
    .selectOption(f.assessment_user);
  await dialog
    .getByRole("combobox", { name: /^Independent reviewer/ })
    .selectOption(f.assessment_reviewer);
  await dialog.getByRole("button", { name: "Create assignment" }).click();
  await page.getByRole("button", { name: "Open Browser assessment" }).click();
  await page
    .getByRole("combobox", { name: /^New question \(required\)/ })
    .selectOption("true");
  await expect(page.getByText("Draft saved.", { exact: true })).toBeVisible();
  await page
    .getByLabel("Evidence notes for New question", { exact: true })
    .fill("The operating procedure is approved.");
  await expect(page.getByText("Draft saved.", { exact: true })).toBeVisible();
  await page.getByLabel("Attach evidence for New question").setInputFiles({
    name: "procedure.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("Approved procedure v1"),
  });
  await expect(
    page.getByText("procedure.txt — quarantined", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Submit for review" }).click();
  await expect(
    page.getByText("Assessment submitted.", { exact: true }),
  ).toBeVisible();
  // Switch actor using isolated browser session; no test alters live accounts.
  await page.context().clearCookies();
  await login(f.reviewer_email);
  await page.goto("/assessments");
  await page.getByRole("button", { name: "Open Browser assessment" }).click();
  await page
    .getByLabel("Review or submission note", { exact: true })
    .fill("Confirmed against the approved procedure.");
  await page.getByRole("button", { name: "Start review", exact: true }).click();
  await expect(
    page.getByText("Assessment in review.", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Preview procedure.txt" }).click();
  await expect(
    page.getByText("Approved procedure v1", { exact: true }),
  ).toBeVisible();
  await page
    .getByLabel("Review or submission note", { exact: true })
    .fill("Reviewed plain text; safe to release.");
  await page.getByRole("button", { name: "Release procedure.txt" }).click();
  await expect(
    page.getByRole("link", { name: "procedure.txt", exact: true }),
  ).toBeVisible();
  await page
    .getByLabel("Review or submission note", { exact: true })
    .fill("Independent review complete.");
  await page
    .getByRole("button", { name: "Complete review", exact: true })
    .click();
  await expect(
    page.getByText("Assessment completed.", { exact: true }),
  ).toBeVisible();
  await page.getByText("View chart data table", { exact: true }).click();
  await expect(
    page.getByRole("table", { name: "Assessment scores and coverage" }),
  ).toContainText("100.00");
  await expect(
    page.getByRole("button", { name: "Submit for review" }),
  ).toHaveCount(0);
  for (const width of [1440, 768, 360]) {
    await page.setViewportSize({ width, height: 1000 });
    await expect(
      page.getByRole("heading", { name: "Maturity assessments", exact: true }),
    ).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    await page.evaluate(() => {
      (document.activeElement as HTMLElement)?.blur();
      window.scrollTo(0, 0);
    });
    await page.screenshot({
      path: `docs/verification/sprint-06-${width}.png`,
      fullPage: true,
    });
  }
  const axe = await new AxeBuilder({ page }).analyze();
  expect(
    axe.violations.filter((v) =>
      ["critical", "serious"].includes(v.impact || ""),
    ),
  ).toEqual([]);
});

type AssessmentFixture = components["schemas"];
type FixtureQuestion = AssessmentFixture["Question-Output"] & { id: string };
const rubricLevels = [
  { level: 0, label: "Beginning", description: "Starting point" },
  { level: 3, label: "Embedded", description: "Consistent practice" },
];
function fixtureQuestion(
  name: string,
  type: FixtureQuestion["answer_type"],
  required = true,
): FixtureQuestion {
  return {
    id: crypto.randomUUID(),
    name,
    text: "Describe the practice",
    answer_type: type,
    required,
    weight: "1",
    rubric_levels: type === "rubric" ? rubricLevels : [],
  };
}
test("P12 assessment progress is local, keyboard navigable and scoped to evidence access", async ({
  browser,
}, info) => {
  test.setTimeout(150000);
  test.skip(!process.env.PPM_IDENTITY_FIXTURE, "Use isolated browser runner");
  const f: {
    assessment_email: string;
    assessment_org: string;
    assessment_user: string;
    assessment_reviewer: string;
    reviewer_email: string;
    pilot_viewer_email: string;
    pilot_org: string;
    password: string;
  } = JSON.parse(readFileSync(process.env.PPM_IDENTITY_FIXTURE!, "utf8"));
  const origin = process.env.PPM_WEB_URL!;
  const out = "artifacts/local/p12-assessment";
  const extension = info.outputPath("assessment-zoom-control");
  mkdirSync(out, { recursive: true });
  mkdirSync(extension, { recursive: true });
  writeFileSync(
    join(extension, "manifest.json"),
    JSON.stringify({
      name: "Disposable assessment zoom test",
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
    const explicitNo = fixtureQuestion("Recorded negative decision", "boolean");
    const zero = fixtureQuestion("Lowest rubric level", "rubric");
    const blankText = fixtureQuestion("Draft explanation", "text");
    const optional = fixtureQuestion(
      "Optional note confirmed",
      "boolean",
      false,
    );
    const invalid = fixtureQuestion("Outside scale", "rubric");
    const notesOnly = fixtureQuestion("Decision with evidence", "boolean");
    const missing = fixtureQuestion("Missing approval", "boolean");
    const optionalOnly = fixtureQuestion(
      "Optional closing answer",
      "boolean",
      false,
    );
    // An omitted required flag must be treated as true, as on older snapshots.
    const { required: requiredByDefault, ...olderQuestion } = missing;
    expect(requiredByDefault).toBe(true);
    const followUp = fixtureQuestion("Other assessment decision", "boolean");
    const definition: AssessmentFixture["FrameworkInput-Output"] = {
      name: "Capability framework for long named operating practices",
      description: "",
      category: "custom",
      archived: false,
      dimensions: [
        {
          id: crypto.randomUUID(),
          name: "Delivery readiness and independent governance",
          description: "",
          weight: "0.4",
          questions: [explicitNo, zero, blankText, optional],
        },
        {
          id: crypto.randomUUID(),
          name: "Operating discipline",
          description: "",
          weight: "0.4",
          questions: [
            invalid,
            notesOnly,
            // The wire compatibility case uses JSON omission while preserving the fixture type.
            { ...olderQuestion, required: true },
          ],
        },
        {
          id: crypto.randomUUID(),
          name: "Optional practices",
          description: "",
          weight: "0.2",
          questions: [optionalOnly],
        },
      ],
    };
    const makeAnswer = (
      q: FixtureQuestion,
      value: string | null,
      evidence_text = "",
    ): AssessmentFixture["AnswerRecord"] => ({
      id: crypto.randomUUID(),
      question_id: q.id,
      value,
      evidence_text,
      reviewer_note: null,
      reviewer_score: null,
    });
    const record: AssessmentFixture["AssessmentRecord"] = {
      id: crypto.randomUUID(),
      name: "Decision readiness assessment",
      framework_name: definition.name,
      framework_version: 2,
      framework_version_id: crypto.randomUUID(),
      assigned_to: f.assessment_user,
      reviewer_id: f.assessment_reviewer,
      revision: 4,
      status: "draft",
      can_read_evidence: true,
      can_answer: true,
      can_review: false,
      provisional: true,
      overall_score: null,
      dimension_scores: [],
    };
    const other: AssessmentFixture["AssessmentRecord"] = {
      ...record,
      id: crypto.randomUUID(),
      name: "Other practice assessment",
      status: "submitted",
      can_answer: false,
    };
    let stored: AssessmentFixture["AssessmentDetail"] = {
      assessment: record,
      snapshot: definition,
      notes: ["Required answers are incomplete"],
      answers: [
        makeAnswer(explicitNo, "false"),
        makeAnswer(zero, "0"),
        makeAnswer(blankText, "  "),
        makeAnswer(optional, "true"),
        makeAnswer(invalid, "999"),
        makeAnswer(notesOnly, null, "Disposable private observation"),
        makeAnswer(optionalOnly, "false"),
      ],
    };
    let actor: "respondent" | "reviewer" | "restricted" = "respondent";
    const visibleOther = () => ({
      ...other,
      can_read_evidence: actor !== "restricted",
      can_review: actor === "reviewer",
    });
    let refuseSave = false;
    const writes: {
      method: string;
      path: string;
      revision: string;
      items: AssessmentFixture["AnswerInput"][];
    }[] = [];
    const privateReads: string[] = [];
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await ctx.route(/^https?:\/\//, (route) => {
      return new URL(route.request().url()).origin === origin
        ? route.continue()
        : route.abort();
    });
    await page.route("**/api/v1/workspace/comparison?*", (route) =>
      route.fulfill({ json: { items: [], count: 0, coverage: "0" } }),
    );
    await page.route(
      /\/api\/v1\/assessment\/assessments(?:[/?]|$)/,
      async (route) => {
        const req = route.request();
        const pathname = new URL(req.url()).pathname;
        const [, , , , , id, view] = pathname.split("/");
        const expectedOrg =
          actor === "restricted" ? f.pilot_org : f.assessment_org;
        expect(req.headers()["x-organization-id"]).toBe(expectedOrg);
        if (!id)
          return route.fulfill({
            json:
              actor === "respondent"
                ? [stored.assessment, visibleOther()]
                : [visibleOther()],
          });
        if (req.method() !== "GET") {
          expect(req.method()).toBe("PUT");
          expect(view).toBe("answers");
          const data: AssessmentFixture["AnswerBatchInput"] =
            req.postDataJSON();
          writes.push({
            method: req.method(),
            path: pathname,
            revision: req.headers()["if-match"],
            items: data.items,
          });
          if (refuseSave)
            return route.fulfill({
              status: 412,
              json: { error: { message: "The assessment revision changed." } },
            });
          const revised = data.items.map((item) => ({
            ...(stored.answers.find(
              (answer) => answer.question_id === item.question_id,
            ) ?? {
              id: crypto.randomUUID(),
              reviewer_note: null,
              reviewer_score: null,
            }),
            ...item,
          }));
          stored = {
            ...stored,
            assessment: {
              ...stored.assessment,
              revision: stored.assessment.revision + 1,
            },
            answers: revised,
          };
          return route.fulfill({ json: stored });
        }
        if (view === "events" || view === "evidence") {
          privateReads.push(actor + " " + view);
          expect(actor).not.toBe("restricted");
          return route.fulfill({ json: [] });
        }
        if (id === record.id)
          return route.fulfill({
            contentType: "application/json",
            body: JSON.stringify(
              stored,
              function (this: { id?: string }, key: string, value: unknown) {
                return key === "required" && this.id === missing.id
                  ? undefined
                  : value;
              },
            ),
          });
        const detail: AssessmentFixture["AssessmentDetail"] = {
          assessment: visibleOther(),
          notes: [],
          answers: [],
          snapshot: {
            ...definition,
            dimensions: [
              {
                id: followUp.id,
                name: "Other dimension",
                description: "",
                weight: "1",
                questions: [followUp],
              },
            ],
          },
        };
        return route.fulfill({ json: detail });
      },
    );
    async function login(email: string) {
      await page.goto("/login");
      await page.getByLabel("Email address", { exact: true }).fill(email);
      await page.getByLabel("Password", { exact: true }).fill(f.password);
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      await expect(
        page.getByRole("button", { name: "Sign out", exact: true }),
      ).toBeVisible();
      await page.goto("/assessments");
    }
    async function theme(color: "dark" | "light") {
      if ((await page.locator("html").getAttribute("data-theme")) !== color)
        await page
          .getByRole("button", {
            name: "Switch to " + color + " theme",
            exact: true,
          })
          .click();
    }
    await login(f.assessment_email);
    await page
      .getByRole("button", { name: "Open " + record.name, exact: true })
      .click();
    const input = page.getByRole("textbox", {
      name: /^Draft explanation \(required\)/,
    });
    await expect(input).toHaveValue("  ");
    const progress = page.getByRole("navigation", { name: "Answer progress" });
    const next = page.getByRole("link", {
      name: "Next unanswered required question",
      exact: true,
    });
    if (!(await progress.count())) {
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
        .soft(progress, "Expected answer progress navigation")
        .toBeVisible({ timeout: 1000 });
      await expect
        .soft(next, "Expected a keyboard next unanswered link")
        .toBeVisible({ timeout: 1000 });
      return;
    }
    await expect(progress).toContainText("2 of 6 required answered");
    await expect(
      page.getByRole("combobox", { name: /^Missing approval \(required\)/ }),
    ).toBeVisible();
    await expect(
      progress.getByRole("link", { name: /^Delivery readiness/ }),
    ).toContainText("2 of 3 required answered");
    await expect(
      progress.getByRole("link", { name: /^Optional practices/ }),
    ).toContainText("No required questions");
    await expect(
      page.getByText("Choose a valid published answer.", { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("combobox", { name: /^Recorded negative/ }),
    ).toHaveValue("false");
    await expect(
      page.getByRole("combobox", { name: /^Lowest rubric/ }),
    ).toHaveValue("0");
    await next.press("Enter");
    await expect(input).toBeFocused();
    const original = await input.elementHandle();
    await input.fill("Local draft explanation remains mounted.");
    await next.press("Enter");
    const scale = page.getByRole("combobox", { name: /^Outside scale/ });
    await expect(scale).toBeFocused();
    await scale.selectOption("0");
    await expect(progress).toContainText("Local draft progress");
    expect(
      await input.evaluate((element, initial) => element === initial, original),
    ).toBe(true);
    await expect(page.getByText("Draft saved.", { exact: true })).toBeVisible();
    expect(writes).toHaveLength(1);
    expect(writes[0].revision).toBe("4");
    expect(
      writes[0].items.find((item) => item.question_id === blankText.id)?.value,
    ).toBe("Local draft explanation remains mounted.");
    await expect(progress).toContainText("4 of 6 required answered");
    await expect(scale).toBeEnabled();
    await page
      .getByRole("link", { name: "Next dimension", exact: true })
      .first()
      .press("Enter");
    await expect(scale).toBeFocused();
    await page
      .getByRole("link", { name: "Return to dimensions", exact: true })
      .nth(1)
      .press("Enter");
    await expect(
      progress.getByRole("heading", { name: "Answer progress", exact: true }),
    ).toBeFocused();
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
        await progress
          .getByRole("heading", { name: "Answer progress", exact: true })
          .scrollIntoViewIfNeeded();
        await page.screenshot({
          path: join(out, color + "-" + width + ".png"),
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
    const worker =
      ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent("serviceworker"));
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
      if (tab?.id === undefined) throw new Error("Disposable tab missing");
      await tabs.setZoom(tab.id, 2);
      return tabs.getZoom(tab.id);
    }, origin);
    expect(zoom).toBe(2);
    await expect.poll(() => page.evaluate(() => innerWidth)).toBe(720);
    for (const color of ["light", "dark"] as const) {
      await theme(color);
      await next.press("Enter");
      await expect(
        page.getByRole("combobox", { name: /^Decision with evidence/ }),
      ).toBeFocused();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(721);
    }
    refuseSave = true;
    await input.fill("An unsaved change after the revision conflict");
    await progress
      .getByRole("link", { name: /^Optional practices/ })
      .press("Enter");
    await expect(
      page.getByText("Draft was not saved.", { exact: false }),
    ).toBeVisible();
    await expect(input).toHaveValue(
      "An unsaved change after the revision conflict",
    );
    await expect(
      page.getByRole("button", { name: "Submit for review", exact: true }),
    ).toBeDisabled();
    expect(writes).toHaveLength(2);
    expect(writes[1].revision).toBe("5");
    const otherButton = page.getByRole("button", {
      name: "Open " + other.name,
      exact: true,
    });
    await expect(otherButton).toBeDisabled();
    await page
      .getByRole("button", { name: "Reload current data", exact: true })
      .click();
    await expect(input).toHaveValue("Local draft explanation remains mounted.");
    await expect(otherButton).toBeEnabled();
    await page
      .getByRole("button", { name: "Open " + other.name, exact: true })
      .click();
    await expect(progress).toContainText("0 of 1 required answered");
    await expect(progress).not.toContainText("Operating discipline");
    await next.press("Enter");
    await expect(
      page.getByRole("heading", {
        name: "Other assessment decision",
        exact: true,
      }),
    ).toBeFocused();
    await expect(
      page.getByRole("combobox", { name: /^Other assessment decision/ }),
    ).toBeDisabled();
    actor = "reviewer";
    await ctx.clearCookies();
    await login(f.reviewer_email);
    await page
      .getByRole("button", { name: "Open " + other.name, exact: true })
      .click();
    await expect(progress).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Start review", exact: true }),
    ).toBeVisible();
    await expect
      .poll(() => privateReads.includes("reviewer evidence"))
      .toBe(true);
    actor = "restricted";
    await ctx.clearCookies();
    await login(f.pilot_viewer_email);
    await page
      .getByRole("button", { name: "Open " + other.name, exact: true })
      .click();
    await expect(
      page.getByRole("heading", { name: other.name, exact: true }),
    ).toHaveCount(2);
    await expect(progress).toHaveCount(0);
    await expect(
      page.getByText("Disposable private observation", { exact: true }),
    ).toHaveCount(0);
    await expect(
      page.getByText("Answers and supporting evidence", { exact: true }),
    ).toHaveCount(0);
    expect(privateReads).not.toContain("restricted evidence");
    expect(writes).toHaveLength(2);
    expect(errors).toEqual([]);
    writeFileSync(
      join(out, "requests.txt"),
      writes
        .map(
          ({ method, path, revision, items }) =>
            method +
            " " +
            path +
            " if-match=" +
            revision +
            " answer_count=" +
            items.length,
        )
        .join("\n"),
    );
  } finally {
    await ctx.close();
  }
});
