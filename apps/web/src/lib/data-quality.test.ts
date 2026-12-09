import { describe, expect, it } from "vitest";
import { cleanDataset, inspectQuality } from "./data-quality";

const dataset = {
  name: "Bank",
  columns: ["Category", "category", "Amount", "Date"],
  rows: [
    ["US", "US", "1,234", "2024/1/02 1:30"],
    ["US", "US", "1,234", "2024/1/02 1:30"],
    [" us ", "US", "bad", "2024/2/30"],
    ["N/A", "US", "3", "2024/2/29"],
  ],
};

describe("data quality", () => {
  it("detects duplicate rows, equivalent headers, missing values, mixed types and invalid dates", () => {
    const report = inspectQuality(dataset);
    expect(report.score).toBeLessThan(100);
    expect(report.findings.join(" ")).toMatch(/exact duplicate rows.*missing values.*differ only.*equivalent name.*majority type.*invalid calendar/);
  });

  it("applies selected rules without changing the source or guessing ambiguous dates", () => {
    const result = cleanDataset(dataset, [
      { kind: "dedupe" }, { kind: "trim", column: 0 }, { kind: "fill", column: 0, replacement: "Unknown" },
      { kind: "number", column: 2 }, { kind: "date", column: 3 },
    ]);
    expect(result.rows).toEqual([
      ["US", "US", "1234", "2024-01-02T01:30:00"],
      ["us", "US", "bad", "2024/2/30"],
      ["Unknown", "US", "3", "2024-02-29"],
    ]);
    expect(dataset.rows).toHaveLength(4);
    const date = { name: "Date", columns: ["Date"], rows: [["01/02/2024"]] };
    expect(cleanDataset(date, [{ kind: "date", column: 0 }]).rows).toEqual(date.rows);
    expect(cleanDataset(date, [{ kind: "date", column: 0, value: "dmy" }]).rows).toEqual([["2024-02-01"]]);
  });

  it("flags outliers without recommending deletion", () => {
    const report = inspectQuality({ name: "Values", columns: ["Number"], rows: [["1"], ["2"], ["3"], ["4"], ["1000"]] });
    expect(report.findings.join(" ")).toMatch(/outliers.*rows 5/);
    expect(report.recommendations).toEqual([]);
  });
});
