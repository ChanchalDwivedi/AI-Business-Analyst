const assert = require("node:assert/strict");
const { mkdirSync } = require("node:fs");
const { chromium } = require("playwright");

const baseURL = "http://127.0.0.1:3302";
const widths = [320, 375, 390, 430, 768, 820, 1024, 1280, 1440, 1920];
const dashboardId = "dc605b60-757c-4567-81ee-fd1132c1531d";
const datasetId = "3abe2270-db3a-4ae6-8c28-4efcdeabfe2e";
const filename = `${"Quarterly-performance-".repeat(5)}.csv`;
const columns = ["Region", ...Array.from({ length: 11 }, (_, index) => `Measure number ${index + 1}`)];
const rows = [["North", ...Array(11).fill("800")], ["South", ...Array(11).fill("300")]];
const dataset = { name: filename, columns, rows };
const priorSql = "SELECT * FROM dataset LIMIT 10";
const account = { email: "owner@example.test", appearance: null, display_name: null };
const folder = "test-results-analyst/layout";

async function check(page, width, view) {
  const measurement = await page.evaluate(() => {
    const overflow = document.documentElement.scrollWidth - window.innerWidth;
    const pierced = [...document.querySelectorAll("main button, main summary, main input, main select")].filter((element) => {
      const box = element.getBoundingClientRect();
      return box.width > 2 && box.height > 2 && !element.closest("[hidden], details:not([open]) > :not(summary)")
        && (box.left < -1 || box.right > window.innerWidth + 1);
    }).map((element) => element.textContent.trim().slice(0, 70));
    return { overflow, pierced };
  });
  assert(measurement.overflow <= 1 && measurement.pierced.length === 0, `${view} at ${width}: ${JSON.stringify(measurement)}`);
  if ([320, 820, 1440].includes(width)) {
    const target = view === "alert-form" ? "#kpi-alert" : view === "query-results" ? "#analyst-results-heading" : "";
    if (target) await page.locator(target).scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${folder}/${view}-${width}.png`, animations: "disabled" });
  }
}

(async () => {
  mkdirSync(folder, { recursive: true });
  const browser = await chromium.launch({ channel: "msedge" });
  try {
    const context = await browser.newContext();
    await context.route("**/api/v1/**", (route) => {
      const path = new URL(route.request().url()).pathname.replace("/api/v1", "");
      const fixtures = {
        "/account": { account },
        "/datasets": [{ id: datasetId, name: filename, row_count: 2 }],
        "/external-connections": [],
        "/external-connections/imports": [],
        "/dashboards": [{ id: dashboardId, name: "Quarterly performance", theme: "minimal", row_count: 2 }],
        [`/dashboards/${dashboardId}`]: {
          id: dashboardId, version: 1, measure: 1, theme: "minimal", dataset,
          metrics: { columns: [], kpis: [{ name: "Revenue", formula: "SUM([Measure number 1])", description: "" }] },
        },
        "/analyst/catalog": [{ id: datasetId, name: filename, columns }],
        "/analyst/history": [{
          id: "prior", datasetId, datasetName: filename, sql: priorSql, status: "success",
          rowCount: 2, durationMs: 2, errorMessage: null, createdAt: "2026-12-01T00:00:00Z",
        }],
        "/analyst/query": {
          columns,
          rows: [["North", ...Array(11).fill(800)], ["South", ...Array(11).fill(300)]],
          rowCount: 2, durationMs: 2,
        },
        "/analyst/alerts": [],
      };
      return route.fulfill({ json: fixtures[path] ?? [] });
    });
    const upload = await context.newPage();
    const analyst = await context.newPage();
    await Promise.all([
      upload.goto(`${baseURL}/data-upload`, { timeout: 90_000 }),
      analyst.goto(`${baseURL}/analyst-tools`, { timeout: 90_000 }),
    ]);
    await upload.getByLabel("Select files").setInputFiles({
      name: filename, mimeType: "text/csv",
      buffer: Buffer.from([columns, ...rows].map((row) => row.join(",")).join("\n")),
    });
    await upload.getByRole("region", { name: "Dataset preview" }).waitFor();
    await upload.getByText("Dashboard themes", { exact: true }).first().click();
    await upload.getByText("Automatic dashboard", { exact: true }).click();
    await upload.getByRole("button", { name: "Preview automatic dashboard" }).click();
    await upload.getByRole("region", { name: "Dashboard generation preview" }).waitFor();
    await analyst.getByRole("button", { name: "Query history" }).click();
    await analyst.getByRole("button", { name: "Load query" }).click();
    await analyst.getByRole("button", { name: "Run query" }).click();
    await analyst.getByRole("region", { name: "Query results" }).waitFor();
    for (const width of widths) {
      await Promise.all([upload.setViewportSize({ width, height: 950 }), analyst.setViewportSize({ width, height: 950 })]);
      await check(upload, width, "upload");
      await analyst.getByRole("button", { name: "SQL query editor" }).click();
      await check(analyst, width, "query-results");
      await analyst.getByRole("button", { name: "Query history" }).click();
      await check(analyst, width, "query-history");
      await analyst.getByRole("button", { name: "KPI targets and alerts" }).click();
      await check(analyst, width, "alert-form");
      process.stdout.write(`${width}px: upload, SQL results, history, and alert form fit\n`);
    }
  } finally {
    await browser.close();
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });
