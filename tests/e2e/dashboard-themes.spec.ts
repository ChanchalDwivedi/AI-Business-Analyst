import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

test("selects a preview, generates from CSV, resumes the guest theme, then exports a PNG", async ({ page }) => {
  await page.route("**/api/v1/health/ready", (route) => route.fulfill({ json: { status: "ok" } }));
  await page.route("**/api/v1/account", (route) => route.fulfill({ json: { account: null } }));
  await page.goto("/data-upload");
  await page.locator("summary").filter({ hasText: /^Dashboard themes$/ }).click();
  const themes = page.getByRole("group", { name: "Dashboard themes" });
  await expect(themes.getByRole("radio")).toHaveCount(8);
  await themes.getByText("Glassmorphism", { exact: true }).click();
  await page.getByLabel("Select files").setInputFiles({
    name: "Sales.csv", mimeType: "text/csv",
    buffer: Buffer.from("Month,Amount\nJanuary,12\nFebruary,28\nMarch,35"),
  });
  await page.getByRole("button", { name: "Generate dashboard" }).click();
  await expect(page).toHaveURL(/\/workspace$/);
  const panel = page.getByRole("article", { name: "Generated dashboard" });
  await expect(panel.getByRole("heading", { name: "Sales" })).toBeVisible();
  await expect(panel.getByText("75", { exact: true })).toBeVisible();
  await expect(page.locator(".live-dashboard")).toHaveAttribute("data-dashboard-theme", "glass");
  await page.getByRole("searchbox", { name: "Filter records" }).fill("February");
  await expect(panel.getByRole("cell", { name: "February" })).toBeVisible();
  await expect(panel.getByRole("cell", { name: "January" })).toHaveCount(0);
  await page.getByRole("searchbox", { name: "Filter records" }).clear();
  await page.getByLabel("Dashboard theme", { exact: true }).selectOption("brutalist");
  await page.getByRole("button", { name: "Dark mode", exact: true }).click();
  await expect(page.locator(".live-dashboard")).toHaveAttribute("data-dashboard-theme", "brutalist");
  const menu = page.getByRole("button", { name: "Menu", exact: true });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Dashboard library" }).click();
  await expect(page).toHaveURL(/\/dashboard-library$/);
  await page.reload();
  await page.getByRole("link", { name: "Resume guest dashboard" }).click();
  await expect(page.locator(".live-dashboard")).toHaveAttribute("data-dashboard-theme", "brutalist");
  await expect(page.locator(".dashboard-chart canvas")).toHaveCount(2);
  await page.locator('summary[aria-label="Export dashboard"]').click();
  const pendingDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download PNG" }).click();
  const download = await pendingDownload;
  expect(download.suggestedFilename()).toBe("Sales-brutalist.png");
  const path = await download.path();
  expect(path).toBeTruthy();
  const bytes = await readFile(path!);
  expect(bytes.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
});
