import { expect, test } from "@playwright/test";

test("edits and reorders charts while retaining a dashboard filter", async ({ page, isMobile }) => {
  await page.route("**/api/v1/account", (route) => route.fulfill({ json: { account: null } }));
  await page.goto("/data-upload");
  await page.getByLabel("Select files").setInputFiles({
    name: "Editor.csv", mimeType: "text/csv", buffer: Buffer.from("Region,Amount\nNorth,10\nSouth,20"),
  });
  await page.getByRole("button", { name: "Generate dashboard" }).click();
  await page.getByRole("searchbox", { name: "Filter records" }).fill("North");
  await page.getByRole("button", { name: "Dashboard layout editor", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Dashboard layout editor" })).toBeVisible();
  const charts = page.getByRole("region", { name: "Edit charts" });
  const first = charts.getByRole("listitem").first();
  await first.locator("summary").click();
  const title = first.getByLabel("Chart title");
  await title.fill("Regional performance");
  await title.press("Enter");
  await first.getByLabel("Chart width").selectOption("2");
  if (isMobile) {
    await first.getByRole("button", { name: "Move chart 1 down" }).click();
  } else {
    await first.locator("summary").click();
    await first.getByText("Drag chart 1", { exact: true }).hover();
    await page.mouse.down();
    const target = charts.getByRole("listitem").nth(1).locator("summary");
    await target.hover();
    await target.hover();
    await page.mouse.up();
  }
  await expect(charts.getByRole("listitem").nth(1)).toContainText("Regional performance");
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(first).toContainText("Regional performance");
  await page.getByRole("button", { name: "Redo", exact: true }).click();
  await page.reload();
  await expect(page.getByRole("searchbox", { name: "Filter records" })).toHaveValue("North");
  await expect(page.locator('[data-chart-width="2"]').getByRole("heading", { name: "Regional performance" })).toBeVisible();
});
