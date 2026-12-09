# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: business-assistant.spec.ts >> uses evidence across datasets and keeps follow-up context
- Location: tests\e2e\business-assistant.spec.ts:3:1

# Error details

```
Test timeout of 30000ms exceeded.
```

```
Error: locator.check: Test timeout of 30000ms exceeded.
Call log:
  - waiting for getByRole('checkbox', { name: 'Costs.csv' })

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
        - generic [ref=e10]:
          - status "Service unavailable" [ref=e11]
          - button "Check service again" [ref=e13] [cursor=pointer]
        - generic [ref=e17]:
          - generic [ref=e18]: Language
          - combobox "Language" [ref=e19]:
            - option "English" [selected]
            - option "हिन्दी"
        - button "Dark mode" [ref=e21] [cursor=pointer]
    - navigation "Main navigation" [ref=e28]:
      - link "Workspace" [ref=e29] [cursor=pointer]:
        - /url: /workspace
      - link "Data upload" [ref=e35] [cursor=pointer]:
        - /url: /data-upload
      - link "Dashboard library" [ref=e40] [cursor=pointer]:
        - /url: /dashboard-library
      - link "Reports" [ref=e47] [cursor=pointer]:
        - /url: /reports
      - link "Analyst tools" [ref=e52] [cursor=pointer]:
        - /url: /analyst-tools
      - link "Workspaces" [ref=e56] [cursor=pointer]:
        - /url: /workspaces
      - link "Settings" [ref=e62] [cursor=pointer]:
        - /url: /settings
    - main [ref=e67]:
      - generic [ref=e68]:
        - generic [ref=e69]:
          - heading "Data upload" [level=1] [ref=e70]
          - paragraph [ref=e71]: Import files, preview their data, and choose a theme for your dashboard.
        - generic [ref=e72]:
          - generic [ref=e73]:
            - heading "Select files" [level=2] [ref=e74]
            - generic [ref=e79]:
              - generic [ref=e80]: Select files
              - button "Select files" [ref=e81]
            - paragraph [ref=e82]: Drop files here or browse. CSV and TSV up to 1 MiB, Excel and PDF up to 8 MiB each.
            - list "Selected files" [ref=e83]:
              - listitem [ref=e84]:
                - generic [ref=e85]:
                  - button "Sales.csv" [pressed] [ref=e86] [cursor=pointer]
                  - paragraph [ref=e87]: 2 rows · 1 columns
                - button "Remove Sales.csv" [ref=e88] [cursor=pointer]: Remove
              - listitem [ref=e89]:
                - generic [ref=e90]:
                  - button "Costs.csv" [ref=e91] [cursor=pointer]
                  - paragraph [ref=e92]: 2 rows · 1 columns
                - button "Remove Costs.csv" [ref=e93] [cursor=pointer]: Remove
          - group [ref=e95]:
            - generic "External SQL databases" [ref=e96] [cursor=pointer]
          - region "Preview" [ref=e97]:
            - heading "Preview" [level=2] [ref=e98]
            - paragraph [ref=e99]:
              - strong [ref=e100]: Sales.csv
              - text: · UTF-8 · Comma delimiter
            - region "Dataset preview" [ref=e101]:
              - table "First 2 of 2 rows · 1 columns" [ref=e102]:
                - caption [ref=e103]: First 2 of 2 rows · 1 columns
                - rowgroup [ref=e104]:
                  - row [ref=e105]:
                    - columnheader "Amount Number" [ref=e106]:
                      - text: Amount
                      - generic [ref=e107]: Number
                - rowgroup [ref=e108]:
                  - row [ref=e109]:
                    - cell "10" [ref=e110]
                  - row [ref=e111]:
                    - cell "20" [ref=e112]
            - group [ref=e113]:
              - generic "Data quality and cleaning" [ref=e114]
              - option "Trim whitespace" [selected]
              - option "Remove duplicate rows"
              - option "Rename column"
              - option "Replace exact value"
              - option "Fill missing values"
              - option "Normalize dates and times"
              - option "Normalize numbers"
              - option "Remove matching rows"
              - option "Standardize letter case"
              - option "All columns" [selected]
              - option "Amount"
            - link "Sign in to save datasets" [ref=e116] [cursor=pointer]:
              - /url: /settings
          - generic [ref=e117]:
            - generic [ref=e118]:
              - heading "Dashboard source" [level=2] [ref=e119]
              - status [ref=e120]: Sales.csv · 2 rows
            - button "Generate dashboard" [ref=e121] [cursor=pointer]
          - group [ref=e122]:
            - generic "Dashboard themes" [ref=e123] [cursor=pointer]
          - group [ref=e124]:
            - generic "Automatic dashboard" [ref=e125] [cursor=pointer]
          - group [ref=e126]:
            - generic "Combine datasets" [ref=e127]
          - group [ref=e128]:
            - generic "Dataset profile" [ref=e129]
          - group [ref=e130]:
            - generic "Compare datasets with the assistant" [ref=e131] [cursor=pointer]
  - generic [ref=e134]:
    - generic [ref=e135]: Drag to move the badge to another corner. To move it with a keyboard, open Preferences and choose Position.
    - button "Open Next.js Dev Tools" [ref=e138]
  - alert [ref=e142]
```

# Test source

```ts
  1  | import { expect, test } from "@playwright/test";
  2  | 
  3  | test("uses evidence across datasets and keeps follow-up context", async ({ page }) => {
  4  |   await page.route("**/api/v1/account", (route) => route.fulfill({ json: { account: null } }));
  5  |   let calls = 0;
  6  |   await page.route("**/api/v1/business-assistant", async (route) => {
  7  |     const request = route.request().postDataJSON();
  8  |     expect(request.evidence.some(({ id }: { id: string }) => id.startsWith("S2-"))).toBe(true);
  9  |     if (calls++) expect(request.history).toHaveLength(2);
  10 |     await route.fulfill({ json: { answer: "The summaries explain the difference.", evidenceIds: [request.evidence[0].id] } });
  11 |   });
  12 |   await page.goto("/data-upload");
  13 |   await page.getByLabel("Select files").setInputFiles([
  14 |     { name: "Sales.csv", mimeType: "text/csv", buffer: Buffer.from("Amount\n10\n20") },
  15 |     { name: "Costs.csv", mimeType: "text/csv", buffer: Buffer.from("Cost\n5\n8") },
  16 |   ]);
> 17 |   await page.getByRole("checkbox", { name: "Costs.csv" }).check();
     |                                                           ^ Error: locator.check: Test timeout of 30000ms exceeded.
  18 |   await page.getByText("Business analyst assistant", { exact: true }).click();
  19 |   const assistant = page.getByRole("region", { name: "Business analyst assistant" });
  20 |   for (const question of ["Compare the datasets", "How did you calculate that?"]) {
  21 |     await assistant.getByLabel("Business question").fill(question);
  22 |     await assistant.getByRole("button", { name: "Ask business assistant" }).click();
  23 |     await expect(assistant.getByText(question, { exact: false })).toBeVisible();
  24 |   }
  25 |   await expect(assistant.getByText("Evidence (1)", { exact: true })).toHaveCount(2);
  26 | });
  27 | 
```