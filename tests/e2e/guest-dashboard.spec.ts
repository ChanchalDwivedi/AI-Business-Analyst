import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";

const activeKey = "ai-business-analyst.active-dashboard.v1";

async function generate(page: Page) {
  await page.goto("/data-upload");
  await page.getByLabel("Select files").setInputFiles({
    name: "Guest.csv", mimeType: "text/csv", buffer: Buffer.from("Team,Amount,Budget\nNorth,12,20\nNorth East,30,40\nSouth,4,6"),
  });
  await page.getByRole("button", { name: "Generate dashboard" }).click();
  await expect(page.getByRole("heading", { name: "Guest", exact: true })).toBeVisible();
}

test("keeps the draft through restricted actions and failed sign-in, then removes expired data", async ({ page }) => {
  await page.route("**/api/v1/account", (route) => route.fulfill({ json: { account: null } }));
  await page.route("**/api/v1/account/login", (route) => route.fulfill({
    status: 401, json: { error: { code: "invalid_credentials", message: "Invalid email or password.", request_id: "guest-test" } },
  }));
  await generate(page);
  await page.getByRole("searchbox", { name: "Filter records" }).fill("North");
  await page.locator('summary[aria-label="Export dashboard"]').click();
  for (const action of ["Save to account", "Download PDF", "Download HTML"]) {
    await page.getByRole("button", { name: action }).click();
    const modal = page.getByRole("dialog", { name: "Sign in to continue" });
    await expect(modal).toBeVisible();
    if (action === "Download PDF") {
      await modal.getByLabel("Email", { exact: true }).fill("guest@example.test");
      await modal.getByLabel("Password", { exact: true }).fill("incorrect-password");
      await modal.getByRole("button", { name: "Sign in", exact: true }).click();
      await expect(modal.getByRole("alert")).toHaveText("Invalid email or password.");
    }
    await modal.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(modal).toHaveCount(0);
    await expect(page.getByRole("searchbox", { name: "Filter records" })).toHaveValue("North");
  }
  await page.reload();
  await expect(page.getByRole("searchbox", { name: "Filter records" })).toHaveValue("North");
  await page.evaluate((key) => {
    const record = JSON.parse(sessionStorage.getItem(key)!);
    sessionStorage.setItem(key, JSON.stringify({ ...record, expiresAt: Date.now() - 1 }));
  }, activeKey);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Start with a dataset" })).toBeVisible();
  expect(await page.evaluate((key) => sessionStorage.getItem(key), activeKey)).toBeNull();
  expect(await page.evaluate(() => localStorage.getItem("ai-business-analyst.dashboard-drafts.v1"))).toBeNull();
});

test("transfers the full adjusted guest dashboard on registration and finishes the requested export", async ({ page, browser }, testInfo) => {
  test.skip(!process.env.PLAYWRIGHT_BASE_URL, "Requires the full application and PostgreSQL.");
  test.setTimeout(60_000);
  const email = `guest-${randomUUID()}@example.test`;
  const password = "guest-fixture-password";
  await page.route("**/api/v1/dashboard-ai", async (route) => {
    expect(route.request().postDataJSON()).toEqual({
      prompt: "Replace the charts with a bar chart for Budget.",
      charts: [{ kind: "line", measure: 1 }, { kind: "bar", measure: 1 }],
      columns: [{ index: 1, name: "Amount" }, { index: 2, name: "Budget" }],
    });
    await route.fulfill({ json: { charts: [{ kind: "bar", measure: 2 }], message: "Suggested 1 chart for the layout." } });
  });
  await generate(page);
  await page.getByRole("searchbox", { name: "Filter records" }).fill("North");
  await page.getByLabel("Sort column").selectOption("1");
  await page.getByLabel("Sort order").selectOption("descending");
  await page.getByLabel("Chart layout").selectOption("stack");
  await page.getByLabel("Dashboard theme", { exact: true }).selectOption("pastel");
  await page.getByRole("button", { name: "Dashboard chatbot", exact: true }).click();
  await page.getByRole("button", { name: "AI chart assistant", exact: true }).click();
  await page.getByLabel("Message", { exact: true }).fill("Replace the charts with a bar chart for Budget.");
  await page.getByRole("button", { name: "Send message" }).click();
  await page.getByRole("button", { name: "Apply chart changes" }).click();
  await page.getByRole("button", { name: "Close dashboard chatbot" }).click();
  await expect(page.getByRole("heading", { name: "Bar · Budget" })).toBeVisible();
  await expect(page.locator(".dashboard-chart canvas")).toHaveCount(1);

  await page.locator('summary[aria-label="Export dashboard"]').click();
  await page.getByRole("button", { name: "Download HTML" }).click();
  const modal = page.getByRole("dialog", { name: "Sign in to continue" });
  await modal.getByRole("button", { name: "Create an account", exact: true }).click();
  await modal.getByLabel("Email", { exact: true }).fill(email);
  await modal.getByLabel("Password", { exact: true }).fill(password);
  const exportFile = page.waitForEvent("download");
  await modal.getByRole("button", { name: "Create account", exact: true }).click();
  expect((await exportFile).suggestedFilename()).toBe("Guest-pastel.html");
  await expect(modal).toHaveCount(0);

  const other = await browser.newContext({ baseURL: testInfo.project.use.baseURL });
  try {
    const reopened = await other.newPage();
    await reopened.goto("/settings");
    await reopened.getByLabel("Email", { exact: true }).fill(email);
    await reopened.getByLabel("Password", { exact: true }).fill(password);
    await reopened.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(reopened.getByText(`Signed in as ${email}`)).toBeVisible();
    await reopened.goto("/dashboard-library");
    await reopened.getByRole("button", { name: "Open saved dashboard" }).click();
    await expect(reopened.getByLabel("Dashboard theme", { exact: true })).toHaveValue("pastel");
    await expect(reopened.getByLabel("Chart layout")).toHaveValue("stack");
    await expect(reopened.getByLabel("Sort column")).toHaveValue("1");
    await expect(reopened.getByLabel("Sort order")).toHaveValue("descending");
    await expect(reopened.getByRole("searchbox", { name: "Filter records" })).toHaveValue("North");
    await expect(reopened.getByRole("cell").first()).toHaveText("North East");
    await expect(reopened.getByRole("heading", { name: "Bar · Budget" })).toBeVisible();
    await expect(reopened.locator(".dashboard-chart canvas")).toHaveCount(1);
  } finally {
    await other.close();
  }
});

test("retains the draft after a transfer error and retries with the same dashboard ID", async ({ page }) => {
  test.skip(!process.env.PLAYWRIGHT_BASE_URL, "Requires the full application and PostgreSQL.");
  test.setTimeout(60_000);
  const email = `returning-${randomUUID()}@example.test`;
  const password = "guest-fixture-password";
  const write = { "X-Analyst-Write": "1" };
  expect((await page.request.post("/api/v1/account/register", {
    headers: write, data: { email, password },
  })).status()).toBe(201);
  expect((await page.request.post("/api/v1/account/logout", { headers: write })).ok()).toBe(true);
  await generate(page);
  const attempts: string[] = [];
  await page.route("**/api/v1/dashboards/*", async (route) => {
    if (route.request().method() !== "PUT") return route.continue();
    attempts.push(route.request().postDataJSON().id);
    if (attempts.length === 1) return route.fulfill({
      status: 409, json: { error: { code: "dashboard_limit", message: "Save unavailable.", request_id: "transfer-test" } },
    });
    return route.continue();
  });
  await page.getByRole("button", { name: "Save to account" }).click();
  const modal = page.getByRole("dialog", { name: "Sign in to continue" });
  await modal.getByLabel("Email", { exact: true }).fill(email);
  await modal.getByLabel("Password", { exact: true }).fill(password);
  await modal.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Use Save to account to retry");
  await page.reload();
  await expect(page.getByRole("heading", { name: "Guest", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Save to account" }).click();
  await expect(page.getByText("Dashboard saved to your account.")).toBeVisible();
  expect(attempts).toHaveLength(2);
  expect(attempts[0]).toBe(attempts[1]);
});
