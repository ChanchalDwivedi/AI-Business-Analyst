import { describe, expect, it } from "vitest";
import { calculateMetric, materializeColumns, recommendMetrics } from "./metrics";

const data = {
  name: "sales",
  columns: ["Order Date", "Revenue]", "Number of items", "Category"],
  rows: [
    ["2025-01-01", "12", "2", " A"],
    ["2025-01-02", "8", "4", "A"],
    ["2025-02-02", "50", "0", "N/A"],
    ["2025-02-02", "", "1", "B"],
  ],
};
const metric = (formula: string) => ({ name: "Metric", description: "", formula });

describe("dashboard metrics", () => {
  it("supports aggregation, escaping, precedence, percentages, null and zero", () => {
    const run = (formula: string) => calculateMetric(data, data.rows, metric(formula));
    expect(run("SUM([Revenue]]]) * 50% + AVG([Revenue]]])")).toBeCloseTo(35 + 70 / 3);
    expect(run("COUNT() + COUNT([Category]) + DISTINCT([Category])")).toBe(10);
    expect(run("MIN([Revenue]]])")).toBe(8);
    expect(run("MAX([Revenue]]])")).toBe(50);
    expect(run("MIN([Category])")).toBeNull();
    expect(run("AVG([Category])")).toBeNull();
    expect(run("SUM([Revenue]]]) / 0")).toBeNull();
    expect(() => run("SUM([Missing])")).toThrow("Unknown column");
    expect(() => run("COUNT();Window()")).toThrow();
  });

  it("uses adjacent calendar periods and skips missing comparison periods", () => {
    const definition = { ...metric("SUM([Revenue]]])"), dateColumn: 0, period: "month", comparison: "growth" } as const;
    expect(calculateMetric(data, data.rows, definition)).toBe(150);
    expect(calculateMetric(data, data.rows, { ...definition, comparison: "change" })).toBe(30);
    expect(calculateMetric(data, [...data.rows, ["2025-04-01", "20", "0", "B"]], definition)).toBeNull();
  });

  it("materializes ordered row calculations without mutating original data", () => {
    const changed = materializeColumns(data, [
      { name: "Per item", formula: "[Revenue]]] / [Number of items]" },
      { name: "Double", formula: "[Per item] * 2" },
    ]);
    expect(changed.rows.map((row) => row.slice(4))).toEqual([["6", "12"], ["2", "4"], ["", ""], ["", ""]]);
    expect(data.columns).toHaveLength(4);
    expect(recommendMetrics(data).some(({ name }) => name === "Total · Revenue]")).toBe(true);
  });
});
