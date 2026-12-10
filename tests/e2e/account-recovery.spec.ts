import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

const headers = { "X-Analyst-Write": "1" };
const password = "fixture-original-password";
const replacement = "fixture-replacement-password";

test("edits the profile, resets through email and revokes prior sessions", async ({ page, browser }, testInfo) => {
  test.setTimeout(60_000);
  const baseURL = testInfo.project.use.baseURL;
  const inbox = process.env.PLAYWRIGHT_MAILPIT_URL;
  test.skip(!process.env.PLAYWRIGHT_BASE_URL || !baseURL || !inbox, "Requires the full stack and Mailpit.");
  const email = `recovery-${randomUUID()}@example.test`;
  expect((await page.request.post("/api/v1/account/register", { headers, data: {email, password} })).status()).toBe(201);
  const otherContext = await browser.newContext({ baseURL });
  try {
    await page.goto("/settings");
    await page.getByLabel("Display name").fill("Alex Analyst");
    await page.getByRole("button", { name: "Save display name" }).click();
    await expect(page.getByText("Display name saved.")).toBeVisible();
    await page.reload();
    await expect(page.getByLabel("Display name")).toHaveValue("Alex Analyst");

    const other = await otherContext.newPage();
    await other.goto("/settings");
    await other.getByRole("link", { name: "Forgot password?", exact: true }).click();
    await other.getByLabel("Recovery email").fill(email);
    await other.getByRole("button", { name: "Send reset link" }).click();
    await expect(other.getByText(/If an account exists/)).toBeVisible();
    const mailURL = new URL("/view/latest.txt", inbox);
    mailURL.searchParams.set("query", `to:${email}`);
    let resetLink: string | undefined;
    await expect.poll(async () => {
      const response = await other.request.get(mailURL.href);
      if (response.ok()) resetLink = (await response.text()).match(/http[^\s]+\/settings#reset=[\w-]+/)?.[0];
      return Boolean(resetLink);
    }, { timeout: 10_000 }).toBe(true);
    const reset = new URL(resetLink!);
    await other.goto(`/settings${reset.hash}`);
    await other.getByLabel("New password", { exact: true }).fill(replacement);
    await other.getByLabel("Confirm new password").fill(replacement);
    await other.getByRole("button", { name: "Reset password", exact: true }).click();
    await expect(other.getByText("Password reset. Sign in with your new password.")).toBeVisible();
    await expect(other).toHaveURL(/\/settings$/);
    await page.reload();
    await expect(page.getByRole("button", { name: "Sign in", exact: true })).toBeVisible();

    await other.getByLabel("Email", { exact: true }).fill(email);
    await other.getByLabel("Password", { exact: true }).fill(replacement);
    await other.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(other.getByText(`Signed in as ${email}`)).toBeVisible();
    expect((await page.request.post("/api/v1/account/login", { headers, data: { email, password: replacement } })).status()).toBe(200);
    await other.getByLabel("Current password").fill(replacement);
    await other.getByRole("button", { name: "Sign out all devices" }).click();
    await expect(other.getByText("Signed out on all devices.")).toBeVisible();
    expect((await (await page.request.get("/api/v1/account")).json()).account).toBeNull();
  } finally {
    await otherContext.close();
  }
});
