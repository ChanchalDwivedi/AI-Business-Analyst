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
export const analysisRunSchema = z.strictObject({
  id: z.uuid(),
  createdAt: z.iso.datetime(),
  measure: z.string().min(1).max(120),
  filter: z.string().max(200),
  settings: z.strictObject({
    measure: columnIndex,
    date: columnIndex.nullish(),
    compare: columnIndex.nullish(),
    group: columnIndex.nullish(),
    horizon: z.number().int().min(1).max(12),
  }),
  evidence: z.array(z.strictObject({
    id: z.string().min(1).max(80),
    label: z.string().min(1).max(160),
    detail: z.string().min(1).max(600),
  })).max(24),
  limitations: z.array(z.string().min(1).max(500)).max(12),
});
export type AnalysisRun = z.infer<typeof analysisRunSchema>;

const metricName = z.string().trim().min(1).max(80).regex(/^[^\p{Cc}]+$/u);
const formula = z.string().trim().min(1).max(300).regex(/^[^\p{Cc}]+$/u);
export const calculatedColumnSchema = z.strictObject({ name: metricName, formula });
export const metricDefinitionSchema = z.strictObject({
  name: metricName,
  description: z.string().max(240).regex(/^[^\p{Cc}]*$/u),
  formula,
  dateColumn: columnIndex.nullish(),
  period: z.enum(["month", "quarter", "year"]).nullish(),
  comparison: z.enum(["change", "growth"]).nullish(),
}).refine(({ dateColumn, period, comparison }) =>
  dateColumn == null ? period == null && comparison == null : period != null && comparison != null,
  "A period comparison requires a date column, period, and comparison type.");

export const dashboardMetricsSchema = z.strictObject({
  columns: z.array(calculatedColumnSchema).max(8),
  kpis: z.array(metricDefinitionSchema).max(8),
}).refine(({ columns, kpis }) =>
  new Set(columns.map(({ name }) => name)).size === columns.length
  && new Set(kpis.map(({ name }) => name)).size === kpis.length,
  "Calculated columns and KPIs each require unique names.");

export type MetricDefinition = z.infer<typeof metricDefinitionSchema>;
export type CalculatedColumn = z.infer<typeof calculatedColumnSchema>;
export type DashboardMetrics = z.infer<typeof dashboardMetricsSchema>;

const dashboardChartSchema = z.strictObject({
  kind: z.enum(["line", "bar"]),
  measure: columnIndex,
});
const generatedChartSchema = dashboardChartSchema.extend({
  kind: z.enum(["line", "bar", "pie", "donut", "area", "scatter", "funnel", "waterfall", "map", "histogram"]),
  x: columnIndex.nullish(),
  title: z.string().max(160).nullish(),
  description: z.string().max(400).nullish(),
  page: z.string().min(1).max(80).nullish(),
  width: z.union([z.literal(1), z.literal(2)]).nullish(),
  height: z.number().int().min(180).max(600).nullish(),
  aggregation: z.enum(["sum", "avg", "count", "distinct", "min", "max"]).nullish(),
  xLabel: z.string().max(80).nullish(),
  yLabel: z.string().max(80).nullish(),
  legend: z.boolean().nullish(),
});

export const dashboardChartListSchema = z.array(dashboardChartSchema).max(6);
export const dashboardAiProposalSchema = z.strictObject({
  charts: dashboardChartListSchema,
  message: z.string().min(1).max(600),
});

export const filterRuleSchema = z.strictObject({
  column: columnIndex,
  values: z.array(z.string().max(2000)).min(1).max(30).optional(),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
}).refine(({ values, from, to }) => values
  ? from === undefined && to === undefined
  : Boolean(from || to) && (!from || !to || from <= to), "Choose one filter type and valid bounds.");

const filterRules = z.array(filterRuleSchema).max(10);
export const dashboardFiltersSchema = z.strictObject({
  global: filterRules,
  charts: z.record(z.string().regex(/^(?:[0-9]|1[01])$/), filterRules),
  cross: filterRuleSchema.nullish(),
});
export type FilterRule = z.infer<typeof filterRuleSchema>;
export type DashboardFilters = z.infer<typeof dashboardFiltersSchema>;

const dashboardViewSchema = z.strictObject({
  filter: z.string().max(200),
  sort: z.enum(["source", "ascending", "descending"]),
  sortColumn: columnIndex,
  layout: z.enum(["grid", "stack"]),
  charts: z.array(generatedChartSchema).max(12).nullish(),
  filters: dashboardFiltersSchema.nullish(),
  pages: z.array(z.string().min(1).max(80)).max(12).refine((pages) => {
    const names = pages.map((name) => name.trim().toLowerCase());
    return names.every((name) => name && name !== "overview") && new Set(names).size === names.length;
  }).nullish(),
  kpiCards: z.array(z.strictObject({
    name: z.string().min(1).max(160),
    label: z.string().min(1).max(80).nullish(),
    hidden: z.boolean().nullish(),
  })).max(20).refine((cards) => new Set(cards.map(({ name }) => name)).size === cards.length).nullish(),
});

const chatMessageSchema = z.strictObject({ role: z.enum(["user", "assistant"]), text: z.string().min(1).max(1000) });
export type ChatMessage = z.infer<typeof chatMessageSchema>;
const chatChart = generatedChartSchema.pick({ kind: true, measure: true, x: true, title: true, page: true });
export const dashboardChatProposalSchema = z.strictObject({
  message: z.string().min(1).max(1000),
  operations: z.array(z.discriminatedUnion("kind", [
    z.strictObject({ kind: z.literal("add"), chart: chatChart }),
    z.strictObject({ kind: z.literal("edit"), index: z.number().int().min(0).max(11), chart: chatChart }),
    z.strictObject({ kind: z.literal("remove"), index: z.number().int().min(0).max(11) }),
    z.strictObject({ kind: z.literal("kpi"), name: z.string().min(1).max(160), label: z.string().trim().min(1).max(80).nullable().optional(), hidden: z.boolean().optional() }),
    z.strictObject({ kind: z.literal("filter"), column: columnIndex, values: z.array(z.string().max(2000)).min(1).max(30) }),
    z.strictObject({ kind: z.literal("layout"), layout: z.enum(["grid", "stack"]) }),
  ])).max(5),
});
export type DashboardChatProposal = z.infer<typeof dashboardChatProposalSchema>;

export const dashboardDraftSchema = z.strictObject({
  version: z.literal(1),
  id: z.uuid(),
  dataset: datasetSchema,
  theme: dashboardThemeSchema,
  measure: z.number().int().nonnegative(),
  view: dashboardViewSchema.nullable().optional(),
  metrics: dashboardMetricsSchema.nullish(),
  analysisHistory: z.array(analysisRunSchema).max(10).nullish(),
  chatHistory: z.array(chatMessageSchema).max(30).nullish(),
}).refine(({ measure, dataset, view, metrics }) => {
  const columns = [...dataset.columns, ...(metrics?.columns.map(({ name }) => name) ?? [])];
  const count = columns.length;
  const filters = view?.filters;
  const rules = filters ? [...filters.global, ...Object.values(filters.charts).flat(), ...(filters.cross ? [filters.cross] : [])] : [];
  return count <= 30 && new Set(columns).size === count
    && rules.every(({ column }) => column < count)
    && (metrics?.kpis.every(({ dateColumn }) => dateColumn == null || dateColumn < count) ?? true)
    && measure < count && (!view || (view.sortColumn < count &&
      (view.charts?.every((chart) => chart.measure < count && (chart.x == null || chart.x < count)) ?? true)));
});

export type DashboardTheme = z.infer<typeof dashboardThemeSchema>;
export type Dataset = z.infer<typeof datasetSchema>;
export type DashboardDraft = z.infer<typeof dashboardDraftSchema>;
export type DashboardView = z.infer<typeof dashboardViewSchema>;
export type DashboardChartSpec = z.infer<typeof generatedChartSchema>;
export type DashboardAiProposal = z.infer<typeof dashboardAiProposalSchema>;

export const savedDashboardSchema = z.strictObject({
  id: z.uuid(),
  name: z.string(),
  theme: dashboardThemeSchema,
  row_count: z.number().int().positive(),
  updated_at: z.string().datetime({ offset: true }).nullable().optional(),
});
