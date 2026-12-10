import { randomUUID } from "node:crypto";
import { expect, test, type APIRequestContext } from "@playwright/test";

const password = "fixture-password-for-tests";
const headers = { "X-Analyst-Write": "1" };

async function register(request: APIRequestContext) {
  const email = `workspace-${randomUUID()}@example.test`;
  const response = await request.post("/api/v1/account/register", { headers, data: { email, password } });
  expect(response.status()).toBe(201);
  return email;
}

test("shares an explicit copy with a Viewer and lets an Editor update it", async ({ page, browser }, testInfo) => {
  test.setTimeout(60_000);
  const baseURL = testInfo.project.use.baseURL;
  test.skip(!process.env.PLAYWRIGHT_BASE_URL || !baseURL, "Requires the full stack.");
  await register(page.request);
  const teammateContext = await browser.newContext({ baseURL });
  try {
    const teammate = await teammateContext.newPage();
    const email = await register(teammate.request);
    await page.goto("/workspaces");
    await page.getByLabel("New workspace name").fill("Planning team");
    await page.getByRole("button", { name: "Create workspace" }).click();
    await expect(page.getByRole("heading", { name: "Planning team" })).toBeVisible();
    await page.getByLabel("Member email").fill(email);
    await page.getByRole("button", { name: "Add member" }).click();
    await expect(page.getByRole("combobox", { name: `Role for ${email}` })).toHaveValue("viewer");

    await page.goto("/data-upload");
    await page.getByLabel("Select files").setInputFiles({
      name: "Team metrics.csv", mimeType: "text/csv", buffer: Buffer.from("Month,Orders\nMay,15\nJune,23"),
    });
    await page.getByRole("button", { name: "Generate dashboard" }).click();
    await page.getByRole("button", { name: "Save to account" }).click();
    await expect(page.getByText("Dashboard saved to your account.")).toBeVisible();
    await page.getByLabel("Share in a workspace").selectOption({ label: "Planning team" });
    await page.getByRole("button", { name: "Save shared copy" }).click();
    await expect(page.getByText("Dashboard copy saved to the workspace.")).toBeVisible();

    await teammate.goto("/workspaces");
    await teammate.getByRole("button", { name: "Open shared dashboard" }).click();
    await expect(teammate.getByRole("heading", { name: "Team metrics" })).toBeVisible();
    await expect(teammate.getByLabel("Dashboard theme", { exact: true })).toBeDisabled();
    await expect(teammate.getByRole("button", { name: "Update shared dashboard" })).toHaveCount(0);

    await page.goto("/workspaces");
    await page.getByRole("combobox", { name: `Role for ${email}` }).selectOption("editor");
    await expect(page.getByRole("combobox", { name: `Role for ${email}` })).toHaveValue("editor");
    await teammate.reload();
    await teammate.getByLabel("Dashboard theme", { exact: true }).selectOption("pastel");
    await teammate.getByRole("button", { name: "Update shared dashboard" }).click();
    await expect(teammate.getByText("Shared dashboard updated.")).toBeVisible();

    await page.goto("/workspaces");
    await expect(page.getByRole("region", { name: "Shared dashboards" }).getByText(/Pastel/)).toBeVisible();
    await page.goto("/dashboard-library");
    await expect(page.getByRole("region", { name: "Saved to account" }).getByText(/Minimal Light · 2 rows/)).toBeVisible();
    const privateResponse = await teammate.request.get("/api/v1/dashboards");
    expect(await privateResponse.json()).toEqual([]);
  } finally {
    await teammateContext.close();
  }
});
