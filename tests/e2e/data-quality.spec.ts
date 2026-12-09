import { expect, test } from "@playwright/test";

test("previews cleaning, rejects a proposal and approves an explicit change", async ({ page }) => {
  await page.route("**/api/v1/account", (route) => route.fulfill({ json: { account: null } }));
  await page.goto("/data-upload");
  await page.getByLabel("Select files").setInputFiles({
    name: "Cleaning.csv", mimeType: "text/csv",
    buffer: Buffer.from("Region,Amount\nNorth,20\nNorth,20\nSouth,4"),
  });
  await page.getByText("Data quality and cleaning", { exact: true }).click();
  await expect(page.getByText("1 exact duplicate rows.")).toBeVisible();
  await page.getByLabel("Operation", { exact: true }).selectOption("dedupe");
  await page.getByRole("button", { name: "Queue rule", exact: true }).click();
  await page.getByRole("button", { name: "Preview cleaning" }).click();
  await expect(page.getByRole("region", { name: "After cleaning" }).getByText("First 2 of 2 rows", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "Reject changes" }).click();
  await expect(page.getByText("1 exact duplicate rows.")).toBeVisible();
  await page.getByRole("button", { name: "Queue rule", exact: true }).click();
  await page.getByRole("button", { name: "Preview cleaning" }).click();
  await page.getByRole("button", { name: "Approve changes" }).click();
  await page.getByRole("button", { name: "Generate dashboard" }).click();
  await expect(page.getByRole("article", { name: "Generated dashboard" }).getByRole("cell", { name: "North" })).toHaveCount(1);
});
