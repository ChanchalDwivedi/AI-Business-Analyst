import { describe, expect, it } from "vitest";
import { analysisRunSchema, type Dataset } from "@ai-business-analyst/shared";
import { analyzeDataset } from "./advanced-analytics";

describe("advanced analytics", () => {
  const dataset: Dataset = { name: "Sales", columns: ["Month", "Sales", "Orders", "Region"], rows: Array.from({ length: 24 }, (_, index) =>
    [`${2024 + Math.floor(index / 12)}-${String(index % 12 + 1).padStart(2, "0")}-01`, String(index + 10), String(index * 2), index % 2 ? "East" : "West"]) };

  it("computes evidence and keeps a 12-month forecast within the saved format", () => {
    const settings = { measure: 1, date: 0, compare: 2, group: 3, horizon: 12 };
    const report = analyzeDataset(dataset, dataset.rows, settings);
    expect(report.evidence.find(({ id }) => id === "correlation")?.detail).toContain("Pearson r = 1");
    expect(report.evidence.find(({ id }) => id === "trend")?.detail).toContain("slope = 1");
    expect(report.evidence.map(({ id }) => id)).toEqual(expect.arrayContaining(["period", "drivers", "outliers", "anomalies", "forecast-4"]));
    expect(analysisRunSchema.safeParse({
      ...report, id: "b442ce05-3139-413f-9d55-546d0b2efea4", createdAt: "2026-01-01T00:00:00Z", measure: "Sales", filter: "", settings,
    }).success).toBe(true);
  });

  it("reports insufficient observations and gaps rather than forecasting", () => {
    const report = analyzeDataset(dataset, [dataset.rows[0], dataset.rows[2]], { measure: 1, date: 0, horizon: 3 });
    expect(report.evidence.some(({ id }) => id === "forecast" || id === "period")).toBe(false);
    expect(report.limitations.join(" ")).toContain("preceding calendar month is missing");
    expect(analyzeDataset(dataset, [], { measure: 1, horizon: 3 }).evidence).toEqual([]);
  });
});
