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
      - button "Menu" [ref=e28] [cursor=pointer]
    - main [ref=e31]:
      - generic [ref=e32]:
        - generic [ref=e33]:
          - heading "Data upload" [level=1] [ref=e34]
          - paragraph [ref=e35]: Import files, preview their data, and choose a theme for your dashboard.
        - generic [ref=e36]:
          - generic [ref=e37]:
            - heading "Select files" [level=2] [ref=e38]
            - generic [ref=e43]:
              - generic [ref=e44]: Select files
              - button "Select files" [ref=e45]
            - paragraph [ref=e46]: Drop files here or browse. CSV and TSV up to 1 MiB, Excel and PDF up to 8 MiB each.
            - list "Selected files" [ref=e47]:
              - listitem [ref=e48]:
                - generic [ref=e49]:
                  - button "Sales.csv" [pressed] [ref=e50] [cursor=pointer]
                  - paragraph [ref=e51]: 2 rows · 1 columns
                - button "Remove Sales.csv" [ref=e52] [cursor=pointer]: Remove
              - listitem [ref=e53]:
                - generic [ref=e54]:
                  - button "Costs.csv" [ref=e55] [cursor=pointer]
                  - paragraph [ref=e56]: 2 rows · 1 columns
                - button "Remove Costs.csv" [ref=e57] [cursor=pointer]: Remove
          - group [ref=e59]:
            - generic "External SQL databases" [ref=e60] [cursor=pointer]
          - region "Preview" [ref=e61]:
            - heading "Preview" [level=2] [ref=e62]
            - paragraph [ref=e63]:
              - strong [ref=e64]: Sales.csv
              - text: · UTF-8 · Comma delimiter
            - region "Dataset preview" [ref=e65]:
              - table "First 2 of 2 rows · 1 columns" [ref=e66]:
                - caption [ref=e67]: First 2 of 2 rows · 1 columns
                - rowgroup [ref=e68]:
                  - row [ref=e69]:
                    - columnheader "Amount Number" [ref=e70]:
                      - text: Amount
                      - generic [ref=e71]: Number
                - rowgroup [ref=e72]:
                  - row [ref=e73]:
                    - cell "10" [ref=e74]
                  - row [ref=e75]:
                    - cell "20" [ref=e76]
            - group [ref=e77]:
              - generic "Data quality and cleaning" [ref=e78]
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
            - link "Sign in to save datasets" [ref=e80] [cursor=pointer]:
              - /url: /settings
          - generic [ref=e81]:
            - generic [ref=e82]:
              - heading "Dashboard source" [level=2] [ref=e83]
              - status [ref=e84]: Sales.csv · 2 rows
            - button "Generate dashboard" [ref=e85] [cursor=pointer]
          - group [ref=e86]:
            - generic "Dashboard themes" [ref=e87] [cursor=pointer]
          - group [ref=e88]:
            - generic "Automatic dashboard" [ref=e89] [cursor=pointer]
          - group [ref=e90]:
            - generic "Combine datasets" [ref=e91]
          - group [ref=e92]:
            - generic "Dataset profile" [ref=e93]
          - group [ref=e94]:
            - generic "Compare datasets with the assistant" [ref=e95] [cursor=pointer]
  - generic [ref=e98]:
    - generic [ref=e99]: Drag to move the badge to another corner. To move it with a keyboard, open Preferences and choose Position.
    - button "Open Next.js Dev Tools" [ref=e102]
  - alert [ref=e106]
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