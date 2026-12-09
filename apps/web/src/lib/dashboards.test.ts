import { dashboardDraftSchema, dashboardThemeSchema } from "@ai-business-analyst/shared";
import { describe, expect, it } from "vitest";
import { dashboardThemes, numericColumns, parseDataset } from "./dashboards";

describe("dashboard drafts", () => {
  it("provides a different palette for every supported theme", () => {
    expect(Object.keys(dashboardThemes)).toEqual(dashboardThemeSchema.options);
    expect(new Set(Object.values(dashboardThemes).map(({ colors }) => colors[0])).size).toBe(8);
  });

  it("parses quoted fields and identifies numeric columns without treating empty cells as zero", () => {
    const dataset = parseDataset("sales.csv", 'Month,Amount\n"Jan, FY25",10\nFeb,\nMar,-3');
    expect(dataset.rows).toEqual([["Jan, FY25", "10"], ["Feb", ""], ["Mar", "-3"]]);
    expect(numericColumns(dataset)).toEqual([1]);
  });

  it("rejects malformed tables and invalid saved themes", () => {
    expect(() => parseDataset("sales.csv", "Month,Month\nJan,Feb")).toThrow();
    expect(() => parseDataset("sales.csv", "Month,Amount\nJan,10,extra")).toThrow();
    const draft = {
      version: 1, id: "b443619f-1f5d-41aa-bcc9-618318cde10b",
      dataset: parseDataset("sales.csv", "Amount\n10"), measure: 0,
    };
    expect(dashboardDraftSchema.safeParse({ ...draft, theme: "brutalist" }).success).toBe(true);
    expect(dashboardDraftSchema.safeParse({ ...draft, theme: "<script>" }).success).toBe(false);
  });
});
