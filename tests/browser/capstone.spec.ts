import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, test, type Cookie, type Page } from "./test";

const origin = "http://localhost:3107";
const docs = "/api/v1/documents";
const portal = "Customer Onboarding Portal";
const pdf = readFileSync("tests/fixtures/capstone-release-review.pdf");
const digest = (bytes: Buffer) =>
  createHash("sha256").update(bytes).digest("hex");

test.skip(
  process.env.PPM_CAPSTONE !== "1" || process.env.PPM_WEB_URL !== origin,
  "Requires the disposable capstone environment",
);
test.use({ trace: "off" });

function manifest(key: string): string {
  return JSON.parse(
    readFileSync("artifacts/local/capstone/manifest.json", "utf8"),
  )[key];
}

// Keep sign-ins in worker memory so independent browser contexts use one login per actor.
const sessions = new Map<string, Cookie[]>();

async function login(page: Page, actor: "asha" | "priya" | "vera") {
  const fixture = JSON.parse(
    readFileSync("artifacts/local/capstone/credentials.json", "utf8"),
  );
  const existing = sessions.get(actor);
  if (existing) {
    await page.context().addCookies(existing);
  } else {
    await page.goto("/login");
    await page
      .getByLabel("Email address", { exact: true })
      .fill(fixture.people[actor].email);
    await page
      .getByLabel("Password", { exact: true })
      .fill(fixture.people[actor].password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await page.waitForURL("**/account");
    sessions.set(actor, await page.context().cookies());
  }
  const csrf = (await page.context().cookies()).find(
    (c) => c.name === "ppm_csrf",
  )!.value;
  return {
    origin,
    "x-csrf-token": csrf,
    "x-organization-id": fixture.organization_id as string,
  };
}

test("portfolio warning reconciles to delivery records and the released PDF", async ({
  page,
}, info) => {
  const errors: string[] = [];
  page.on("pageerror", (err) => errors.push(err.message));
  await login(page, "priya");
  await page.goto("/portfolios");
  await page
    .getByRole("row")
    .filter({ hasText: "Customer Experience Portfolio" })
    .getByRole("link", { name: "Open command center" })
    .click();
  await expect(page.getByLabel("Portfolio", { exact: true })).toHaveValue(
    manifest("portfolios:Customer Experience Portfolio"),
  );
  await expect(
    page.getByText("Health discrepancy", { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", {
      name: "Inspect Overdue critical milestones",
      exact: true,
    })
    .click();
  await expect(page.getByRole("dialog")).toContainText("Requirements agreed");
  await expect(page.getByRole("dialog")).toContainText("2026-10-14");
  await page.keyboard.press("Escape");
  await page
    .getByRole("heading", { name: portal, exact: true })
    .getByRole("link")
    .click();
  await expect(
    page.getByRole("heading", { name: portal, exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("Partial ledger · recorded entries only"),
  ).toBeVisible();
  for (const [tab, name, fact] of [
    ["Milestones", "Requirements agreed", "2026-10-14"],
    ["Budget lines", "Portal delivery budget", "200000"],
    ["Expenditure", "Portal design workshop", "20000"],
    ["Allocations", "portal allocation", "hours per day: 4"],
  ]) {
    await page.getByRole("button", { name: tab, exact: true }).click();
    const row = page
      .getByRole("region", { name: tab + " table", exact: true })
      .getByRole("row")
      .filter({ hasText: name });
    await expect(row).toContainText(fact);
    if (tab === "Milestones") {
      await expect(row).toContainText("critical: true");
      await expect(row).toContainText("Actual finish: Not recorded");
    }
    if (tab === "Allocations") {
      await expect(row).toContainText("2026-10-12");
      await expect(row).toContainText("2026-11-07");
    }
  }
  await page.getByRole("link", { name: "Supporting documents" }).click();
  await page
    .getByRole("button", { name: "Open Portal release review", exact: true })
    .click();
  await expect(page.getByText(digest(pdf), { exact: false })).toBeVisible();
  const downloaded = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Download verified original" })
    .click();
  expect(digest(readFileSync((await (await downloaded).path())!))).toBe(
    digest(pdf),
  );
  await page.screenshot({ path: info.outputPath("released-source.png") });
  expect(errors).toEqual([]);
});

test("web route accepts representative and maximum files and enforces both limits", async ({
  page,
}) => {
  test.setTimeout(180000);
  const auth = await login(page, "asha");
  const limit = 8 * 1024 * 1024;
  const envelope = 11_200_000;
  const xref = pdf.lastIndexOf("startxref");
  expect(xref).toBeGreaterThan(0);
  // PDF comments after the trailer keep all object offsets and the startxref line intact.
  const padding = Buffer.alloc(
    limit - pdf.length,
    "% Capstone boundary fixture\n",
  );
  padding[padding.length - 1] = 10;
  const maxPdf = Buffer.concat([
    pdf.subarray(0, xref),
    padding,
    pdf.subarray(xref),
  ]);
  function payload(bytes: Buffer, title: string) {
    return JSON.stringify({
      title,
      category: "sprint_report",
      project_id: manifest("projects:Records Archive"),
      filename: "review.pdf",
      content_base64: bytes.toString("base64"),
    });
  }
  for (const [i, bytes] of [pdf, maxPdf].entries()) {
    const data = payload(bytes, i ? "Boundary review" : "Transfer review");
    const response = await page.request.post(docs, {
      headers: {
        ...auth,
        "content-type": "application/json",
        "idempotency-key": i
          ? "2f3b6e38-c6a0-4ed5-8e62-fa80992d9509"
          : "5beff62d-edf9-477d-b695-d7bff95e4cbd",
      },
      data: i ? data.padEnd(envelope, " ") : data,
    });
    expect(response.status()).toBe(202);
    const { document, version_id } = await response.json();
    expect(document.versions[0].size).toBe(bytes.length);
    expect(document.versions[0].sha256).toBe(digest(bytes));
    await expect
      .poll(
        async () => {
          const status = await page.request.get(docs + "/" + document.id, {
            headers: auth,
          });
          return (await status.json()).versions[0].status;
        },
        { timeout: 75000, intervals: [1000] },
      )
      .toBe("ready");
    const ticket = await page.request.post(
      docs + "/versions/" + version_id + "/download-ticket",
      { headers: auth },
    );
    expect(ticket.status()).toBe(200);
    const file = await page.request.get(
      docs + "/versions/" + version_id + "/download",
      { headers: auth, params: { token: (await ticket.json()).token } },
    );
    expect(file.status()).toBe(200);
    expect(digest(await file.body())).toBe(digest(bytes));
  }
  for (const data of [
    payload(Buffer.alloc(limit + 1, 32), "Oversized file"),
    payload(pdf, "Oversized envelope").padEnd(envelope + 1, " "),
  ]) {
    const denied = await page.request.post(docs, {
      headers: {
        ...auth,
        "content-type": "application/json",
        "idempotency-key": crypto.randomUUID(),
      },
      data,
    });
    expect(denied.status()).toBe(413);
  }
});

test("Viewer can read granted records and cannot edit or retrieve outside the grant", async ({
  page,
  browser,
}) => {
  const admin = await login(page, "asha");
  const lookup = await page.request.get(docs, {
    headers: admin,
    params: { q: "Archive acceptance note" },
  });
  const [hidden] = (await lookup.json()).items;
  const version = docs + "/versions/" + hidden.versions[0].id;
  const ticket = await page.request.post(version + "/download-ticket", {
    headers: admin,
  });
  expect(ticket.status()).toBe(200);
  const token = (await ticket.json()).token;
  const viewerContext = await browser.newContext({ baseURL: origin });
  try {
    const viewer = await viewerContext.newPage();
    const auth = await login(viewer, "vera");
    const path = "/api/v1/delivery/projects/" + manifest("projects:" + portal);
    const original = await viewer.request.get(path, { headers: auth });
    expect(original.status()).toBe(200);
    const { data, revision } = await original.json();
    const forecast = "/api/v1/command/projects/";
    const visibleForecast = await viewer.request.get(
      forecast + manifest("projects:" + portal) + "/briefing",
      { headers: auth },
    );
    expect(visibleForecast.status()).toBe(200);
    const deniedForecast = await viewer.request.get(
      forecast + hidden.project_id + "/briefing",
      { headers: auth },
    );
    expect(deniedForecast.status()).toBe(404);
    const deniedChat = await viewer.request.post("/api/v1/ai/chat", {
      headers: auth,
      data: {
        project_id: hidden.project_id,
        question: "Tell me the next milestone.",
      },
    });
    expect(deniedChat.status()).toBe(404);
    const edit = await viewer.request.patch(path, {
      headers: { ...auth, "if-match": String(revision) },
      data: { ...data, description: "Viewer edit check" },
    });
    expect(edit.status()).toBe(403);
    const after = await viewer.request.get(path, { headers: auth });
    expect((await after.json()).revision).toBe(revision);
    const library = await viewer.request.get(docs, { headers: auth });
    const titles = (await library.json()).items.map(
      (d: { title: string }) => d.title,
    );
    expect(titles).toContain("Portal release review");
    expect(titles).not.toContain(hidden.title);
    expect(
      (
        await viewer.request.get(docs + "/" + hidden.id, { headers: auth })
      ).status(),
    ).toBe(404);
    expect(
      (
        await viewer.request.post(version + "/download-ticket", {
          headers: auth,
        })
      ).status(),
    ).toBe(404);
    expect(
      (
        await viewer.request.get(version + "/download", {
          headers: auth,
          params: { token },
        })
      ).status(),
    ).toBe(404);
  } finally {
    await viewerContext.close();
  }
});
