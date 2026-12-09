# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: dashboard-themes.spec.ts >> selects a preview, generates from CSV, resumes the guest theme, then exports a PNG
- Location: ..\..\tests\e2e\dashboard-themes.spec.ts:4:1

# Error details

```
Error: locator.click: Error: strict mode violation: getByText('Dashboard themes', { exact: true }) resolved to 2 elements:
    1) <summary>Dashboard themes</summary> aka locator('summary').filter({ hasText: 'Dashboard themes' })
    2) <legend class="sr-only">Dashboard themes</legend> aka locator('legend').filter({ hasText: 'Dashboard themes' })

Call log:
  - waiting for getByText('Dashboard themes', { exact: true })

```

# Page snapshot

```yaml
- generic [active] [ref=e1]:
  - generic [ref=e2]:
    - link "Skip to content" [ref=e3] [cursor=pointer]:
      - /url: "#main-content"
    - link "AI Business Analyst workspace" [ref=e4] [cursor=pointer]:
      - /url: /workspace
      - generic [ref=e7]: AI Business Analyst
    - banner [ref=e8]:
      - generic [ref=e9]:
        - status "Checking service" [ref=e11]
        - generic [ref=e13]:
          - generic [ref=e14]: Language
          - combobox "Language" [ref=e15]:
            - option "English" [selected]
            - option "हिन्दी"
        - button "Dark mode" [ref=e17] [cursor=pointer]
      - button "Menu" [ref=e24] [cursor=pointer]
    - main [ref=e27]:
      - generic [ref=e28]:
        - generic [ref=e29]:
          - heading "Data upload" [level=1] [ref=e30]
          - paragraph [ref=e31]: Import files, preview their data, and choose a theme for your dashboard.
        - generic [ref=e32]:
          - generic [ref=e33]:
            - heading "Select files" [level=2] [ref=e34]
            - generic [ref=e39]:
              - generic [ref=e40]: Select files
              - button "Select files" [ref=e41]
            - paragraph [ref=e42]: Drop files here or browse. CSV and TSV up to 1 MiB, Excel and PDF up to 8 MiB each.
          - group [ref=e44]:
            - generic "External SQL databases" [ref=e45] [cursor=pointer]
          - group [ref=e46]:
            - generic "Dashboard themes" [ref=e47] [cursor=pointer]
          - group [ref=e48]:
            - generic "Combine datasets" [ref=e49]
  - generic [ref=e52]:
    - generic [ref=e53]: Drag to move the badge to another corner. To move it with a keyboard, open Preferences and choose Position.
    - button "Open Next.js Dev Tools" [ref=e56]
  - alert [ref=e60]
```

# Test source

```ts
  1  | import { readFile } from "node:fs/promises";
  2  | import { expect, test } from "@playwright/test";
  3  | 
  4  | test("selects a preview, generates from CSV, resumes the guest theme, then exports a PNG", async ({ page }) => {
  5  |   await page.route("**/api/v1/health/ready", (route) => route.fulfill({ json: { status: "ok" } }));
  6  |   await page.route("**/api/v1/account", (route) => route.fulfill({ json: { account: null } }));
  7  |   await page.goto("/data-upload");
> 8  |   await page.getByText("Dashboard themes", { exact: true }).click();
     |                                                             ^ Error: locator.click: Error: strict mode violation: getByText('Dashboard themes', { exact: true }) resolved to 2 elements:
  9  |   const themes = page.getByRole("group", { name: "Dashboard themes" });
  10 |   await expect(themes.getByRole("radio")).toHaveCount(8);
  11 |   await themes.getByText("Glassmorphism", { exact: true }).click();
  12 |   await page.getByLabel("Select files").setInputFiles({
  13 |     name: "Sales.csv", mimeType: "text/csv",
  14 |     buffer: Buffer.from("Month,Amount\nJanuary,12\nFebruary,28\nMarch,35"),
  15 |   });
  16 |   await page.getByRole("button", { name: "Generate dashboard" }).click();
  17 |   await expect(page).toHaveURL(/\/workspace$/);
  18 |   const panel = page.getByRole("article", { name: "Generated dashboard" });
  19 |   await expect(panel.getByRole("heading", { name: "Sales" })).toBeVisible();
  20 |   await expect(panel.getByText("75", { exact: true })).toBeVisible();
  21 |   await expect(page.locator(".live-dashboard")).toHaveAttribute("data-dashboard-theme", "glass");
  22 |   await page.getByRole("searchbox", { name: "Filter records" }).fill("February");
  23 |   await expect(panel.getByRole("cell", { name: "February" })).toBeVisible();
  24 |   await expect(panel.getByRole("cell", { name: "January" })).toHaveCount(0);
  25 |   await page.getByRole("searchbox", { name: "Filter records" }).clear();
  26 |   await page.getByLabel("Dashboard theme", { exact: true }).selectOption("brutalist");
  27 |   await page.getByRole("button", { name: "Dark mode", exact: true }).click();
  28 |   await expect(page.locator(".live-dashboard")).toHaveAttribute("data-dashboard-theme", "brutalist");
  29 |   const menu = page.getByRole("button", { name: "Menu", exact: true });
  30 |   if (await menu.isVisible()) await menu.click();
  31 |   await page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Dashboard library" }).click();
  32 |   await expect(page).toHaveURL(/\/dashboard-library$/);
  33 |   await page.reload();
  34 |   await page.getByRole("link", { name: "Resume guest dashboard" }).click();
  35 |   await expect(page.locator(".live-dashboard")).toHaveAttribute("data-dashboard-theme", "brutalist");
  36 |   await expect(page.locator(".dashboard-chart canvas")).toHaveCount(2);
  37 |   await page.getByText("Export dashboard", { exact: true }).click();
  38 |   const pendingDownload = page.waitForEvent("download");
  39 |   await page.getByRole("button", { name: "Download PNG" }).click();
  40 |   const download = await pendingDownload;
  41 |   expect(download.suggestedFilename()).toBe("Sales-brutalist.png");
  42 |   const path = await download.path();
  43 |   expect(path).toBeTruthy();
  44 |   const bytes = await readFile(path!);
  45 |   expect(bytes.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  46 | });
  47 | 
```