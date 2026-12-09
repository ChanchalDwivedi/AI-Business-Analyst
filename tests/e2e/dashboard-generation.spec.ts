import { expect, test } from "@playwright/test";

test("previews and generates grouped chart pages with a map and a suggested theme", async ({ page }) => {
  await page.route("**/api/v1/account", (route) => route.fulfill({ json: { account: null } }));
  await page.route("**/api/v1/dashboard-generation/theme", (route) => {
    expect(route.request().postDataJSON()).toEqual({
      domain: "sales", fields: ["Date", "Revenue", "Region", "Latitude", "Longitude"],
    });
    return route.fulfill({ json: { theme: "glass" } });
  });
  await page.goto("/data-upload");
  await page.getByLabel("Select files").setInputFiles({
    name: "Sales.csv", mimeType: "text/csv",
    buffer: Buffer.from("Date,Revenue,Region,Latitude,Longitude\n2026-01-01,10,West,37,-122\n2026-02-01,20,East,40,-74"),
  });
  await page.getByText("Automatic dashboard", { exact: true }).click();
  await page.getByLabel("Ask local AI to choose a theme").check();
  await page.getByRole("button", { name: "Preview automatic dashboard" }).click();
  const preview = page.getByRole("region", { name: "Dashboard generation preview" });
  await expect(preview.getByLabel("Preview theme", { exact: true })).toHaveValue("glass");
  await expect(preview.locator("canvas")).toHaveCount(1);
  await preview.getByRole("button", { name: "Generate from preview" }).click();
  const nav = page.getByRole("navigation", { name: "Dashboard pages" });
  await nav.getByRole("button", { name: "Trends" }).click();
  await expect(page.getByRole("heading", { name: "Revenue over time" })).toBeVisible();
  await nav.getByRole("button", { name: "Geography" }).click();
  await expect(page.getByRole("heading", { name: "Recorded locations" })).toBeVisible();
  await expect(page.locator(".live-dashboard .dashboard-chart canvas")).toHaveCount(1);
});
