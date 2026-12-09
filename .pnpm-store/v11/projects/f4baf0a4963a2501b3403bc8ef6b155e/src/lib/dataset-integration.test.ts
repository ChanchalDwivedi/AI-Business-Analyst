import { describe, expect, it } from "vitest";
import { integrateDatasets, recommendKeys } from "./dataset-integration";

const left = { name: "Orders", columns: ["Order ID", "Note"], rows: [["1", "left"], ["2", "unmatched"], ["", "empty"]] };
const right = { name: "Details", columns: ["order_id", "Note"], rows: [["1", "right"], ["3", "unmatched"], ["", "empty"]] };
const keys = { leftKey: "Order ID", rightKey: "order_id" };

describe("dataset integration", () => {
  it("detects normalized common column names and calculates outer joins with SQL-style missing keys", () => {
    expect(recommendKeys(left, right)[0]).toMatchObject(keys);
    const preview = integrateDatasets(left, right, { ...keys, kind: "full" });
    expect(preview.dataset.columns).toEqual(["Order ID", "Note", "Note (2)"]);
    expect(preview.dataset.rows).toEqual([["1", "left", "right"], ["2", "unmatched", ""],
      ["", "empty", ""], ["3", "", "unmatched"], ["", "", "empty"]]);
    expect(integrateDatasets(left, right, { ...keys, kind: "inner" }).dataset.rows).toHaveLength(1);
    expect(integrateDatasets(left, right, { ...keys, kind: "left" }).dataset.rows).toHaveLength(3);
    expect(integrateDatasets(left, right, { ...keys, kind: "right" }).dataset.rows).toHaveLength(3);
  });

  it("warns about duplicate and many-to-many keys and limits join expansion", () => {
    const table = { name: "Duplicate", columns: ["ID"], rows: [["1"], ["1"]] };
    const joined = integrateDatasets(table, table, { kind: "inner", leftKey: "ID", rightKey: "ID" });
    expect(joined.warnings.join(" ")).toContain("Many-to-many");
    expect(joined.dataset.rows).toHaveLength(4);
    const large = { ...table, rows: Array.from({ length: 55 }, () => ["1"]) };
    expect(() => integrateDatasets(large, large, { kind: "inner", leftKey: "ID", rightKey: "ID" })).toThrow("3,000 rows");
  });

  it("unions rows by matching header names and preserves repeated rows", () => {
    const table = { name: "Input", columns: ["B", "A"], rows: [["left", "1"], ["left", "1"]] };
    const joined = integrateDatasets(table, { name: "Input 2", columns: ["A", "C"], rows: [["2", "right"]] },
      { kind: "union", leftKey: "", rightKey: "" });
    expect(joined.dataset.columns).toEqual(["B", "A", "C"]);
    expect(joined.dataset.rows).toEqual([["left", "1", ""], ["left", "1", ""], ["", "2", "right"]]);
  });
});
