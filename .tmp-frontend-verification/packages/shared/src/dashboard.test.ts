import { expect, test } from "vitest";
import { dashboardAiProposalSchema, dashboardDraftSchema } from "./dashboard";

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

test("saved charts support generated pages while assistant proposals retain the legacy chart vocabulary", () => {
  const chart = { kind: "scatter", measure: 0, x: 0, title: "Total", description: "Paired totals", page: "Details" };
  const view = { filter: "", sort: "source", sortColumn: 0, layout: "grid" };
  expect(dashboardDraftSchema.safeParse({ ...draft, view: { ...view, charts: [chart] } }).success).toBe(true);
  expect(dashboardDraftSchema.safeParse({ ...draft, view: { ...view, charts: [{ ...chart, x: 1 }] } }).success).toBe(false);
  expect(dashboardAiProposalSchema.safeParse({ charts: [{ kind: "scatter", measure: 0 }], message: "Proposal" }).success).toBe(false);
});

test("editor layout round-trips filters and rejects invalid pages and sizes", () => {
  const chart = { kind: "bar", measure: 0, width: 2, height: 400, aggregation: "sum", xLabel: null, yLabel: "Total", legend: true };
  const view = { filter: "12", sort: "source", sortColumn: 0, layout: "grid",
    charts: [chart], pages: ["Details"], kpiCards: [{ name: "Rows", label: "Orders", hidden: false }],
    filters: { global: [{ column: 0, values: ["12"] }], charts: {} },
  };
  expect(dashboardDraftSchema.parse({ ...draft, view }).view).toEqual(view);
  expect(dashboardDraftSchema.safeParse({ ...draft, view: { ...view, pages: ["Details", "details"] } }).success).toBe(false);
  expect(dashboardDraftSchema.safeParse({ ...draft, view: { ...view, charts: [{ ...chart, height: 601 }] } }).success).toBe(false);
});
