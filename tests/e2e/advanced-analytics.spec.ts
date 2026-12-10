import { expect, test } from "@playwright/test";

test("runs monthly analytics and restores a saved report after reload", async ({ page }) => {
  await page.route("**/api/v1/account", (route) => route.fulfill({ json: { account: null } }));
  await page.goto("/data-upload");
  const rows = Array.from({ length: 6 }, (_, i) => `2026-0${i + 1}-01,${10 + i}`).join("\n");
  await page.getByLabel("Select files").setInputFiles({
    name: "Analytics.csv", mimeType: "text/csv", buffer: Buffer.from(`Month,Revenue\n${rows}`),
  });
  await page.getByRole("button", { name: "Generate dashboard" }).click();
  await page.getByRole("button", { name: "Dashboard chatbot", exact: true }).click();
  await page.getByRole("button", { name: "Advanced analytics", exact: true }).click();
  await page.getByLabel("Analysis message").fill("Forecast Revenue for 3 months");
  await page.getByRole("button", { name: "Send analysis message" }).click();
  const results = page.getByRole("region", { name: "Analysis results" });
  await expect(results.getByText("Month-over-month performance", { exact: true })).toBeVisible();
  await expect(results.getByText("Linear forecast and approximate uncertainty", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Keep analysis in dashboard history" }).click();
  await page.reload();
  await page.getByRole("button", { name: "Dashboard chatbot", exact: true }).click();
  await page.getByRole("button", { name: "Advanced analytics", exact: true }).click();
  await page.getByLabel("Analysis history").selectOption({ index: 1 });
  await expect(results.getByText("Month-over-month performance", { exact: true })).toBeVisible();
});
