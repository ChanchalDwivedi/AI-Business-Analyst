import { describe, expect, it } from "vitest";
import { sqlQueryResultSchema } from "./external-sql";

describe("SQL query result contract", () => {
  it("accepts bounded empty and populated results", () => {
    expect(sqlQueryResultSchema.safeParse({ name: "SQL query", columns: ["total"], rows: [] }).success).toBe(true);
    expect(sqlQueryResultSchema.safeParse({ name: "SQL query", columns: ["total"], rows: [["42"]] }).success).toBe(true);
  });

  it("rejects duplicate columns, mismatched rows, and results over the row limit", () => {
    expect(sqlQueryResultSchema.safeParse({ name: "SQL query", columns: ["total", "total"], rows: [["1", "2"]] }).success).toBe(false);
    expect(sqlQueryResultSchema.safeParse({ name: "SQL query", columns: ["total"], rows: [["1", "2"]] }).success).toBe(false);
    expect(sqlQueryResultSchema.safeParse({ name: "SQL query", columns: ["total"], rows: Array.from({ length: 3001 }, () => ["1"]) }).success).toBe(false);
  });
});
