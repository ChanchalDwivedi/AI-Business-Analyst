# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: analyst-tools.spec.ts >> switches between the SQL editor, query history, and KPI alerts
- Location: tests\e2e\analyst-tools.spec.ts:3:1

# Error details

```
Test timeout of 30000ms exceeded.
```

```
Error: page.goto: net::ERR_ABORTED; maybe frame was detached?
Call log:
  - navigating to "http://127.0.0.1:3302/analyst-tools", waiting until "load"

```

# Test source

```ts
  1  | import { expect, test } from "@playwright/test";
  2  | 
  3  | test("switches between the SQL editor, query history, and KPI alerts", async ({ page }) => {
  4  |   const dataset = { id: "sales", name: "Sales", columns: ["Region", "Revenue"] };
  5  |   const previousSql = "SELECT Region, Revenue FROM dataset";
  6  |   await page.route("**/api/v1/account", (route) => route.fulfill({
  7  |     json: { account: { email: "owner@example.test", appearance: null, display_name: null } },
  8  |   }));
  9  |   await page.route("**/api/v1/dashboards", (route) => route.fulfill({ json: [] }));
  10 |   await page.route("**/api/v1/analyst/catalog", (route) => route.fulfill({ json: [dataset] }));
  11 |   await page.route("**/api/v1/analyst/alerts", (route) => route.fulfill({ json: [] }));
  12 |   await page.route("**/api/v1/analyst/history", (route) => route.fulfill({
  13 |     json: [{
  14 |       id: "history", datasetId: dataset.id, datasetName: dataset.name, sql: previousSql,
  15 |       status: "success", rowCount: 1, durationMs: 2, errorMessage: null, createdAt: "2026-12-01T00:00:00Z",
  16 |     }],
  17 |   }));
  18 |   await page.route("**/api/v1/analyst/query", (route) => {
  19 |     expect(route.request().postDataJSON()).toEqual({ datasetId: dataset.id, sql: previousSql });
  20 |     return route.fulfill({ json: { columns: dataset.columns, rows: [["West", 4200]], rowCount: 1, durationMs: 2 } });
  21 |   });
  22 | 
> 23 |   await page.goto("/analyst-tools");
     |              ^ Error: page.goto: net::ERR_ABORTED; maybe frame was detached?
  24 |   await expect(page.getByRole("heading", { name: "SQL query editor" })).toBeVisible();
  25 |   await expect(page.getByRole("heading", { name: "Query history" })).toBeHidden();
  26 |   await page.getByRole("button", { name: "Query history" }).click();
  27 |   await page.getByRole("button", { name: "Load query" }).click();
  28 |   const editor = page.getByRole("textbox", { name: "Read-only SQL query" });
  29 |   await expect(editor).toHaveValue(previousSql);
  30 |   await expect(editor).toBeFocused();
  31 |   await page.getByRole("button", { name: "Run query" }).click();
  32 |   await expect(page.getByRole("region", { name: "Query results" }).getByRole("cell", { name: "4200" })).toBeVisible();
  33 | 
  34 |   await page.getByRole("button", { name: "KPI targets and alerts" }).click();
  35 |   await expect(page.getByRole("heading", { name: "KPI targets and alerts" })).toBeVisible();
  36 |   await expect(page.getByRole("button", { name: "Save alert" })).toBeDisabled();
  37 |   await page.getByRole("button", { name: "SQL query editor" }).click();
  38 |   await expect(page.getByRole("cell", { name: "4200" })).toBeVisible();
  39 | });
  40 | 
```