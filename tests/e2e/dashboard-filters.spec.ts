import { expect, test } from "@playwright/test";

test("filters a chart, explores records, and persists a cross-filter", async ({ page }) => {
  await page.route("**/api/v1/account", (route) => route.fulfill({ json: { account: null } }));
  await page.goto("/data-upload");
  await page.getByLabel("Select files").setInputFiles({
    name: "Sales.csv", mimeType: "text/csv",
    buffer: Buffer.from("Region,Amount,Date\nNorth,10,2026-01-01\nSouth,20,2026-01-02\nEast,30,2026-02-01"),
  });
  await page.getByRole("button", { name: "Generate dashboard" }).click();
  await page.getByText("Dashboard filters", { exact: true }).click();
  await page.getByRole("button", { name: "Add filter", exact: true }).click();
  await page.getByLabel("Filter field").selectOption({ label: "Date" });
  await page.getByLabel("Filter type").selectOption("date");
  await page.getByLabel("End date").fill("2026-01-31");
  await page.getByRole("button", { name: "Apply filter", exact: true }).click();
  const table = page.getByRole("region", { name: "Dataset rows" });
  await expect(table.getByRole("cell", { name: "East" })).toHaveCount(0);
  await page.getByText("Line · Amount filters", { exact: true }).click();
  await page.getByText(/Dashboard filters \(1\)/).click();
  await page.getByRole("button", { name: "Add filter", exact: true }).click();
  await page.getByLabel("Search values").fill("South");
  await page.getByRole("checkbox", { name: "South" }).check();
  await page.getByRole("button", { name: "Apply filter", exact: true }).click();
  const point = page.getByLabel("Explore data point for Line · Amount", { exact: true });
  await expect(point.getByRole("option")).toHaveCount(2);
  await expect(table.getByRole("cell", { name: "North" })).toBeVisible();
  await point.selectOption("0");
  const exploration = page.getByRole("region", { name: "Explore chart selection" });
  await exploration.getByLabel("Drill down by").selectOption({ label: "Region" });
  await exploration.getByRole("button", { name: "South", exact: true }).click();
  await exploration.getByRole("button", { name: "Drill through to records" }).click();
  await expect(exploration.getByRole("cell", { name: "South" })).toBeVisible();
  await exploration.getByRole("button", { name: "Filter dashboard by selection" }).click();
  await page.reload();
  await expect(table.getByRole("cell", { name: "North" })).toHaveCount(0);
  await expect(table.getByRole("cell", { name: "South" })).toBeVisible();
  await page.getByRole("button", { name: "Reset all filters" }).click();
  await expect(table.getByRole("cell", { name: "East" })).toBeVisible();
});
