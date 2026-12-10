import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

test("syncs a website preference and a dashboard theme across independent sign-ins", async ({ page, browser }, testInfo) => {
  test.setTimeout(60_000);
  const baseURL = testInfo.project.use.baseURL;
  test.skip(!process.env.PLAYWRIGHT_BASE_URL || !baseURL, "Requires the full application and PostgreSQL.");
  const email = `analyst-${randomUUID()}@example.test`;
  const password = "fixture-password-for-tests";
  const second = await browser.newContext({ baseURL, colorScheme: "light" });
  try {
    await page.goto("/settings");
    await page.getByRole("button", { name: "Create an account" }).click();
    await page.getByLabel("Email", { exact: true }).fill(email);
    await page.getByLabel("Password", { exact: true }).fill(password);
    await page.getByRole("button", { name: "Create account", exact: true }).click();
    await expect(page.getByText(`Signed in as ${email}`)).toBeVisible();
    await page.getByRole("button", { name: "Dark mode", exact: true }).click();
    await expect(page.locator("html")).toHaveAttribute("data-appearance", "dark");

    await page.goto("/data-upload");
    await page.locator("summary").filter({ hasText: "Dashboard themes" }).click();
    await page.getByText("Pastel", { exact: true }).click();
    await page.getByLabel("Select files").setInputFiles({
      name: "Orders.csv", mimeType: "text/csv", buffer: Buffer.from("Quarter,Total\nQ1,27\nQ2,40"),
    });
    await page.getByRole("button", { name: "Generate dashboard" }).click();
    await page.getByRole("button", { name: "Save to account" }).click();
    await expect(page.getByText("Dashboard saved to your account.")).toBeVisible();

    const reopened = await second.newPage();
    await reopened.goto("/settings");
    await reopened.getByLabel("Email", { exact: true }).fill(email);
    await reopened.getByLabel("Password", { exact: true }).fill(password);
    await reopened.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(reopened.locator("html")).toHaveAttribute("data-appearance", "dark");
    const menu = reopened.getByRole("button", { name: "Menu", exact: true });
    if (await menu.isVisible()) await menu.click();
    await reopened.getByRole("link", { name: "Dashboard library" }).click();
    await reopened.getByRole("button", { name: "Open saved dashboard" }).click();
    await expect(reopened.locator(".live-dashboard")).toHaveAttribute("data-dashboard-theme", "pastel");
    await expect(reopened.locator(".dashboard-chart canvas")).toHaveCount(2);
    await reopened.locator('summary[aria-label="Export dashboard"]').click();
    for (const [format, label, signature] of [["pdf", "PDF", "%PDF-"], ["html", "HTML", "<!doctype html>"]]) {
      const pending = reopened.waitForEvent("download");
      await reopened.getByRole("button", { name: `Download ${label}` }).click();
      const file = await pending;
      expect(file.suggestedFilename()).toBe(`Orders-pastel.${format}`);
      const filePath = await file.path();
      expect(filePath).toBeTruthy();
      expect((await readFile(filePath!)).subarray(0, signature.length).toString()).toBe(signature);
    }
    await reopened.goto("/settings");
    await reopened.getByRole("button", { name: "Sign out", exact: true }).click();
    await reopened.goto("/workspace");
    await expect(reopened.getByRole("heading", { name: "Start with a dataset" })).toBeVisible();
  } finally {
    await second.close();
  }
});
