import AxeBuilder from "@axe-core/playwright";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Page, Request, Route } from "@playwright/test";
import type { components } from "@ppm/contracts/schema";
import { completeGuides, expect, test } from "./test";

type Schemas = components["schemas"];
type RecordView = Schemas["RecordView"];
type Input = Schemas["ChatInput"];
type Provider = Schemas["ChatStatus"];

type Fixture = {
  ai_email: string;
  ai_org: string;
  email: string;
  admin_org: string;
  command_email: string;
  command_org: string;
  capacity_email: string;
  capacity_org: string;
  viewer_org: string;
  password: string;
};

const ready: Provider = {
  state: "ready",
  model: "fixture-local",
  default_model_id: "fixture-default",
  models: [
    {
      id: "fixture-default",
      model: "fixture-local",
      label: "Fixture default model",
      provider: "ollama",
      mode: "local",
    },
    {
      id: "fixture-alternate",
      model: "fixture-local-alternate",
      label: "Fixture alternate model",
      provider: "ollama",
      mode: "local",
    },
  ],
};

function fixture(): Fixture {
  const path = process.env.PPM_IDENTITY_FIXTURE;
  if (!path) throw new Error("Prompt 00 requires the isolated browser runner");
  return JSON.parse(readFileSync(path, "utf8")) as Fixture;
}

async function switchTo(page: Page, organization: string) {
  const selected = page.getByRole("combobox", {
    name: "Organization",
    exact: true,
  });
  if ((await selected.inputValue()) !== organization) {
    const request = page.waitForResponse(
      (response) =>
        response.url().endsWith("/api/v1/auth/switch") &&
        response.request().method() === "POST",
    );
    await selected.selectOption(organization);
    expect((await request).status()).toBe(200);
  }
  await expect(selected).toHaveValue(organization);
}

async function login(
  page: Page,
  f: Fixture,
  identity = { email: f.ai_email, organization: f.ai_org },
) {
  await page.goto("/login");
  await page.getByLabel("Email address", { exact: true }).fill(identity.email);
  await page.getByLabel("Password", { exact: true }).fill(f.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(
    page.getByRole("combobox", { name: "Organization", exact: true }),
  ).toBeVisible();
  await switchTo(page, identity.organization);
  await expect(
    page.getByRole("heading", { name: "Organization members", exact: true }),
  ).toBeVisible();
}

async function records(page: Page, organization: string) {
  const csrf = (await page.context().cookies()).find(
    (cookie) => cookie.name === "ppm_csrf",
  );
  const origin = process.env.PPM_WEB_URL;
  if (!csrf || !origin)
    throw new Error("Missing disposable browser origin or CSRF cookie");
  const headers = {
    origin,
    "x-csrf-token": csrf.value,
    "x-organization-id": organization,
  };
  const create = async (
    kind: RecordView["data"]["kind"],
    body: Record<string, unknown>,
  ) => {
    const response = await page.request.post("/api/v1/delivery/" + kind, {
      headers: { ...headers, "idempotency-key": crypto.randomUUID() },
      data: { kind, ...body },
    });
    expect(response.status(), "fixture create " + kind).toBe(201);
    return (await response.json()) as RecordView;
  };
  const settings = await page.request.get("/api/v1/delivery/settings");
  expect(settings.status()).toBe(200);
  const scope = (await settings.json()) as Schemas["PageView"];
  if (scope.items.length === 0) {
    await create("settings", {
      name: "Prompt 00 settings",
      timezone: "Asia/Kolkata",
      currency: "INR",
    });
  }
  const portfolio = await create("portfolios", {
    name: "Guard portfolio " + crypto.randomUUID().slice(0, 8),
  });
  const project = (name: string) =>
    create("projects", {
      name: name + " " + crypto.randomUUID().slice(0, 8),
      portfolio_id: portfolio.id,
      currency: "INR",
      status: "active",
      reported_health: "Green",
    });
  return { create, project, portfolio, headers };
}

function chat(page: Page) {
  return page.getByRole("region", { name: "AI Chat", exact: true });
}

function makeAnswer(text: string, project?: RecordView): Schemas["ChatAnswer"] {
  return {
    turn: crypto.randomUUID(),
    project_name: project?.data.name ?? null,
    provider: "ollama",
    model: "fixture-local",
    model_id: "fixture-default",
    answer: text,
    claims: project
      ? [
          {
            text: "This finding cites the selected project.",
            sources: [
              {
                kind: "projects",
                id: project.id,
                project_id: project.id,
                name: project.data.name,
              },
            ],
          },
        ]
      : [],
    forecasts: project
      ? [
          {
            project_id: project.id,
            forecast: {
              status: "insufficient",
              reason: "No incomplete milestone falls in the forecast window.",
            },
          },
        ]
      : [],
  };
}

async function intercept(
  page: Page,
  status: (route: Route) => Promise<void>,
  send: (route: Route) => Promise<void>,
) {
  await page.route("**/api/v1/ai/chat/status*", async (route) => {
    if (route.request().method() !== "GET") {
      await route.abort();
      throw new Error("Unexpected chat status method");
    }
    await status(route);
  });
  await page.route("**/api/v1/ai/chat", async (route) => {
    if (route.request().method() !== "POST") {
      await route.abort();
      throw new Error("Unexpected chat send method");
    }
    await send(route);
  });
}

async function send(page: Page, question: string) {
  await chat(page)
    .getByRole("textbox", { name: "Message", exact: true })
    .fill(question);
  await chat(page)
    .getByRole("button", { name: "Send message", exact: true })
    .click();
}

test("P00 conversation sends exact scope, model and previous turn and resets without losing project", async ({
  page,
}) => {
  test.setTimeout(150000);
  const f = fixture();
  await login(page, f);
  const project = await (
    await records(page, f.ai_org)
  ).project("Conversation guard");
  const workspace = makeAnswer("Workspace reply.");
  const first = makeAnswer("First scoped reply.", project);
  const followUp = makeAnswer("Follow-up scoped reply.", project);
  const answers = [
    workspace,
    first,
    followUp,
    makeAnswer("Reply after reset.", project),
  ];
  const calls: unknown[] = [];
  await intercept(
    page,
    (route) => route.fulfill({ json: ready }),
    async (route) => {
      const reply = answers[calls.length];
      calls.push(route.request().postDataJSON());
      if (!reply) {
        await route.abort();
        throw new Error("Unexpected additional chat request");
      }
      await route.fulfill({ json: reply });
    },
  );
  await page.goto("/ai");
  await expect(
    chat(page).getByText("Workspace", { exact: true }),
  ).toBeVisible();
  await expect(
    chat(page).getByRole("combobox", { name: "AI model", exact: true }),
  ).toHaveValue("fixture-default");
  await expect(
    chat(page)
      .getByRole("combobox", { name: "AI model", exact: true })
      .getByRole("option"),
  ).toHaveText(["Fixture default model", "Fixture alternate model"]);
  await expect(
    chat(page).getByText("Offline records lookup", { exact: true }),
  ).toHaveCount(0);
  await send(page, "What needs review?");
  await expect(
    chat(page).getByText(workspace.answer, { exact: true }),
  ).toBeVisible();
  await page.goto("/ai?project=" + project.id);
  await expect(
    chat(page).getByText("Scope " + project.data.name, { exact: true }),
  ).toBeVisible();
  await expect(
    chat(page).getByText(workspace.answer, { exact: true }),
  ).toHaveCount(0);
  await chat(page)
    .getByRole("combobox", { name: "AI model", exact: true })
    .selectOption("fixture-alternate");
  await send(page, "What is recorded?");
  await expect(
    chat(page).getByText(first.answer, { exact: true }),
  ).toBeVisible();
  await expect(
    chat(page).getByRole("link", { name: project.data.name, exact: true }),
  ).toHaveAttribute("href", "/projects/" + project.id);
  await expect(
    chat(page).getByRole("link", { name: "ML Forecasts", exact: true }),
  ).toHaveAttribute("href", "/projects/" + project.id + "/forecasts");
  await send(page, "Which record should I read first?");
  await expect(
    chat(page).getByText(followUp.answer, { exact: true }),
  ).toBeVisible();
  expect(first.turn).not.toBe(followUp.turn);
  const message = chat(page).getByRole("textbox", {
    name: "Message",
    exact: true,
  });
  await message.fill("Discard this draft");
  await chat(page)
    .getByRole("button", { name: "New chat", exact: true })
    .click();
  await expect(message).toHaveValue("");
  await expect(message).toBeFocused();
  await expect(
    chat(page).getByRole("list", { name: "Conversation", exact: true }),
  ).toHaveCount(0);
  await expect(
    chat(page).getByText("Scope " + project.data.name, { exact: true }),
  ).toBeVisible();
  await send(page, "Start again.");
  await expect(
    chat(page).getByText("Reply after reset.", { exact: true }),
  ).toBeVisible();
  expect(calls).toEqual([
    {
      project_id: null,
      model_id: "fixture-default",
      previous_turn: null,
      question: "What needs review?",
    },
    {
      project_id: project.id,
      model_id: "fixture-alternate",
      previous_turn: null,
      question: "What is recorded?",
    },
    {
      project_id: project.id,
      model_id: "fixture-alternate",
      previous_turn: first.turn,
      question: "Which record should I read first?",
    },
    {
      project_id: project.id,
      model_id: "fixture-alternate",
      previous_turn: null,
      question: "Start again.",
    },
  ] satisfies Input[]);
});

test("P00 provider recovery and offline lookup isolate project and organization changes", async ({
  page,
}) => {
  test.setTimeout(150000);
  const f = fixture();
  await login(page, f);
  const seeded = await records(page, f.ai_org);
  const alpha = await seeded.project("Scope alpha");
  const beta = await seeded.project("Scope beta");
  const submitted: unknown[] = [];
  let provider: "fail" | "ready" | "disabled" = "fail";
  await intercept(
    page,
    (route) =>
      provider === "fail"
        ? route.fulfill({
            status: 503,
            json: { detail: "Fixture status failure" },
          })
        : route.fulfill({
            json:
              provider === "ready"
                ? ready
                : ({ state: "disabled", model: null } satisfies Provider),
          }),
    async (route) => {
      submitted.push(route.request().postDataJSON());
      if (submitted.length === 1) {
        await route.fulfill({
          status: 503,
          json: { detail: "Fixture send failure" },
        });
      } else if (submitted.length === 2) {
        await route.fulfill({
          json: makeAnswer("Only alpha can show this reply.", alpha),
        });
      } else {
        await route.abort();
        throw new Error("The offline path attempted a model request");
      }
    },
  );
  await page.goto("/ai?project=" + alpha.id);
  await expect(
    chat(page).getByText("AI models are unavailable.", { exact: true }),
  ).toBeVisible();
  provider = "ready";
  await chat(page)
    .getByRole("button", { name: "Check provider again", exact: true })
    .click();
  await expect(
    chat(page).getByText("Active model · Fixture default model", {
      exact: true,
    }),
  ).toBeVisible();
  await send(page, "What does the project show?");
  const retry = chat(page).getByRole("button", {
    name: "Retry message",
    exact: true,
  });
  await expect(retry).toBeVisible();
  await expect(
    chat(page).getByRole("textbox", { name: "Message", exact: true }),
  ).toHaveValue("What does the project show?");
  await retry.click();
  await expect(
    chat(page).getByText("Only alpha can show this reply."),
  ).toBeVisible();
  provider = "disabled";
  await page.locator("details summary", { hasText: "Change project" }).click();
  await page
    .getByRole("combobox", { name: "Chat project (optional)", exact: true })
    .selectOption(beta.id);
  await expect(page).toHaveURL(new RegExp("project=" + beta.id + "$"));
  await expect(
    chat(page).getByText("Only alpha can show this reply."),
  ).toHaveCount(0);
  await expect(
    chat(page).getByText("AI Chat is disabled in this deployment.", {
      exact: true,
    }),
  ).toBeVisible();
  await chat(page).getByText("Offline records lookup", { exact: true }).click();
  const question = "Why does this project have this health status?";
  await chat(page)
    .getByRole("textbox", { name: "Project question", exact: true })
    .fill(question);
  const lookup = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/v1/ai/project-answer") &&
      response.request().method() === "POST",
  );
  await chat(page)
    .getByRole("button", { name: "Ask project question", exact: true })
    .click();
  const result = await lookup;
  expect(result.status()).toBe(200);
  expect(result.request().postDataJSON()).toEqual({
    project_id: beta.id,
    question,
    work_item_id: null,
  });
  const answer = chat(page).getByRole("region", {
    name: "Project answer",
    exact: true,
  });
  await expect(
    answer.getByRole("heading", { name: beta.data.name, exact: true }),
  ).toBeVisible();
  await expect(answer.getByText(/Deterministic · no model call/)).toBeVisible();
  await switchTo(page, f.viewer_org);
  await expect(
    chat(page).getByText("This project is unavailable in your current scope.", {
      exact: true,
    }),
  ).toBeVisible();
  await expect(answer).toHaveCount(0);
  await expect(
    chat(page).getByText("Offline records lookup", { exact: true }),
  ).toHaveCount(0);
  expect(submitted).toEqual([
    {
      project_id: alpha.id,
      model_id: "fixture-default",
      previous_turn: null,
      question: "What does the project show?",
    },
    {
      project_id: alpha.id,
      model_id: "fixture-default",
      previous_turn: null,
      question: "What does the project show?",
    },
  ] satisfies Input[]);
});

test("P00 authorized project links keep scope and presentation steps preserve typing, Back and Exit", async ({
  page,
}) => {
  test.setTimeout(150000);
  const f = fixture();
  await login(page, f);
  const seeded = await records(page, f.ai_org);
  const project = await seeded.project("Presentation guard");
  await intercept(
    page,
    (route) =>
      route.fulfill({
        json: { state: "disabled", model: null } satisfies Provider,
      }),
    async (route) => {
      await route.abort();
      throw new Error("The guided navigation attempted a model request");
    },
  );
  await page.goto("/projects/" + project.id);
  await page.getByRole("link", { name: "ML Forecasts", exact: true }).click();
  await expect(page).toHaveURL(
    new RegExp("/projects/" + project.id + "/forecasts$"),
  );
  await expect(
    page.getByRole("heading", { name: "ML Forecasts", exact: true }),
  ).toBeVisible();
  await expect(
    page.locator("main").getByText(project.data.name, { exact: true }).first(),
  ).toBeVisible();
  const navigation = page.getByRole("navigation", {
    name: "Project navigation",
    exact: true,
  });
  await navigation.getByRole("link", { name: "AI Chat", exact: true }).click();
  await expect(page).toHaveURL(new RegExp("/ai\\?project=" + project.id + "$"));
  await expect(
    chat(page).getByText("Scope " + project.data.name, { exact: true }),
  ).toBeVisible();
  await page.goBack();
  await navigation
    .getByRole("link", { name: "Present project", exact: true })
    .click();
  await expect(page).toHaveURL(new RegExp("/present/" + project.id + "$"));
  const controls = page.getByRole("navigation", {
    name: "Presentation controls",
    exact: true,
  });
  for (let step = 1; step <= 7; step += 1) {
    await expect(
      page.getByText(project.data.name + " · Step " + step + " of 9", {
        exact: true,
      }),
    ).toBeVisible();
    await controls.getByRole("button", { name: "Next", exact: true }).click();
  }
  await expect(page).toHaveURL(/step=8$/);
  await expect(
    page.getByRole("heading", {
      name: "Ask the project assistant",
      exact: true,
    }),
  ).toBeVisible();
  const message = chat(page).getByRole("textbox", {
    name: "Message",
    exact: true,
  });
  await message.fill("Draft question");
  await message.press("ArrowLeft");
  await message.press("ArrowRight");
  await expect(page).toHaveURL(/step=8$/);
  await expect(message).toHaveValue("Draft question");
  await controls.getByRole("button", { name: "Next", exact: true }).click();
  await expect(
    page.getByRole("dialog", { name: "Discard unsaved changes?", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Keep editing", exact: true }).click();
  await expect(page).toHaveURL(/step=8$/);
  await expect(message).toHaveValue("Draft question");
  await controls.getByRole("button", { name: "Next", exact: true }).click();
  await page
    .getByRole("button", { name: "Discard and continue", exact: true })
    .click();
  await expect(page).toHaveURL(/step=9$/);
  await expect(
    page.getByRole("heading", { name: "Recap and return", exact: true }),
  ).toBeFocused();
  await page.goBack();
  await expect(page).toHaveURL(/step=8$/);
  await expect(
    page.getByRole("heading", {
      name: "Ask the project assistant",
      exact: true,
    }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Exit", exact: true }).click();
  await expect(page).toHaveURL(new RegExp("/projects/" + project.id + "$"));
});

test("P00 dashboard scope reaches the initially selected Command center portfolio and all four views", async ({
  page,
}) => {
  test.setTimeout(150000);
  const f = fixture();
  await login(page, f);
  const seeded = await records(page, f.ai_org);
  const project = await seeded.project("Needs review");
  const quiet = await seeded.project("Quiet project");
  const dueDate = new Date(Date.now() - 2 * 86400000)
    .toISOString()
    .slice(0, 10);
  await seeded.create("milestones", {
    name: "Overdue critical gate",
    project_id: project.id,
    due_date: dueDate,
    critical: true,
  });
  await page.goto("/");
  await page
    .getByRole("combobox", { name: "Portfolio scope", exact: true })
    .selectOption(seeded.portfolio.id);
  await page.getByRole("button", { name: /^Need attention/ }).click();
  const inFocus = page.getByRole("region", {
    name: "Projects in focus",
    exact: true,
  });
  await expect(
    inFocus.getByRole("link", { name: project.data.name, exact: true }),
  ).toBeVisible();
  await expect(
    inFocus.getByRole("link", { name: quiet.data.name, exact: true }),
  ).toHaveCount(0);
  const review = page.getByRole("region", {
    name: "Projects to review",
    exact: true,
  });
  const commandRequest = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === "/api/v1/command/snapshot" &&
      response.request().method() === "GET" &&
      new URL(response.request().frame().url()).pathname === "/command-center",
  );
  await review
    .getByRole("link", { name: "Review in command center", exact: true })
    .click();
  const firstSnapshot = await commandRequest;
  expect(new URL(firstSnapshot.url()).searchParams.get("portfolio_id")).toBe(
    seeded.portfolio.id,
  );
  expect(firstSnapshot.status()).toBe(200);
  const scope = (await firstSnapshot.json()) as Schemas["CommandSnapshot"];
  expect(scope.portfolio_id).toBe(seeded.portfolio.id);
  expect(scope.projects.map((row) => row.id).sort()).toEqual(
    [project.id, quiet.id].sort(),
  );
  await expect(page).toHaveURL(
    new RegExp("portfolio=" + seeded.portfolio.id + "$"),
  );
  await expect(
    page.getByRole("combobox", { name: "Portfolio", exact: true }),
  ).toHaveValue(seeded.portfolio.id);
  for (const view of ["Executive", "Delivery", "Risk", "Resource"]) {
    const control = page
      .getByRole("navigation", { name: "Dashboard", exact: true })
      .getByRole("button", { name: view, exact: true });
    await control.click();
    await expect(control).toHaveAttribute("aria-pressed", "true");
  }
});

test("P00 portfolio drill-down and board editing preserve cancel, single write, exact record and stale revision", async ({
  page,
}) => {
  test.setTimeout(150000);
  page.setDefaultTimeout(15000);
  const f = fixture();
  await login(page, f);
  const seeded = await records(page, f.ai_org);
  const project = await seeded.project("Board guard");
  const work = await seeded.create("work_items", {
    name: "Guard work item",
    project_id: project.id,
    status: "backlog",
  });
  await page.goto("/portfolios");
  await page
    .getByRole("row", { name: new RegExp(seeded.portfolio.data.name) })
    .getByRole("link", { name: "View projects", exact: true })
    .click();
  await expect(page).toHaveURL(
    new RegExp("/projects\\?portfolio=" + seeded.portfolio.id + "$"),
  );
  await page
    .locator("main")
    .getByRole("table")
    .getByRole("link", { name: project.data.name, exact: true })
    .click();
  await expect(page).toHaveURL(new RegExp("/projects/" + project.id + "$"));
  const writes: string[] = [];
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (
      path.startsWith("/api/v1/delivery/") &&
      !["GET", "HEAD"].includes(request.method())
    ) {
      writes.push(request.method() + " " + path);
    }
  });
  const card = page.getByRole("button", { name: work.data.name, exact: true });
  const editor = page.getByRole("dialog", {
    name: "Edit Work items",
    exact: true,
  });
  await card.click();
  await editor
    .getByRole("combobox", { name: "Status", exact: true })
    .selectOption("ready");
  const confirmation = page.waitForEvent("dialog");
  const cancellation = editor
    .getByRole("button", { name: "Cancel", exact: true })
    .click();
  const discard = await confirmation;
  expect(discard.type()).toBe("confirm");
  expect(discard.message()).toContain("Discard unsaved changes?");
  await discard.accept();
  await cancellation;
  await expect(editor).toBeHidden();
  expect(writes).toEqual([]);
  await card.click();
  await expect(
    editor.getByRole("combobox", { name: "Status", exact: true }),
  ).toHaveValue("backlog");
  await editor
    .getByRole("combobox", { name: "Status", exact: true })
    .selectOption("ready");
  const path = "/api/v1/delivery/work_items/" + work.id;
  const saved = page.waitForResponse(
    (response) =>
      response.url().endsWith(path) && response.request().method() === "PATCH",
  );
  await editor
    .getByRole("button", { name: "Save record", exact: true })
    .click();
  const changed = await saved;
  expect(changed.status()).toBe(200);
  expect(changed.request().headers()["if-match"]).toBe(String(work.revision));
  expect(writes).toEqual(["PATCH " + path]);
  const read = page.waitForResponse(
    (response) =>
      response.url().endsWith(path) && response.request().method() === "GET",
  );
  await page.goto(
    "/projects/" + project.id + "?kind=work_items&record=" + work.id,
  );
  expect((await read).status()).toBe(200);
  await expect(
    page.getByRole("searchbox", { name: "Search records", exact: true }),
  ).toHaveValue(work.data.name);
  await card.click();
  await expect(
    editor.getByRole("combobox", { name: "Status", exact: true }),
  ).toHaveValue("ready");
  await editor.getByRole("button", { name: "Cancel", exact: true }).click();
  const stale = await page.request.patch(path, {
    headers: { ...seeded.headers, "if-match": String(work.revision) },
    data: {
      kind: "work_items",
      name: work.data.name,
      project_id: project.id,
      status: "in_progress",
    },
  });
  expect(stale.status()).toBe(412);
  await switchTo(page, f.viewer_org);
  expect((await page.request.get(path)).status()).toBe(404);
});

function screenEntries(project: RecordView) {
  const route = "/projects/" + project.id;
  return [
    { id: "01-dashboard", route: "/", title: /^Welcome,/ },
    { id: "02-portfolios", route: "/portfolios", title: "Portfolio dashboard" },
    { id: "03-projects", route: "/projects", title: "Projects" },
    { id: "04-project", route, title: project.data.name },
    {
      id: "05-work-board",
      route: route + "?kind=work_items",
      title: "Work board",
    },
    {
      id: "06-command-center",
      route: "/command-center",
      title: "Command center",
    },
    { id: "07-capacity", route: "/resources", title: "Resource planning" },
    {
      id: "08-assessments",
      route: "/assessments",
      title: "Maturity assessments",
    },
    { id: "09-documents", route: "/documents", title: "Document library" },
    { id: "10-ai-chat", route: "/ai?project=" + project.id, title: "AI Chat" },
    {
      id: "11-agents",
      route: "/agents",
      title: "Agents & recommendation center",
    },
    { id: "12-forecasts", route: route + "/forecasts", title: "ML Forecasts" },
    { id: "13-history-models", route: "/ml", title: "History & baseline lab" },
    { id: "13-model-registry", route: "/ml/registry", title: "Model Registry" },
    {
      id: "14-integrations",
      route: "/integrations",
      title: "Integrations & job activity",
    },
    {
      id: "15-presentation",
      route: "/present/" + project.id,
      title: "Start with the portfolio",
    },
  ];
}

test("P00 fifteen original screen entries fit both themes and keep browser requests local", async ({
  page,
  context,
}, info) => {
  test.setTimeout(900000);
  const f = fixture();
  const origin = process.env.PPM_WEB_URL;
  if (!origin) throw new Error("Missing disposable browser origin");
  const nonLocal: string[] = [];
  await context.route(/^https?:\/\//, async (route) => {
    const destination = new URL(route.request().url());
    if (destination.origin !== origin) {
      nonLocal.push(destination.host);
      await route.abort();
    } else {
      await route.continue();
    }
  });
  const uncaught: string[] = [];
  const consoleErrors: string[] = [];
  const unexpectedWrites: string[] = [];
  page.on("pageerror", (error) => uncaught.push(error.message));
  page.on("console", (message) => {
    if (message.type() !== "error" || !action.startsWith("screen:")) return;
    const source = message.location().url;
    const expectedRegistryAvailability =
      action.startsWith("screen:13-model-registry ") &&
      source === origin + "/api/v1/ml/registry" &&
      message.text().includes("status of 503");
    if (!expectedRegistryAvailability) {
      consoleErrors.push(
        action + " " + (source ? new URL(source).pathname : "page"),
      );
    }
  });
  const requests = new Map<string, number>();
  const requestActions = new WeakMap<Request, string>();
  let action = "identity - sign in and switch organization";
  page.on("request", (request) => {
    requestActions.set(request, action);
    const destination = new URL(request.url());
    if (
      action.startsWith("screen:") &&
      destination.origin === origin &&
      destination.pathname.startsWith("/api/v1/") &&
      !["GET", "HEAD", "OPTIONS"].includes(request.method())
    ) {
      unexpectedWrites.push(action + " " + request.method());
    }
  });
  page.on("response", (response) => {
    const url = new URL(response.url());
    if (url.origin !== origin || !url.pathname.startsWith("/api/v1/")) return;
    const request = response.request();
    const endpoint = url.pathname.replace(
      /[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/gi,
      "{fixture}",
    );
    const parameters: string[] = [];
    url.searchParams.forEach((value, key) => {
      const safe =
        ["limit", "offset", "start", "end", "archived"].includes(key) &&
        /^(?:[0-9]+|[0-9]{4}-[0-9]{2}-[0-9]{2}|true|false)$/.test(value);
      parameters.push(
        key + "=" + (value ? (safe ? value : "{redacted}") : "{empty}"),
      );
    });
    parameters.sort();
    const query = parameters.length ? "?" + parameters.join("&") : "";
    const key = [
      requestActions.get(request) ?? "background",
      request.method(),
      endpoint + query,
      String(response.status()),
    ].join("\t");
    requests.set(key, (requests.get(key) ?? 0) + 1);
  });
  await login(page, f);
  const seeded = await records(page, f.ai_org);
  const project = await seeded.project(
    "Long project label for scope and responsive comparison across the workspace",
  );
  const screens = screenEntries(project);
  const widths = [320, 360, 768, 1040, 1440];
  const themes = ["light", "dark"] as const;
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const entry of screens) {
    await test.step(entry.id, async () => {
      action = "screen:" + entry.id + " - navigate as Admin";
      await page.goto(entry.route);
      await expect
        .soft(
          page.getByRole("heading", { name: entry.title, exact: true }).first(),
        )
        .toBeVisible();
      if (entry.id === "13-model-registry") {
        await expect(
          page.getByRole("region", { name: "Ground truth feedback entry" }),
        ).toBeVisible();
        await expect(
          page
            .getByRole("alert")
            .filter({ hasText: "registry_schema_unavailable" }),
        ).toBeVisible();
      }
      for (const width of widths) {
        await page.setViewportSize({ width, height: width <= 360 ? 800 : 940 });
        for (const theme of themes) {
          if (
            (await page.locator("html").getAttribute("data-theme")) !== theme
          ) {
            await page
              .getByRole("button", {
                name: "Switch to " + theme + " theme",
                exact: true,
              })
              .click();
          }
          const label = entry.id + "-admin-" + width + "-" + theme;
          await expect(page.locator("html"), label).toHaveAttribute(
            "data-theme",
            theme,
          );
          await expect.soft
            .poll(
              () => page.evaluate(() => document.documentElement.scrollWidth),
              { message: label + " document width" },
            )
            .toBeLessThanOrEqual(width);
          if (width === 360 || width === 768 || width === 1440) {
            await page.screenshot({
              path: info.outputPath("screen-" + label + ".png"),
              animations: "disabled",
            });
          }
          if (width === 360 || width === 1440) {
            const findings = await new AxeBuilder({ page })
              .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
              .analyze();
            expect
              .soft(
                findings.violations.map(({ id, impact, nodes }) => ({
                  id,
                  impact,
                  targets: nodes.map((node) => node.target),
                })),
                label + " accessibility",
              )
              .toEqual([]);
          }
        }
      }
    });
  }
  expect(nonLocal).toEqual([]);
  expect.soft(uncaught).toEqual([]);
  expect.soft(consoleErrors).toEqual([]);
  expect.soft(unexpectedWrites).toEqual([]);
  await info.attach("request-method-path-status", {
    contentType: "text/plain",
    body: [...requests]
      .sort(([first], [second]) => first.localeCompare(second))
      .map(([request, count]) => request + "\t" + count)
      .join("\n"),
  });
});
test("P00 protected entries deny logged-out access and a Viewer cannot reach another organization's records", async ({
  page,
  browser,
}) => {
  test.setTimeout(150000);
  const f = fixture();
  await login(page, f);
  const seeded = await records(page, f.ai_org);
  const project = await seeded.project("Restricted scope guard");
  const item = await seeded.create("work_items", {
    name: "Restricted guard work",
    project_id: project.id,
    status: "backlog",
  });
  const origin = process.env.PPM_WEB_URL;
  if (!origin) throw new Error("Missing disposable browser origin");
  const projectRoute = "/projects/" + project.id;
  const anonymous = await browser.newContext({ baseURL: origin });
  try {
    const unauthenticated = await anonymous.newPage();
    for (const { id, route } of screenEntries(project)) {
      await test.step(id + " requires sign-in", async () => {
        await unauthenticated.goto(route);
        await expect(
          unauthenticated
            .getByRole("link", { name: /^(Go to )?sign in$/i })
            .first(),
        ).toBeVisible();
        await expect(
          unauthenticated.getByText(project.data.name, { exact: true }),
        ).toHaveCount(0);
      });
    }
    for (const path of [
      "/api/v1/delivery/projects/" + project.id,
      "/api/v1/command/snapshot?start=2026-12-01&end=2027-01-01",
      "/api/v1/ai/chat/status",
    ]) {
      const response = await anonymous.request.get(path);
      expect(response.status(), path.replace(project.id, "{fixture}")).toBe(
        401,
      );
    }
  } finally {
    await anonymous.close();
  }
  await switchTo(page, f.viewer_org);
  const otherProject = await page.request.get(
    "/api/v1/delivery/projects/" + project.id,
  );
  const otherWork = await page.request.get(
    "/api/v1/delivery/work_items/" + item.id,
  );
  expect(otherProject.status()).toBe(404);
  expect(otherWork.status()).toBe(404);
  await page.goto(projectRoute + "/forecasts");
  await expect(
    page.getByRole("heading", { name: "Project unavailable", exact: true }),
  ).toBeVisible();
  await expect(page.getByText(project.data.name, { exact: true })).toHaveCount(
    0,
  );
  await page.goto("/present/" + project.id);
  await expect(
    page.getByRole("heading", {
      name: "Presentation unavailable",
      exact: true,
    }),
  ).toBeVisible();
  await expect(page.getByText(project.data.name, { exact: true })).toHaveCount(
    0,
  );
  await page.goto("/ml/registry");
  await expect(
    page.getByRole("heading", { name: "Model Registry", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Ground truth feedback entry" }),
  ).toHaveCount(0);
  await page.goto("/ml");
  await expect(
    page.getByRole("alert").filter({ hasText: /research requires Admin/ }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Run CPU baseline", exact: true }),
  ).toHaveCount(0);
});

test("P00 project table and every permitted project record section remain reachable", async ({
  page,
}) => {
  test.setTimeout(150000);
  const f = fixture();
  await login(page, f, { email: f.email, organization: f.admin_org });
  const seeded = await records(page, f.admin_org);
  const project = await seeded.project("Delivery records");
  await page.goto("/projects?portfolio=" + seeded.portfolio.id);
  const listing = page.locator("main").getByRole("table");
  await listing
    .getByRole("link", { name: project.data.name, exact: true })
    .click();
  const sections = page.getByRole("navigation", {
    name: "Delivery sections",
    exact: true,
  });
  await expect(
    sections.getByRole("button", { name: "Work items", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  const kinds = [
    ["work_items", "Work items"],
    ["milestones", "Milestones"],
    ["sprints", "Sprints"],
    ["blockers", "Blockers"],
    ["risks", "Risk register"],
    ["benefits", "Business benefits"],
    ["metric_plans", "Metric plans"],
    ["dependencies", "Dependencies"],
    ["budget_lines", "Budget lines"],
    ["expenditures", "Expenditure"],
    ["allocations", "Allocations"],
    ["status_updates", "Status updates"],
    ["baselines", "Plan baselines"],
    ["alignments", "Goal alignment"],
    ["grants", "Project & portfolio access"],
  ] as const;
  await expect(sections.getByRole("button")).toHaveText(
    kinds.map(([, name]) => name),
  );
  for (const [kind, name] of kinds) {
    await test.step(name, async () => {
      const request = page.waitForResponse((response) => {
        const url = new URL(response.url());
        return (
          url.pathname === "/api/v1/delivery/" + kind &&
          url.searchParams.get("project_id") === project.id &&
          response.request().method() === "GET"
        );
      });
      if (kind === "work_items") {
        await page.reload();
      } else {
        await sections.getByRole("button", { name, exact: true }).click();
      }
      expect((await request).status()).toBe(200);
      await expect(
        page.getByRole("heading", { name, exact: true }),
      ).toBeVisible();
      await expect(
        page.getByRole("button", {
          name: "Create " + name.toLowerCase(),
          exact: true,
        }),
      ).toHaveCount(kind === "allocations" ? 0 : 1);
    });
  }
});

test("P00 mobile staffing scrolls through keyboard focus and person and team requests keep their real privacy bounds", async ({
  page,
}) => {
  test.setTimeout(150000);
  const f = fixture();
  await login(page, f, {
    email: f.capacity_email,
    organization: f.capacity_org,
  });
  const seeded = await records(page, f.capacity_org);
  const resource = await seeded.create("resources", {
    name: "Capacity guard person " + crypto.randomUUID().slice(0, 8),
  });
  const team = await seeded.create("teams", {
    name: "Capacity guard team " + crypto.randomUUID().slice(0, 8),
  });
  const today = Date.now();
  const start = new Date(today - 86400000).toISOString().slice(0, 10);
  const end = new Date(today + 16 * 86400000).toISOString().slice(0, 10);
  await seeded.create("resource_teams", {
    name: "Capacity guard membership",
    resource_id: resource.id,
    team_id: team.id,
    start_date: start,
    end_date: end,
  });
  await page.setViewportSize({ width: 360, height: 800 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/resources");
  const recordsRegion = page.getByRole("region", {
    name: "Staffing records",
    exact: true,
  });
  await page
    .getByRole("button", { name: "Refresh staffing", exact: true })
    .focus();
  await page.keyboard.press("Tab");
  await expect(recordsRegion).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect
    .poll(() => recordsRegion.evaluate((element) => element.scrollLeft))
    .toBeGreaterThan(0);

  const personResult = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return (
      url.pathname === "/api/v1/capacity/resources/" + resource.id &&
      response.request().method() === "GET"
    );
  });
  await page
    .getByRole("combobox", { name: "Resource profile", exact: true })
    .selectOption(resource.id);
  expect((await personResult).status()).toBe(200);
  await expect(
    page.getByRole("heading", {
      name: resource.data.name + ": capacity heatmap",
    }),
  ).toBeVisible();
  for (const name of ["Weekly capacity reconciliation", "Daily capacity"]) {
    const region = page.getByRole("region", { name, exact: true });
    await region.focus();
    await expect(region).toBeFocused();
  }

  const teamResult = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return (
      url.pathname === "/api/v1/capacity/teams/" + team.id &&
      response.request().method() === "GET"
    );
  });
  await page
    .getByRole("combobox", { name: "Team utilization" })
    .selectOption(team.id);
  const response = await teamResult;
  expect(response.status()).toBe(200);
  const summary = (await response.json()) as Schemas["TeamCapacityView"];
  expect(summary.team_id).toBe(team.id);
  expect(summary.status).toBe("suppressed");
  expect(summary.resource_count).toBe(1);
  expect(summary.available_hours).toBeNull();
  await expect(
    page.getByRole("heading", {
      name: "Team workload support signals",
      exact: true,
    }),
  ).toBeVisible();
  await expect(page.getByText("1 resources · suppressed")).toBeVisible();
  await switchTo(page, f.viewer_org);
  await expect(page.getByText(resource.data.name, { exact: true })).toHaveCount(
    0,
  );
  await expect(
    page.getByRole("heading", { name: "Team workload support signals" }),
  ).toHaveCount(0);
});

test("P00 Command center ignores a late real response and returns to sign-in on session invalidation", async ({
  page,
}) => {
  test.setTimeout(150000);
  const f = fixture();
  await login(page, f, { email: f.command_email, organization: f.command_org });
  const older = await records(page, f.command_org);
  const oldProject = await older.project("Earlier scope");
  const newer = await records(page, f.command_org);
  await page.goto("/command-center");
  const select = page.getByRole("combobox", { name: "Portfolio", exact: true });
  await expect(select).toHaveValue("");
  let releaseDelayedRequest = () => {};
  const released = new Promise<void>((resolve) => {
    releaseDelayedRequest = resolve;
  });
  const pending = page.waitForRequest((request) => {
    const url = new URL(request.url());
    return (
      url.pathname === "/api/v1/command/snapshot" &&
      url.searchParams.get("portfolio_id") === older.portfolio.id
    );
  });
  await page.route("**/api/v1/command/snapshot?*", async (route) => {
    const id = new URL(route.request().url()).searchParams.get("portfolio_id");
    if (id === older.portfolio.id) await released;
    await route.continue();
  });
  const delayed = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === "/api/v1/command/snapshot" &&
      new URL(response.url()).searchParams.get("portfolio_id") ===
        older.portfolio.id,
  );
  try {
    await select.selectOption(older.portfolio.id);
    await pending;
    await expect(
      page.getByText("Loading authorized source records…"),
    ).toBeVisible();
    await select.selectOption(newer.portfolio.id);
    await expect(
      page.getByRole("heading", { name: "No visible projects" }),
    ).toBeVisible();
  } finally {
    releaseDelayedRequest();
  }
  const late = (await (await delayed).json()) as Schemas["CommandSnapshot"];
  expect(late.projects.map((project) => project.id)).toContain(oldProject.id);
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
  await expect(select).toHaveValue(newer.portfolio.id);
  await expect(
    page.getByRole("heading", { name: "No visible projects" }),
  ).toBeVisible();
  await expect(
    page.getByText(oldProject.data.name, { exact: true }),
  ).toHaveCount(0);

  const sessions = await page.request.get("/api/v1/auth/sessions");
  expect(sessions.status()).toBe(200);
  const list = (await sessions.json()) as Schemas["SessionsView"];
  const current = list.items.find((session) => session.current);
  if (!current) throw new Error("Disposable session missing from its account");
  const revoke = await page.request.delete(
    "/api/v1/auth/sessions/" + current.id,
    {
      headers: newer.headers,
    },
  );
  expect(revoke.status()).toBe(200);
  expect((await page.request.get("/api/v1/auth/me")).status()).toBe(401);
  await page.reload();
  await expect(
    page.getByRole("link", { name: /^(Go to )?sign in$/i }).first(),
  ).toBeVisible();
  await expect(
    page.getByRole("combobox", { name: "Portfolio", exact: true }),
  ).toHaveCount(0);
});

test("P00 screens reflow and accept keyboard focus at native 200 percent browser zoom", async ({
  browser,
}, info) => {
  test.setTimeout(240000);
  const f = fixture();
  const origin = process.env.PPM_WEB_URL;
  if (!origin) throw new Error("Missing disposable browser origin");

  const extensionPath = info.outputPath("zoom-control");
  mkdirSync(extensionPath, { recursive: true });
  writeFileSync(
    join(extensionPath, "manifest.json"),
    JSON.stringify({
      name: "Disposable browser zoom check",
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

  const context = await browser.browserType().launchPersistentContext("", {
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
    await completeGuides(context);
    await context.route(/^https?:\/\//, async (route) => {
      if (new URL(route.request().url()).origin === origin)
        await route.continue();
      else await route.abort();
    });
    const page = context.pages()[0];
    await login(page, f, {
      email: f.command_email,
      organization: f.command_org,
    });
    const seeded = await records(page, f.command_org);
    const project = await seeded.project(
      "Long project label for keyboard navigation at native browser zoom",
    );
    const extension =
      context.serviceWorkers()[0] ??
      (await context.waitForEvent("serviceworker"));
    const zoom = await extension.evaluate(async (testOrigin) => {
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
      const [tab] = await tabs.query({ url: testOrigin + "/*" });
      if (tab?.id === undefined) throw new Error("Disposable PPM tab missing");
      await tabs.setZoom(tab.id, 2);
      return tabs.getZoom(tab.id);
    }, origin);
    expect(zoom).toBe(2);
    for (const entry of screenEntries(project)) {
      await test.step(entry.id + " at native 200 percent", async () => {
        await page.goto(entry.route);
        await expect(
          page.getByRole("heading", { name: entry.title, exact: true }).first(),
        ).toBeVisible();
        for (const theme of ["light", "dark"]) {
          const root = page.locator("html");
          if ((await root.getAttribute("data-theme")) !== theme) {
            await page
              .getByRole("button", {
                name: "Switch to " + theme + " theme",
                exact: true,
              })
              .click();
          }
          await expect(root).toHaveAttribute("data-theme", theme);
          await expect.soft
            .poll(() =>
              page.evaluate(() => ({
                width: window.innerWidth,
                overflow:
                  document.documentElement.scrollWidth > window.innerWidth,
              })),
            )
            .toEqual({ width: 720, overflow: false });
          if (entry.id === "01-dashboard" || entry.id === "07-capacity") {
            await page.screenshot({
              path: info.outputPath("zoom-" + entry.id + "-" + theme + ".png"),
              animations: "disabled",
            });
          }
        }
        await page.keyboard.press("Tab");
        await expect
          .poll(() =>
            page.evaluate(() => {
              const active = document.activeElement;
              return Boolean(
                active &&
                active !== document.body &&
                active !== document.documentElement,
              );
            }),
          )
          .toBe(true);
      });
    }
  } finally {
    await context.close();
  }
});
