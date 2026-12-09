import { describe, expect, it } from "vitest";
import { profileDataset } from "./dataset-profile";

describe("dataset profile", () => {
  it("uses observed values and names to infer types, units, keys and domain", () => {
    const result = profileDataset({
      name: "Sales.csv",
      columns: ["OrderID", "OrderDate", "Revenue USD", "Region"],
      rows: [["001", "2024-01-01", "12", "North"], ["002", "2024-01-02", "19", ""]],
    });
    expect(result.domain).toBe("sales");
    expect(result.classification).toBe("time-based measures");
    expect(result.fields).toMatchObject([
      { role: "identifier", distinct: 2 },
      { kind: "date", role: "time" },
      { kind: "number", role: "measure", unit: "USD" },
      { role: "dimension", missing: 1 },
    ]);
    expect(result.relationships[0]).toContain("candidate primary key");
  });

  it("leaves ambiguous domains unknown and labels repeated IDs as candidates", () => {
    const result = profileDataset({
      name: "Dataset", columns: ["Patient ID", "Employee ID"],
      rows: [["P1", "E1"], ["P1", "E2"]],
    });
    expect(result.domain).toBe("unknown");
    expect(result.relationships[0]).toContain("may reference");
  });
});
