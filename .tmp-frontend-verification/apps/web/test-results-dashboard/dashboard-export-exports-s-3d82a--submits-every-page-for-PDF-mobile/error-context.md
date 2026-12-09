# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: dashboard-export.spec.ts >> exports selected pages as an image and submits every page for PDF
- Location: ..\..\tests\e2e\dashboard-export.spec.ts:3:1

# Error details

```
Test timeout of 30000ms exceeded.
```

```
Error: page.waitForEvent: Test timeout of 30000ms exceeded.
=========================== logs ===========================
waiting for event "download"
============================================================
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
          - heading "Dashboard workspace" [level=1] [ref=e34]
          - paragraph [ref=e35]: Build a dashboard around your data.
        - generic [ref=e36]:
          - generic [ref=e37]:
            - generic [ref=e38]:
              - link "New dataset" [ref=e39] [cursor=pointer]:
                - /url: /data-upload
              - link "Dashboard tools" [ref=e40] [cursor=pointer]:
                - /url: "#_r_2_-Tools"
            - generic [ref=e41]:
              - button "Save to account" [ref=e42] [cursor=pointer]
              - group [ref=e47]:
                - generic "Export dashboard" [ref=e48] [cursor=pointer]
                - generic [ref=e54]:
                  - group "Export pages" [ref=e55]:
                    - generic [ref=e57]:
                      - text: Page scope
                      - combobox "Export page scope" [disabled] [ref=e58]:
                        - option "Current page" [disabled]
                        - option "Selected pages" [disabled]
                        - option "All pages" [disabled] [selected]
                  - generic [ref=e59]:
                    - button "Download PDF" [disabled] [ref=e60]
                    - button "Download HTML" [disabled] [ref=e61]
                    - button "Download PNG" [disabled] [ref=e62]
          - status [ref=e63]: Creating PDF download…
          - generic [ref=e64]:
            - complementary [ref=e65]:
              - button "Sections" [expanded] [ref=e66] [cursor=pointer]
              - navigation "Dashboard sections" [ref=e71]:
                - link "Overview" [ref=e72] [cursor=pointer]:
                  - /url: "#_r_2_-Overview"
                - link "Charts" [ref=e73] [cursor=pointer]:
                  - /url: "#_r_2_-Charts"
            - article "Generated dashboard" [ref=e74]:
              - generic [ref=e76]:
                - paragraph [ref=e77]: Minimal Light
                - heading "Sales" [level=2] [ref=e78]
              - navigation "Dashboard pages" [ref=e79]:
                - button "Overview" [ref=e80] [cursor=pointer]
                - button "Trends" [ref=e81] [cursor=pointer]
                - button "Breakdowns" [ref=e82] [cursor=pointer]
                - button "Distribution" [pressed] [ref=e83] [cursor=pointer]
              - heading "Distribution" [level=3] [ref=e84]
              - generic [ref=e85]:
                - generic [ref=e86]:
                  - text: Filter records
                  - searchbox "Filter records" [ref=e87]
                - group [ref=e88]:
                  - generic "Dashboard filters" [ref=e89] [cursor=pointer]
              - generic [ref=e90]:
                - generic [ref=e91]:
                  - term [ref=e92]: Rows
                  - definition [ref=e93]: "2"
                - generic [ref=e94]:
                  - term [ref=e95]: Columns
                  - definition [ref=e96]: "3"
                - generic [ref=e97]:
                  - term [ref=e98]: Total · Revenue
                  - definition [ref=e99]: "30"
                - generic [ref=e100]:
                  - term [ref=e101]: Average · Revenue
                  - definition [ref=e102]: "15"
              - generic "Custom KPIs" [ref=e103]:
                - generic [ref=e104]:
                  - term [ref=e105]: Record count
                  - definition [ref=e106]: "2"
                  - definition [ref=e107]:
                    - group [ref=e108]:
                      - generic "Metric details" [ref=e109] [cursor=pointer]
                      - paragraph [ref=e110]: Counts every row in the filtered result.
                      - paragraph [ref=e111]:
                        - code [ref=e112]: COUNT()
                - generic [ref=e113]:
                  - term [ref=e114]: Average · Revenue
                  - definition [ref=e115]: "15"
                  - definition [ref=e116]:
                    - group [ref=e117]:
                      - generic "Metric details" [ref=e118] [cursor=pointer]
                      - paragraph [ref=e119]: Arithmetic mean of numeric values in Revenue.
                      - paragraph [ref=e120]:
                        - code [ref=e121]: AVG([Revenue])
                - generic [ref=e122]:
                  - term [ref=e123]: Total · Revenue
                  - definition [ref=e124]: "30"
                  - definition [ref=e125]:
                    - group [ref=e126]:
                      - generic "Metric details" [ref=e127] [cursor=pointer]
                      - paragraph [ref=e128]: Adds the numeric values in Revenue.
                      - paragraph [ref=e129]:
                        - code [ref=e130]: SUM([Revenue])
                - generic [ref=e131]:
                  - term [ref=e132]: Monthly growth · Revenue
                  - definition [ref=e133]: 100%
                  - definition [ref=e134]:
                    - group [ref=e135]:
                      - generic "Metric details" [ref=e136] [cursor=pointer]
                      - paragraph [ref=e137]: Percentage change in average Revenue from the immediately preceding calendar month.
                      - paragraph [ref=e138]:
                        - code [ref=e139]: AVG([Revenue])
                      - paragraph [ref=e140]: Latest month versus the previous month · growth
              - generic [ref=e141]:
                - generic [ref=e142]:
                  - heading "Charts" [level=3] [ref=e143]
                  - generic [ref=e145]:
                    - text: Chart layout
                    - combobox "Chart layout" [ref=e146]:
                      - option "Two columns" [selected]
                      - option "Stacked"
                - paragraph [ref=e147]: Distribution · Calculated from the filtered records
                - generic [ref=e149]:
                  - heading "Distribution of Revenue" [level=4] [ref=e150]
                  - paragraph [ref=e151]: Counts observations in six equal-width bins.
                  - group [ref=e152]:
                    - generic "Distribution of Revenue filters" [ref=e153] [cursor=pointer]
                  - generic "Distribution of Revenue chart" [ref=e154]:
                    - img "histogram chart" [ref=e155]
                  - generic [ref=e158]:
                    - generic [ref=e159]:
                      - text: Explore data point
                      - combobox "Explore data point for Distribution of Revenue" [ref=e160]:
                        - option "Choose a point" [selected]
                        - option "10.000 – 11.667"
                        - option "11.667 – 13.333" [disabled]
                        - option "13.333 – 15.000" [disabled]
                        - option "15.000 – 16.667" [disabled]
                        - option "16.667 – 18.333" [disabled]
                        - option "18.333 – 20.000"
                    - button "Download Distribution of Revenue as PNG" [disabled] [ref=e161]: Download chart PNG
          - region "Dashboard tools" [ref=e162]:
            - generic [ref=e163]:
              - heading "Dashboard tools" [level=2] [ref=e164]
              - link "Back to dashboard" [ref=e165] [cursor=pointer]:
                - /url: "#_r_2_-Overview"
            - generic [ref=e166]:
              - generic [ref=e167]: Dashboard theme
              - combobox "Dashboard theme" [ref=e168]:
                - option "Minimal Light" [selected]
                - option "Dark Mode"
                - option "Glassmorphism"
                - option "Neumorphism"
                - option "Corporate Professional"
                - option "Gradient Modern"
                - option "Pastel"
                - option "Brutalist"
            - group [ref=e169]:
              - generic "Dashboard layout editor" [ref=e170] [cursor=pointer]
              - option "bar"
              - option "line" [selected]
              - option "area"
              - option "pie"
              - option "donut"
              - option "scatter"
              - option "funnel"
              - option "waterfall"
              - option "map"
              - option "histogram"
              - option "Date"
              - option "Revenue" [selected]
              - option "Region"
              - option "None"
              - option "Date" [selected]
              - option "Revenue"
              - option "Region"
              - option "Default" [selected]
              - option "sum"
              - option "avg"
              - option "count"
              - option "distinct"
              - option "min"
              - option "max"
              - option "Overview"
              - option "Trends" [selected]
              - option "Breakdowns"
              - option "Distribution"
              - option "One column" [selected]
              - option "Full width"
              - option "bar"
              - option "line"
              - option "area" [selected]
              - option "pie"
              - option "donut"
              - option "scatter"
              - option "funnel"
              - option "waterfall"
              - option "map"
              - option "histogram"
              - option "Date"
              - option "Revenue" [selected]
              - option "Region"
              - option "None"
              - option "Date" [selected]
              - option "Revenue"
              - option "Region"
              - option "Default" [selected]
              - option "sum"
              - option "avg"
              - option "count"
              - option "distinct"
              - option "min"
              - option "max"
              - option "Overview"
              - option "Trends" [selected]
              - option "Breakdowns"
              - option "Distribution"
              - option "One column" [selected]
              - option "Full width"
              - option "bar" [selected]
              - option "line"
              - option "area"
              - option "pie"
              - option "donut"
              - option "scatter"
              - option "funnel"
              - option "waterfall"
              - option "map"
              - option "histogram"
              - option "Date"
              - option "Revenue" [selected]
              - option "Region"
              - option "None"
              - option "Date"
              - option "Revenue"
              - option "Region" [selected]
              - option "Default" [selected]
              - option "sum"
              - option "avg"
              - option "count"
              - option "distinct"
              - option "min"
              - option "max"
              - option "Overview"
              - option "Trends"
              - option "Breakdowns" [selected]
              - option "Distribution"
              - option "One column" [selected]
              - option "Full width"
              - option "bar"
              - option "line"
              - option "area"
              - option "pie" [selected]
              - option "donut"
              - option "scatter"
              - option "funnel"
              - option "waterfall"
              - option "map"
              - option "histogram"
              - option "Date"
              - option "Revenue" [selected]
              - option "Region"
              - option "None"
              - option "Date"
              - option "Revenue"
              - option "Region" [selected]
              - option "Default" [selected]
              - option "sum"
              - option "avg"
              - option "count"
              - option "distinct"
              - option "min"
              - option "max"
              - option "Overview"
              - option "Trends"
              - option "Breakdowns" [selected]
              - option "Distribution"
              - option "One column" [selected]
              - option "Full width"
              - option "bar"
              - option "line"
              - option "area"
              - option "pie"
              - option "donut"
              - option "scatter"
              - option "funnel"
              - option "waterfall"
              - option "map"
              - option "histogram" [selected]
              - option "Date"
              - option "Revenue" [selected]
              - option "Region"
              - option "None" [selected]
              - option "Date"
              - option "Revenue"
              - option "Region"
              - option "Default" [selected]
              - option "sum"
              - option "avg"
              - option "count"
              - option "distinct"
              - option "min"
              - option "max"
              - option "Overview"
              - option "Trends"
              - option "Breakdowns"
              - option "Distribution" [selected]
              - option "One column" [selected]
              - option "Full width"
            - region "AI chart assistant" [ref=e171]:
              - group [ref=e172]:
                - generic "AI chart assistant" [ref=e173] [cursor=pointer]
            - group [ref=e174]:
              - generic "KPIs and calculations" [ref=e175]
              - option "KPI or measure" [selected]
              - option "Calculated column"
              - option "No comparison" [selected]
              - option "Date"
              - option "Revenue"
              - option "Region"
            - region "Dashboard chatbot" [ref=e176]:
              - group [ref=e177]:
                - generic "Dashboard chatbot" [ref=e178] [cursor=pointer]
            - group [ref=e179]:
              - generic "Business analyst assistant" [ref=e180] [cursor=pointer]
            - group [ref=e181]:
              - generic "Advanced analytics" [ref=e182]
              - option "Revenue" [selected]
              - option "None" [selected]
              - option "Date"
              - option "Revenue"
              - option "Region"
              - option "None" [selected]
              - option "Revenue"
              - option "None" [selected]
              - option "Date"
              - option "Revenue"
              - option "Region"
              - option "1"
              - option "3" [selected]
              - option "6"
              - option "12"
  - generic [ref=e185]:
    - generic [ref=e186]: Drag to move the badge to another corner. To move it with a keyboard, open Preferences and choose Position.
    - button "Open Next.js Dev Tools" [ref=e189]
  - alert [ref=e193]: Dashboard workspace
```

# Test source

```ts
  1  | import { expect, test } from "@playwright/test";
  2  | 
  3  | test("exports selected pages as an image and submits every page for PDF", async ({ page }) => {
  4  |   await page.route("**/api/v1/account", (route) => route.fulfill({ json: { account: {
  5  |     email: "export@example.test", appearance: null, display_name: null,
  6  |   } } }));
  7  |   await page.route("**/api/v1/dashboards/export/pdf", async (route) => {
  8  |     const body = route.request().postDataBuffer();
  9  |     expect(route.request().headers()["content-type"]).toContain("multipart/form-data");
  10 |     expect(body?.toString("latin1").match(/name="pages"/g)).toHaveLength(4);
  11 |     await route.fulfill({ contentType: "application/pdf", body: "%PDF-1.4" });
  12 |   });
  13 |   await page.goto("/data-upload");
  14 |   await page.getByLabel("Select files").setInputFiles({
  15 |     name: "Sales.csv", mimeType: "text/csv",
  16 |     buffer: Buffer.from("Date,Revenue,Region\n2026-01-01,10,West\n2026-02-01,20,East"),
  17 |   });
  18 |   await page.getByText("Automatic dashboard", { exact: true }).click();
  19 |   await page.getByRole("button", { name: "Preview automatic dashboard" }).click();
  20 |   await page.getByRole("button", { name: "Generate from preview" }).click();
  21 |   const pages = page.getByRole("navigation", { name: "Dashboard pages" });
  22 |   await pages.getByRole("button", { name: "Trends" }).click();
  23 |   await page.getByText("Export dashboard", { exact: true }).click();
  24 |   await page.getByLabel("Export page scope").selectOption("selected");
  25 |   const scope = page.getByRole("group", { name: "Export pages" });
  26 |   await scope.getByRole("checkbox", { name: "Overview" }).check();
  27 |   await scope.getByRole("checkbox", { name: "Trends" }).check();
  28 |   const png = page.waitForEvent("download");
  29 |   await page.getByRole("button", { name: "Download PNG" }).click();
  30 |   expect((await png).suggestedFilename()).toMatch(/-pages\.png$/);
  31 |   await expect(pages.getByRole("button", { name: "Trends" })).toHaveAttribute("aria-pressed", "true");
  32 |   await page.getByLabel("Export page scope").selectOption("all");
> 33 |   const pdf = page.waitForEvent("download");
     |                    ^ Error: page.waitForEvent: Test timeout of 30000ms exceeded.
  34 |   await page.getByRole("button", { name: "Download PDF" }).click();
  35 |   expect((await pdf).suggestedFilename()).toMatch(/-pages\.pdf$/);
  36 | });
  37 | 
```