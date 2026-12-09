import { z } from "zod";

export const dashboardThemeSchema = z.enum([
  "minimal", "dark", "glass", "neumorphic", "corporate", "gradient", "pastel", "brutalist",
]);

export const semanticSchema = z.strictObject({
  domain: z.string().min(1).max(120),
  classification: z.string().min(1).max(120),
  fields: z.array(z.strictObject({
    name: z.string().min(1).max(120),
    kind: z.string().min(1).max(120),
    role: z.string().min(1).max(120),
    semantic: z.string().max(120),
    unit: z.string().max(120),
  })).min(1).max(30),
});
export type DatasetSemantic = z.infer<typeof semanticSchema>;

export const datasetSchema = z.strictObject({
  name: z.string().min(1).max(255),
  columns: z.array(z.string().min(1).max(120)).min(1).max(30),
  rows: z.array(z.array(z.string().max(2000)).max(30)).min(1).max(3000),
  semantic: semanticSchema.nullable().optional(),
}).refine(({ columns, rows }) => new Set(columns).size === columns.length
  && rows.every((row) => row.length === columns.length), "CSV rows must match unique headers.")
  .refine(({ columns, semantic }) => !semantic || (semantic.fields.length === columns.length
    && semantic.fields.every((field, index) => field.name === columns[index])), "Semantic fields must match dataset columns.");

const columnIndex = z.number().int().min(0).max(29);
const dashboardChartSchema = z.strictObject({
  kind: z.enum(["line", "bar"]),
  measure: columnIndex,
});

export const dashboardChartListSchema = z.array(dashboardChartSchema).max(6);
export const dashboardAiProposalSchema = z.strictObject({
  charts: dashboardChartListSchema,
  message: z.string().min(1).max(600),
});

const dashboardViewSchema = z.strictObject({
  filter: z.string().max(200),
  sort: z.enum(["source", "ascending", "descending"]),
  sortColumn: columnIndex,
  layout: z.enum(["grid", "stack"]),
  charts: dashboardChartListSchema.nullable().optional(),
});

export const dashboardDraftSchema = z.strictObject({
  version: z.literal(1),
  id: z.uuid(),
  dataset: datasetSchema,
  theme: dashboardThemeSchema,
  measure: z.number().int().nonnegative(),
  view: dashboardViewSchema.nullable().optional(),
}).refine(({ measure, dataset, view }) => {
  const count = dataset.columns.length;
  return measure < count && (!view || (view.sortColumn < count &&
    (view.charts?.every((chart) => chart.measure < count) ?? true)));
});

export type DashboardTheme = z.infer<typeof dashboardThemeSchema>;
export type Dataset = z.infer<typeof datasetSchema>;
export type DashboardDraft = z.infer<typeof dashboardDraftSchema>;
export type DashboardView = z.infer<typeof dashboardViewSchema>;
export type DashboardChartSpec = z.infer<typeof dashboardChartSchema>;
export type DashboardAiProposal = z.infer<typeof dashboardAiProposalSchema>;

export const savedDashboardSchema = z.strictObject({
  id: z.uuid(),
  name: z.string(),
  theme: dashboardThemeSchema,
  row_count: z.number().int().positive(),
});
