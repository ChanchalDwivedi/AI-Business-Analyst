import { describe, expect, it } from "vitest";
import { dashboardDraftSchema, type Dataset } from "@ai-business-analyst/shared";
import { buildDashboardPlan, chartData } from "./dashboard-generation";

describe("dashboard generation", () => {
  const dataset: Dataset = { name: "Sales", columns: ["Date", "Region", "Revenue", "Cost", "latitude", "longitude"], rows: [
    ["2026-02-01", "North", "30", "13", "11", "24"],
    ["2026-01-01", "South", "10", "5", "22", "34"],
    ["2026-01-01", "North", "20", "7", "91", "99"],
  ] };

  it("groups real measures, dates, categories and coordinates", () => {
    const plan = buildDashboardPlan(dataset, "minimal");
    expect(plan.theme).toBe("minimal");
    expect(plan.charts.map(({ kind }) => kind)).toEqual(expect.arrayContaining(["line", "area", "bar", "pie", "histogram", "scatter", "map"]));
    expect(new Set(plan.charts.map(({ page }) => page)).size).toBe(4);
    expect(chartData(plan.charts.find(({ kind }) => kind === "line")!, dataset, dataset.rows)).toEqual({
      labels: ["2026-01-01", "2026-02-01"], values: [15, 30], pointRows: [[1, 2], [0]],
    });
    expect(chartData(plan.charts.find(({ kind }) => kind === "map")!, dataset, dataset.rows)).toEqual({
      labels: ["24", "34"], values: [11, 22], xValues: [24, 34], pointRows: [[0], [1]],
    });
    expect(dashboardDraftSchema.safeParse({
      version: 1, id: "f1f3734e-3ccf-45cb-97ec-e3f329c3721c", dataset, theme: plan.theme, measure: 2,
      view: { filter: "", sort: "source", sortColumn: 0, layout: "grid", charts: plan.charts },
      metrics: { columns: [], kpis: plan.kpis },
    }).success).toBe(true);
  });

  it("preserves the selected dashboard theme regardless of the inferred data domain", () => {
    const healthDataset = { ...dataset, name: "Patient Outcomes", columns: ["Patient", "Diagnosis", "Cost"], rows: [
      ["1", "Cardiac", "30"], ["2", "Cardiac", "45"], ["3", "Oncology", "60"],
    ] };
    expect(buildDashboardPlan(healthDataset, "glass").theme).toBe("glass");
  });

  it("retains legacy line behavior and rejects invalid proportions", () => {
    expect(chartData({ kind: "line", measure: 2 }, dataset, dataset.rows)).toEqual({
      labels: ["1", "2", "3"], values: [30, 10, 20], pointRows: [[0], [1], [2]],
    });
    expect(chartData({ kind: "pie", measure: 2, x: 1 }, dataset, [["2026-01-01", "East", "-10"]]).values).toEqual([]);
  });

  it("aggregates a selected grouping, preserving row membership for exploration", () => {
    expect(chartData({ kind: "bar", measure: 2, x: 1, aggregation: "avg" }, dataset, dataset.rows)).toEqual({
      labels: ["North", "South"], values: [25, 10], pointRows: [[0, 2], [1]],
    });
    expect(chartData({ kind: "bar", measure: 1, aggregation: "distinct" }, dataset, dataset.rows)).toEqual({
      labels: ["All records"], values: [2], pointRows: [[0, 1, 2]],
    });
  });
});
