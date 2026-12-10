import { expect, test } from "@playwright/test";

test("shows the dashboard action before upload and recovers from an invalid file", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(Crypto.prototype, "randomUUID", { value: undefined });
  });
  await page.route("**/api/v1/account", (route) => route.fulfill({ json: { account: null } }));
  await page.goto("/data-upload");
  const generate = page.getByRole("button", { name: "Generate dashboard" });
  const filePicker = page.getByLabel("Select files");
  await expect(generate).toBeVisible();
  await expect(generate).toBeDisabled();
  await filePicker.setInputFiles({
    name: "Empty.csv", mimeType: "text/csv", buffer: Buffer.from(""),
  });
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Choose a nonempty file");
  await expect(generate).toBeDisabled();
  await filePicker.setInputFiles({
    name: "Revenue.csv", mimeType: "text/csv", buffer: Buffer.from("Region,Revenue\nEast,10\nWest,20"),
  });
  await expect(generate).toHaveAccessibleDescription("Revenue.csv · 2 rows");
  await expect(generate).toBeInViewport();
  await generate.click();
  await expect(page.getByRole("heading", { name: "Revenue", exact: true })).toBeVisible();
});

test("stages multiple files and previews delimited data with per-file errors", async ({ page }) => {
  await page.route("**/api/v1/account", (route) => route.fulfill({ json: { account: null } }));
  await page.goto("/data-upload");
  await page.getByLabel("Select files").setInputFiles([
    { name: "Sales.csv", mimeType: "text/csv", buffer: Buffer.from("Name;Amount;Paid\nCafé;23;true\nShop;7;false", "latin1") },
    { name: "Stock.tsv", mimeType: "text/tab-separated-values", buffer: Buffer.from("Product\tStock\nTape\t10") },
    { name: "Wrong.txt", mimeType: "text/plain", buffer: Buffer.from("unsupported") },
  ]);
  const preview = page.getByRole("region", { name: "Dataset preview" });
  await expect(preview.getByRole("cell", { name: "Café" })).toBeVisible();
  await expect(preview.getByRole("columnheader", { name: "Amount Number" })).toBeVisible();
  await expect(preview.getByRole("columnheader", { name: "Paid Boolean" })).toBeVisible();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Choose a CSV, TSV, XLS, XLSX, or PDF file.");
  await page.getByRole("button", { name: "Stock.tsv", exact: true }).click();
  await expect(preview.getByRole("cell", { name: "Tape" })).toBeVisible();
  await page.getByRole("button", { name: "Generate dashboard" }).click();
  await expect(page.getByRole("heading", { name: "Stock.tsv", exact: true })).toBeVisible();
});

test("refreshes the workbook preview when the worksheet changes", async ({ page }) => {
  await page.route("**/api/v1/account", (route) => route.fulfill({ json: { account: null } }));
  await page.route("**/api/v1/imports?*", (route) => {
    const sheet = new URL(route.request().url()).searchParams.get("sheet");
    return route.fulfill({ json: {
      sheets: ["First", "Second"],
      details: "Worksheet imported",
      dataset: { name: "Book.xlsx", columns: ["Value"], rows: [[sheet === "Second" ? "20" : "10"]] },
    } });
  });
  await page.goto("/data-upload");
  await page.getByLabel("Select files").setInputFiles({
    name: "Book.xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buffer: Buffer.from("workbook fixture"),
  });
  const preview = page.getByRole("region", { name: "Dataset preview" });
  await expect(preview.getByRole("cell", { name: "10" })).toBeVisible();
  await page.getByLabel("Worksheet").selectOption("Second");
  await expect(preview.getByRole("cell", { name: "20" })).toBeVisible();
});
