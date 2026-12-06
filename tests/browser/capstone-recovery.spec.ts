import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "./test";

const origin = "http://localhost:3107";

test.skip(
  process.env.PPM_CAPSTONE !== "1" || process.env.PPM_WEB_URL !== origin,
  "Requires the disposable capstone environment",
);
test.use({ trace: "off", screenshot: "off", video: "off" });

function localLink(email: string, kind: "register" | "reset"): string {
  const output = execFileSync(
    process.env.PPM_CAPSTONE_PYTHON || "python",
    ["scripts/capstone.py", "mailbox", "--email", email, "--kind", kind],
    { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
  );
  const link = new URL(JSON.parse(output).link);
  if (link.origin !== origin || link.pathname !== "/account/complete") {
    throw new Error("The private mailbox produced a link outside capstone");
  }
  return link.href;
}

async function signIn(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("Email address", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  const response = page.waitForResponse(
    (r) =>
      r.url().endsWith("/api/v1/auth/login") && r.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  return (await response).status();
}

test("capstone local mailbox recovers a disposable account through the website", async ({
  page,
}) => {
  test.setTimeout(60_000);
  const email = `recovery-${randomUUID()}@example.com`;
  const initial = randomUUID();
  const replacement = randomUUID();
  const displayName = "Capstone recovery tester";
  await page.goto("/signup");
  await page.getByLabel("Email address").fill(email);
  await page
    .getByLabel("Organization name")
    .fill(`Recovery check ${randomUUID()}`);
  await page
    .getByRole("button", { name: "Send verification instructions" })
    .click();
  await expect(page.getByRole("status")).toContainText("If eligible");
  await page.goto(localLink(email, "register"));
  await page.getByLabel("Display name").fill(displayName);
  await page.getByLabel("Password (12–72 bytes)").fill(initial);
  await page.getByRole("button", { name: "Verify and continue" }).click();
  await expect(page.getByRole("status")).toContainText("Account verified");

  expect(await signIn(page, email, initial)).toBe(200);
  await page.waitForURL("**/account");
  await page.goto("/login");
  await expect(
    page.getByText("walkthrough-priya@example.com", { exact: true }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Forgot password?" }).click();
  await expect(
    page.getByRole("link", { name: "request a password reset on port 3000" }),
  ).toHaveAttribute("href", "http://localhost:3000/account/reset");
  await expect(
    page.getByText("python scripts/capstone.py mailbox --email YOUR_EMAIL", {
      exact: true,
    }),
  ).toBeVisible();
  await page.getByLabel("Email address").fill(email);
  await page
    .getByRole("button", { name: "Send recovery instructions" })
    .click();
  await expect(page.getByRole("status")).toContainText(
    "If the account is eligible",
  );

  await page.goto(localLink(email, "reset"));
  await page.getByLabel("Display name").fill(displayName);
  await page.getByLabel("Password (12–72 bytes)").fill(replacement);
  await page
    .getByRole("button", { name: "Reset password", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText("Password reset");
  expect((await page.request.get("/api/v1/auth/me")).status()).toBe(401);
  expect(await signIn(page, email, initial)).toBe(401);
  expect(await signIn(page, email, replacement)).toBe(200);
  await page.waitForURL("**/account");
});
