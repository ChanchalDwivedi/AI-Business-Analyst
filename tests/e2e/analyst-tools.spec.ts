import { expect, test } from "@playwright/test";

test("switches between the SQL editor, query history, and KPI alerts", async ({ page }) => {
  const dataset = { id: "sales", name: "Sales", columns: ["Region", "Revenue"] };
  const previousSql = "SELECT Region, Revenue FROM dataset";
  await page.route("**/api/v1/account", (route) => route.fulfill({
    json: { account: { email: "owner@example.test", appearance: null, display_name: null } },
  }));
  await page.route("**/api/v1/dashboards", (route) => route.fulfill({ json: [] }));
  await page.route("**/api/v1/analyst/catalog", (route) => route.fulfill({ json: [dataset] }));
  await page.route("**/api/v1/analyst/alerts", (route) => route.fulfill({ json: [] }));
  await page.route("**/api/v1/analyst/history", (route) => route.fulfill({
    json: [{
      id: "history", datasetId: dataset.id, datasetName: dataset.name, sql: previousSql,
      status: "success", rowCount: 1, durationMs: 2, errorMessage: null, createdAt: "2026-12-01T00:00:00Z",
    }],
  }));
  await page.route("**/api/v1/analyst/query", (route) => {
    expect(route.request().postDataJSON()).toEqual({ datasetId: dataset.id, sql: previousSql });
    return route.fulfill({ json: { columns: dataset.columns, rows: [["West", 4200]], rowCount: 1, durationMs: 2 } });
  });

  await page.goto("/analyst-tools");
  await expect(page.getByRole("heading", { name: "SQL query editor" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Query history" })).toBeHidden();
  await page.getByRole("button", { name: "Query history" }).click();
  await page.getByRole("button", { name: "Load query" }).click();
  const editor = page.getByRole("textbox", { name: "Read-only SQL query" });
  await expect(editor).toHaveValue(previousSql);
  await expect(editor).toBeFocused();
  await page.getByRole("button", { name: "Run query" }).click();
  await expect(page.getByRole("region", { name: "Query results" }).getByRole("cell", { name: "4200" })).toBeVisible();

  await page.getByRole("button", { name: "KPI targets and alerts" }).click();
  await expect(page.getByRole("heading", { name: "KPI targets and alerts" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Save alert" })).toBeDisabled();
  await page.getByRole("button", { name: "SQL query editor" }).click();
  await expect(page.getByRole("cell", { name: "4200" })).toBeVisible();
});
