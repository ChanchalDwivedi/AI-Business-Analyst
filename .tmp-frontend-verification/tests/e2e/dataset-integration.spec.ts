import { expect, test } from "@playwright/test";

test("combines staged files and uses the unified result for a dashboard", async ({ page }) => {
  await page.route("**/api/v1/account", (route) => route.fulfill({ json: { account: null } }));
  await page.goto("/data-upload");
  await page.getByLabel("Select files").setInputFiles([
    { name: "Orders.csv", mimeType: "text/csv", buffer: Buffer.from("ID,Amount\n1,10\n2,20") },
    { name: "Regions.csv", mimeType: "text/csv", buffer: Buffer.from("ID,Region\n1,North\n3,West") },
  ]);
  await page.getByText("Combine datasets", { exact: true }).click();
  await page.getByRole("checkbox", { name: "Orders.csv" }).check();
  await page.getByRole("checkbox", { name: "Regions.csv" }).check();
  await page.getByRole("button", { name: "Load integration sources" }).click();
  await page.getByLabel("Operation 1", { exact: true }).selectOption("full");
  await page.getByLabel("Left key 1", { exact: true }).selectOption("ID");
  await page.getByLabel("Right key 1", { exact: true }).selectOption("ID");
  await page.getByRole("button", { name: "Preview relationship" }).click();
  await page.getByRole("button", { name: "Use unified dataset" }).click();
  await page.getByRole("button", { name: "Generate dashboard" }).click();
  const dashboard = page.getByRole("article", { name: "Generated dashboard" });
  await expect(dashboard.getByRole("cell", { name: "North", exact: true })).toBeVisible();
  await expect(dashboard.getByRole("cell", { name: "West", exact: true })).toBeVisible();
});
