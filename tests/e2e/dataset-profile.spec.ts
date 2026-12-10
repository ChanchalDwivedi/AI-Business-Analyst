import { expect, test } from "@playwright/test";

test("profiles uploaded data and applies a corrected measure to a dashboard", async ({ page }) => {
  await page.route("**/api/v1/account", (route) => route.fulfill({ json: { account: null } }));
  await page.goto("/data-upload");
  await page.getByLabel("Select files").setInputFiles({
    name: "Orders.csv", mimeType: "text/csv",
    buffer: Buffer.from("Order ID,Order Date,Revenue USD\n1,2026-01-01,42\n2,2026-01-02,50"),
  });
  await page.getByText("Dataset profile", { exact: true }).click();
  if (test.info().project.name === "mobile") {
    expect(await page.locator("html").evaluate((html) => html.scrollWidth)).toBe(await page.locator("html").evaluate((html) => html.clientWidth));
  }
  await expect(page.getByLabel("Domain")).toHaveValue("sales");
  await expect(page.getByRole("region", { name: "Field profile" }).getByRole("cell", { name: "USD", exact: true })).toBeVisible();
  await expect(page.getByText(/candidate primary key/)).toBeVisible();
  await page.getByLabel("Profile field").selectOption({ label: "Order ID" });
  await page.getByLabel("Analytical role").selectOption("measure");
  await page.getByRole("button", { name: "Apply dataset profile" }).click();
  await page.getByText("Dataset profile", { exact: true }).click();
  await page.getByRole("button", { name: "Generate dashboard" }).click();
  await expect(page.getByRole("article", { name: "Generated dashboard" }).getByRole("combobox", { name: "Measure", exact: true })).toHaveValue("0");
});
