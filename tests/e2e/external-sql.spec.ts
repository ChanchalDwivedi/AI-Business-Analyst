import { expect, test } from "@playwright/test";

test("tests a SQL connection, previews selected columns, imports and refreshes a snapshot", async ({ page }) => {
  const email = "owner@example.test";
  const connectionId = "dc605b60-757c-4567-81ee-fd1132c1531d";
  const datasetId = "3abe2270-db3a-4ae6-8c28-4efcdeabfe2e";
  const summary = { id: datasetId, name: "reporting.orders", row_count: 2 };
  let imported = false;
  await page.route("**/api/v1/account", (route) => route.fulfill({ json: {
    account: { email, appearance: null, display_name: null },
  } }));
  await page.route("**/api/v1/datasets", (route) => route.fulfill({ json: imported ? [summary] : [] }));
  await page.route("**/api/v1/external-connections", (route) => route.fulfill({ json: [{
    id: connectionId, name: "Reporting", engine: "postgresql", host: "db.example.test",
    port: 5432, database: "reporting", username: "reader",
  }] }));
  await page.route("**/api/v1/external-connections/**", async (route) => {
    const path = new URL(route.request().url()).pathname.split("/").at(-1);
    switch (path) {
      case "test":
        expect(route.request().postDataJSON().host).toBe("db.example.test");
        return route.fulfill({ json: { ok: true } });
      case "discover":
        return route.fulfill({ json: [{ schema_name: "reporting", name: "orders", kind: "view", columns: ["Amount", "Notes"] }] });
      case "preview":
        expect(route.request().postDataJSON()).toEqual({
          schema_name: "reporting", table: "orders", columns: ["Amount"], limit: 2,
        });
        return route.fulfill({ json: { name: summary.name, columns: ["Amount"], rows: [["42"]] } });
      case "import":
        imported = true;
        return route.fulfill({ status: 201, json: summary });
      case "imports":
        return route.fulfill({ json: imported ? [{ id: datasetId, name: summary.name, connection_id: connectionId }] : [] });
      case "refresh":
        return route.fulfill({ json: summary });
      case "query":
        expect(route.request().postDataJSON()).toEqual({ query: "SELECT Amount FROM orders", limit: 2 });
        return route.fulfill({ json: { name: "SQL query", columns: ["Amount"], rows: [["42"]] } });
      case "query-history":
        return route.fulfill({ json: [{ id: "6d95c776-6b1e-4ec3-b2f7-67e776e46015", query: "SELECT Amount FROM orders", createdAt: "2026-12-09T08:00:00Z" }] });
      default:
        return route.abort();
    }
  });
  await page.goto("/data-upload");
  await page.getByText("External SQL databases", { exact: true }).click();
  const section = page.getByRole("region", { name: "External SQL databases" });
  await section.getByText("Add connection", { exact: true }).click();
  await section.getByLabel("Connection name").fill("Reporting");
  await section.getByLabel("Host").fill("db.example.test");
  await section.getByLabel("Database", { exact: true }).fill("reporting");
  await section.getByLabel("Database username").fill("reader");
  await section.getByLabel("Database password").fill("local-test-password");
  await section.getByRole("button", { name: "Test connection" }).click();
  await expect(section.getByText("Connection succeeded.")).toBeVisible();
  await section.getByLabel("Saved connection").selectOption(connectionId);
  await section.getByRole("button", { name: "Discover tables and views" }).click();
  await section.getByRole("checkbox", { name: "Notes" }).uncheck();
  await section.getByLabel("Maximum rows").fill("2");
  await section.getByRole("button", { name: "Preview selection" }).click();
  await expect(section.getByRole("cell", { name: "42" })).toBeVisible();
  await section.getByRole("button", { name: "Import selection" }).click();
  await expect(section.getByText("Imported 2 rows. Open the snapshot under Saved datasets.")).toBeVisible();
  await section.getByRole("button", { name: "Refresh dataset" }).click();
  await expect(section.getByText("Refreshed reporting.orders with 2 rows.")).toBeVisible();
  await section.getByRole("textbox", { name: "Query" }).fill("SELECT Amount FROM orders");
  await section.getByLabel("Maximum result rows").fill("2");
  await section.getByRole("button", { name: "Run query" }).click();
  await expect(section.getByRole("cell", { name: "42" }).last()).toBeVisible();
  await section.getByText("Query history (1)").click();
  await expect(section.getByRole("button", { name: /SELECT Amount FROM orders/ })).toBeVisible();
});
