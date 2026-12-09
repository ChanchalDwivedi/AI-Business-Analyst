import { expect, test } from "vitest";
import { dashboardDraftSchema } from "./dashboard";

const draft = {
  id: "dc605b60-757c-4567-81ee-fd1132c1531d",
  version: 1,
  theme: "minimal",
  measure: 0,
  dataset: { name: "Orders", columns: ["Total"], rows: [["12"]] },
};

test("legacy drafts and calculated-column chart references remain valid", () => {
  expect(dashboardDraftSchema.safeParse(draft).success).toBe(true);
  expect(dashboardDraftSchema.safeParse({
    ...draft, measure: 1,
    view: { filter: "", sort: "source", sortColumn: 1, layout: "grid", charts: [{ kind: "bar", measure: 1 }] },
    metrics: { columns: [{ name: "Double", formula: "[Total] * 2" }], kpis: [] },
  }).success).toBe(true);
});

test("rejects invalid date comparisons and duplicate calculated columns", () => {
  expect(dashboardDraftSchema.safeParse({
    ...draft, metrics: { columns: [{ name: "Total", formula: "1" }], kpis: [] },
  }).success).toBe(false);
  expect(dashboardDraftSchema.safeParse({
    ...draft, metrics: { columns: [], kpis: [{
      name: "Growth", formula: "SUM([Total])", description: "", dateColumn: 0,
    }] },
  }).success).toBe(false);
});
