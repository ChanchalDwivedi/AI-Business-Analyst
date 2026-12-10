import { expect, test } from "@playwright/test";

test("exports selected pages as an image and submits every page for PDF", async ({ page }) => {
  await page.route("**/api/v1/account", (route) => route.fulfill({ json: { account: {
    email: "export@example.test", appearance: null, display_name: null,
  } } }));
  await page.route("**/api/v1/dashboards/export/pdf", async (route) => {
    const body = route.request().postDataBuffer();
    expect(route.request().headers()["content-type"]).toContain("multipart/form-data");
    expect(body?.toString("latin1").match(/name="pages"/g)).toHaveLength(4);
    await route.fulfill({ contentType: "application/pdf", body: "%PDF-1.4" });
  });
  await page.goto("/data-upload");
  await page.getByLabel("Select files").setInputFiles({
    name: "Sales.csv", mimeType: "text/csv",
    buffer: Buffer.from("Date,Revenue,Region\n2026-01-01,10,West\n2026-02-01,20,East"),
  });
  await page.getByText("Automatic dashboard", { exact: true }).click();
  await page.getByRole("button", { name: "Preview automatic dashboard" }).click();
  await page.getByRole("button", { name: "Generate from preview" }).click();
  const pages = page.getByRole("navigation", { name: "Dashboard pages" });
  await pages.getByRole("button", { name: "Trends" }).click();
  const dashboard = page.getByRole("article", { name: "Generated dashboard" });
  const topBefore = await dashboard.evaluate((element) => element.getBoundingClientRect().top + window.scrollY);
  await page.locator('summary[aria-label="Export dashboard"]').click();
  expect(await dashboard.evaluate((element) => element.getBoundingClientRect().top + window.scrollY)).toBeCloseTo(topBefore);
  expect(await page.locator("html").evaluate((html) => html.scrollWidth)).toBe(await page.locator("html").evaluate((html) => html.clientWidth));
  await page.getByLabel("Export page scope").selectOption("selected");
  const scope = page.getByRole("group", { name: "Export pages" });
  await scope.getByRole("checkbox", { name: "Overview" }).check();
  await scope.getByRole("checkbox", { name: "Trends" }).check();
  const png = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download PNG" }).click();
  expect((await png).suggestedFilename()).toMatch(/-pages\.png$/);
  await expect(pages.getByRole("button", { name: "Trends" })).toHaveAttribute("aria-pressed", "true");
  await page.getByLabel("Export page scope").selectOption("all");
  const pdf = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download PDF" }).click();
  expect((await pdf).suggestedFilename()).toMatch(/-pages\.pdf$/);
});
