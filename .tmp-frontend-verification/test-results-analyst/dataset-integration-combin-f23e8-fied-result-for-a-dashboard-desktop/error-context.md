# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: dataset-integration.spec.ts >> combines staged files and uses the unified result for a dashboard
- Location: tests\e2e\dataset-integration.spec.ts:3:1

# Error details

```
Error: expect(locator).toBeVisible() failed

Locator: getByRole('article', { name: 'Generated dashboard' }).getByRole('cell', { name: 'North', exact: true })
Expected: visible
Timeout: 5000ms
Error: element(s) not found

Call log:
  - Expect "toBeVisible" getByRole('article', { name: 'Generated dashboard' }).getByRole('cell', { name: 'North', exact: true }) with timeout 5000ms
  - waiting for getByRole('article', { name: 'Generated dashboard' }).getByRole('cell', { name: 'North', exact: true })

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
      - button "Orders.csv" [pressed]
      - paragraph: 2 rows · 2 columns
      - button "Remove Orders.csv": Remove
    - listitem:
      - button "Regions.csv"
      - paragraph: 2 rows · 2 columns
      - button "Remove Regions.csv": Remove
  - group: External SQL databases
  - region "Preview":
    - heading "Preview" [level=2]
    - paragraph:
      - strong: Orders.csv
      - text: · UTF-8 · Comma delimiter
    - region "Dataset preview":
      - table "First 2 of 2 rows · 2 columns":
        - caption: First 2 of 2 rows · 2 columns
        - rowgroup:
          - row "ID Number Amount Number":
            - columnheader "ID Number"
            - columnheader "Amount Number"
        - rowgroup:
          - row "1 10":
            - cell "1"
            - cell "10"
          - row "2 20":
            - cell "2"
            - cell "20"
    - group: Data quality and cleaning
    - link "Sign in to save datasets":
      - /url: /settings
  - heading "Dashboard source" [level=2]
  - status: Unified dataset · 3 rows
  - button "Use selected file instead"
  - button "Generate dashboard"
  - group: Dashboard themes
  - group: Automatic dashboard
  - group:
    - text: Combine datasets
    - paragraph: Choose 2–5 sources in the order you want to combine them. Save each uploaded source first to retain lineage and refresh later.
    - group "Integration sources":
      - text: Integration sources
      - checkbox "Orders.csv (1)" [checked]
      - text: Orders.csv (1)
      - checkbox "Regions.csv (2)" [checked]
      - text: Regions.csv (2)
    - button "Load integration sources"
    - group "Step 1 · Regions.csv":
      - text: Step 1 · Regions.csv Operation
      - combobox "Operation 1":
        - option "inner join"
        - option "left join"
        - option "right join"
        - option "full join" [selected]
        - option "Union"
      - text: Left key
      - combobox "Left key 1":
        - option "Choose a column"
        - option "ID" [selected]
        - option "Amount"
      - text: Right key
      - combobox "Right key 1":
        - option "Choose a column"
        - option "ID" [selected]
        - option "Region"
      - button "ID ↔ ID · 1 shared keys · both unique"
      - button "Ask local AI"
    - text: Unified dataset name
    - textbox "Unified dataset name": Unified dataset
    - button "Preview relationship"
    - button "Reload sources and preview"
    - region "Dataset preview":
      - table "First 3 of 3 rows · 3 columns":
        - caption: First 3 of 3 rows · 3 columns
        - rowgroup:
          - row "ID Number Amount Number Region Text":
            - columnheader "ID Number"
            - columnheader "Amount Number"
            - columnheader "Region Text"
        - rowgroup:
          - row "1 10 North":
            - cell "1"
            - cell "10"
            - cell "North"
          - row "2 20 —":
            - cell "2"
            - cell "20"
            - cell "—"
          - row "3 — West":
            - cell "3"
            - cell "—"
            - cell "West"
    - list:
      - listitem: Orders.csv
      - listitem: Regions.csv · full
    - button "Use unified dataset"
  - group: Dataset profile
  - group: Compare datasets with the assistant
- alert
```

# Test source

```ts
  1  | import { expect, test } from "@playwright/test";
  2  | 
  3  | test("combines staged files and uses the unified result for a dashboard", async ({ page }) => {
  4  |   await page.route("**/api/v1/account", (route) => route.fulfill({ json: { account: null } }));
  5  |   await page.goto("/data-upload");
  6  |   await page.getByLabel("Select files").setInputFiles([
  7  |     { name: "Orders.csv", mimeType: "text/csv", buffer: Buffer.from("ID,Amount\n1,10\n2,20") },
  8  |     { name: "Regions.csv", mimeType: "text/csv", buffer: Buffer.from("ID,Region\n1,North\n3,West") },
  9  |   ]);
  10 |   await page.getByText("Combine datasets", { exact: true }).click();
  11 |   await page.getByRole("checkbox", { name: "Orders.csv" }).check();
  12 |   await page.getByRole("checkbox", { name: "Regions.csv" }).check();
  13 |   await page.getByRole("button", { name: "Load integration sources" }).click();
  14 |   await page.getByLabel("Operation 1", { exact: true }).selectOption("full");
  15 |   await page.getByLabel("Left key 1", { exact: true }).selectOption("ID");
  16 |   await page.getByLabel("Right key 1", { exact: true }).selectOption("ID");
  17 |   await page.getByRole("button", { name: "Preview relationship" }).click();
  18 |   await page.getByRole("button", { name: "Use unified dataset" }).click();
  19 |   await page.getByRole("button", { name: "Generate dashboard" }).click();
  20 |   const dashboard = page.getByRole("article", { name: "Generated dashboard" });
> 21 |   await expect(dashboard.getByRole("cell", { name: "North", exact: true })).toBeVisible();
     |                                                                             ^ Error: expect(locator).toBeVisible() failed
  22 |   await expect(dashboard.getByRole("cell", { name: "West", exact: true })).toBeVisible();
  23 | });
  24 | 
```