import { expect, test } from "@playwright/test";

test("calculates a derived column and restores its KPI after reload", async ({ page }) => {
  await page.route("**/api/v1/account", (route) => route.fulfill({ json: { account: null } }));
  await page.goto("/data-upload");
  await page.getByLabel("Select files").setInputFiles({
    name: "Revenue.csv", mimeType: "text/csv", buffer: Buffer.from("Revenue,Cost\n100,30\n50,20"),
  });
  await page.getByRole("button", { name: "Generate dashboard" }).click();
  await page.getByText("KPIs and calculations", { exact: true }).click();
  await page.getByLabel("Calculation type").selectOption("column");
  await page.getByLabel("Calculation name").fill("Profit");
  await page.getByLabel("Formula", { exact: true }).fill("[Revenue] - [Cost]");
  await page.getByRole("button", { name: "Add calculation" }).click();
  await page.getByLabel("Calculation type").selectOption("metric");
  await page.getByLabel("Calculation name").fill("Total profit");
  await page.getByLabel("Formula", { exact: true }).fill("SUM([Profit])");
  await page.getByRole("button", { name: "Add calculation" }).click();
  const kpis = page.locator('dl[aria-label="Custom KPIs"]');
  await expect(kpis.getByText("Total profit", { exact: true })).toBeVisible();
  await expect(kpis.getByText("100", { exact: true })).toBeVisible();
  await page.reload();
  await expect(kpis.getByText("100", { exact: true })).toBeVisible();
});
