import { expect, test } from "@playwright/test";

test("opens report history and keeps wide evidence inside the preview", async ({ page }) => {
  const createdAt = "2026-01-01T12:00:00Z";
  await page.route("**/api/v1/account", (route) => route.fulfill({ json: { account: {
    email: "reports@example.test", appearance: null, display_name: null,
  } } }));
  await page.route("**/api/v1/datasets", (route) => route.fulfill({ json: [] }));
  const report = {
    title: "Quarterly performance",
    reportType: "performance",
    createdAt,
    evidence: [],
    sections: [{ title: "Findings", body: "", items: ["Revenue increased over the period."] }],
    charts: [{ id: "revenue", title: "Revenue trend", kind: "line", labels: ["January", "February"], values: [10, 15] }],
    tables: [{
      id: "summary", title: "Monthly summary",
      columns: ["Month", "Recognized revenue", "Operating costs", "Net profit", "Gross margin", "Customer count"],
      rows: [["January", 10, 5, 5, "50%", 2]],
    }],
  };
  await page.route("**/api/v1/reports", (route) => route.fulfill({ json: { reports: [{
    id: "report-1", ...report, status: "completed", completedAt: createdAt, result: report, failure: null,
  }] } }));
  await page.route("**/api/v1/reports/schedules/list", (route) => route.fulfill({ json: { schedules: [] } }));
  await page.goto("/reports");
  await expect(page.getByLabel("Saved dataset")).toBeEnabled();
  await page.locator("summary").filter({ hasText: "Report options" }).click();
  await expect(page.getByLabel(/Uncertainty and limitations/)).toBeVisible();
  await page.getByLabel("Schedule email delivery when saving").check();
  await expect(page.getByLabel("Recipients (comma separated)")).toBeVisible();
  await page.getByRole("button", { name: "Open report" }).click();

  const preview = page.getByRole("region", { name: "Report preview" });
  await expect(preview.getByRole("heading", { name: report.title })).toBeFocused();
  await expect(preview.getByRole("button", { name: "Download HTML" })).toBeVisible();
  await expect(preview.getByRole("table", { name: /Revenue trend/ })).toBeHidden();
  await preview.locator("summary").filter({ hasText: "Chart data" }).click();
  await expect(preview.getByRole("table", { name: /Revenue trend/ })).toBeVisible();
  const table = preview.getByRole("region", { name: "Monthly summary" });
  if (test.info().project.name === "mobile") {
    expect(await table.evaluate((element) => element.scrollWidth > element.clientWidth)).toBe(true);
  }
  expect(await page.locator("html").evaluate((html) => html.scrollWidth)).toBe(await page.locator("html").evaluate((html) => html.clientWidth));
});
