import { describe, expect, it } from "vitest";
import { buildBusinessEvidence } from "./business-evidence";

describe("business evidence", () => {
  it("uses filtered aggregates and keeps separately identified sources", () => {
    const dataset = { name: "Sales", columns: ["Revenue", "Customer"], rows: [["10", "Sensitive customer"], ["90", "Another customer"]] };
    const evidence = buildBusinessEvidence([
      { dataset, rows: dataset.rows.slice(0, 1) },
      { dataset: { ...dataset, name: "Budget" } },
    ], "Compare revenue");
    expect(evidence.find(({ id }) => id === "S1-measure-0")?.detail).toContain("Sum: 10");
    expect(evidence.find(({ id }) => id === "S2-measure-0")?.detail).toContain("Sum: 100");
    expect(JSON.stringify(evidence)).not.toContain("Sensitive customer");
    expect(new Set(evidence.map(({ id }) => id)).size).toBe(evidence.length);
  });
});
