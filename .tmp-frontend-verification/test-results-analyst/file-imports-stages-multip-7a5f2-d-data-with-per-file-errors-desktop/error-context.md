# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: file-imports.spec.ts >> stages multiple files and previews delimited data with per-file errors
- Location: tests\e2e\file-imports.spec.ts:3:1

# Error details

```
Error: expect(locator).toBeVisible() failed

Locator: getByRole('heading', { name: 'Stock.tsv', exact: true })
Expected: visible
Timeout: 5000ms
Error: element(s) not found

Call log:
  - Expect "toBeVisible" getByRole('heading', { name: 'Stock.tsv', exact: true }) with timeout 5000ms
  - waiting for getByRole('heading', { name: 'Stock.tsv', exact: true })

```

```yaml
- link "Skip to content":
  - /url: "#main-content"
- link "AI Business Analyst workspace":
  - /url: /workspace
  - text: AI Business Analyst
- banner:
  - status "Service unavailable"
  - button "Check service again"
  - text: Language
  - combobox "Language":
    - option "English" [selected]
    - option "हिन्दी"
  - button "Dark mode"
- navigation "Main navigation":
  - link "Workspace":
    - /url: /workspace
  - link "Data upload":
    - /url: /data-upload
  - link "Dashboard library":
    - /url: /dashboard-library
  - link "Reports":
    - /url: /reports
  - link "Analyst tools":
    - /url: /analyst-tools
  - link "Workspaces":
    - /url: /workspaces
  - link "Settings":
    - /url: /settings
- main:
  - heading "Data upload" [level=1]
  - paragraph: Import files, preview their data, and choose a theme for your dashboard.
  - heading "Select files" [level=2]
  - text: Select files
  - button "Select files"
  - paragraph: Drop files here or browse. CSV and TSV up to 1 MiB, Excel and PDF up to 8 MiB each.
  - list "Selected files":
    - listitem:
      - button "Sales.csv"
      - paragraph: 2 rows · 3 columns
      - button "Remove Sales.csv": Remove
    - listitem:
      - button "Stock.tsv" [pressed]
      - paragraph: 1 rows · 2 columns
      - button "Remove Stock.tsv": Remove
    - listitem:
      - button "Wrong.txt"
      - alert: Choose a CSV, TSV, XLS, XLSX, or PDF file.
      - button "Remove Wrong.txt": Remove
  - group: External SQL databases
  - region "Preview":
    - heading "Preview" [level=2]
    - paragraph:
      - strong: Stock.tsv
      - text: · UTF-8 · Tab delimiter
    - region "Dataset preview":
      - table "First 1 of 1 rows · 2 columns":
        - caption: First 1 of 1 rows · 2 columns
        - rowgroup:
          - row "Product Text Stock Number":
            - columnheader "Product Text"
            - columnheader "Stock Number"
        - rowgroup:
          - row "Tape 10":
            - cell "Tape"
            - cell "10"
    - group: Data quality and cleaning
    - link "Sign in to save datasets":
      - /url: /settings
  - heading "Dashboard source" [level=2]
  - status: Stock.tsv · 1 rows
  - button "Generate dashboard"
  - group: Dashboard themes
  - group: Automatic dashboard
  - group: Combine datasets
  - group: Dataset profile
  - group: Compare datasets with the assistant
- alert
```

# Test source

```ts
  1  | import { expect, test } from "@playwright/test";
  2  | 
  3  | test("stages multiple files and previews delimited data with per-file errors", async ({ page }) => {
  4  |   await page.route("**/api/v1/account", (route) => route.fulfill({ json: { account: null } }));
  5  |   await page.goto("/data-upload");
  6  |   await page.getByLabel("Select files").setInputFiles([
  7  |     { name: "Sales.csv", mimeType: "text/csv", buffer: Buffer.from("Name;Amount;Paid\nCafé;23;true\nShop;7;false", "latin1") },
  8  |     { name: "Stock.tsv", mimeType: "text/tab-separated-values", buffer: Buffer.from("Product\tStock\nTape\t10") },
  9  |     { name: "Wrong.txt", mimeType: "text/plain", buffer: Buffer.from("unsupported") },
  10 |   ]);
  11 |   const preview = page.getByRole("region", { name: "Dataset preview" });
  12 |   await expect(preview.getByRole("cell", { name: "Café" })).toBeVisible();
  13 |   await expect(preview.getByRole("columnheader", { name: "Amount Number" })).toBeVisible();
  14 |   await expect(preview.getByRole("columnheader", { name: "Paid Boolean" })).toBeVisible();
  15 |   await expect(page.getByRole("main").getByRole("alert")).toContainText("Choose a CSV, TSV, XLS, XLSX, or PDF file.");
  16 |   await page.getByRole("button", { name: "Stock.tsv", exact: true }).click();
  17 |   await expect(preview.getByRole("cell", { name: "Tape" })).toBeVisible();
  18 |   await page.getByRole("button", { name: "Generate dashboard" }).click();
> 19 |   await expect(page.getByRole("heading", { name: "Stock.tsv", exact: true })).toBeVisible();
     |                                                                               ^ Error: expect(locator).toBeVisible() failed
  20 | });
  21 | 
  22 | test("refreshes the workbook preview when the worksheet changes", async ({ page }) => {
  23 |   await page.route("**/api/v1/account", (route) => route.fulfill({ json: { account: null } }));
  24 |   await page.route("**/api/v1/imports?*", (route) => {
  25 |     const sheet = new URL(route.request().url()).searchParams.get("sheet");
  26 |     return route.fulfill({ json: {
  27 |       sheets: ["First", "Second"],
  28 |       details: "Worksheet imported",
  29 |       dataset: { name: "Book.xlsx", columns: ["Value"], rows: [[sheet === "Second" ? "20" : "10"]] },
  30 |     } });
  31 |   });
  32 |   await page.goto("/data-upload");
  33 |   await page.getByLabel("Select files").setInputFiles({
  34 |     name: "Book.xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buffer: Buffer.from("workbook fixture"),
  35 |   });
  36 |   const preview = page.getByRole("region", { name: "Dataset preview" });
  37 |   await expect(preview.getByRole("cell", { name: "10" })).toBeVisible();
  38 |   await page.getByLabel("Worksheet").selectOption("Second");
  39 |   await expect(preview.getByRole("cell", { name: "20" })).toBeVisible();
  40 | });
  41 | 
```