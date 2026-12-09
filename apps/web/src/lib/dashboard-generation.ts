import type { DashboardChartSpec, DashboardTheme, Dataset } from "@ai-business-analyst/shared";
import { numericValue } from "./dashboards";
import { profileDataset } from "./dataset-profile";
import { recommendMetrics } from "./metrics";

const domainThemes: Record<string, DashboardTheme> = {
  healthcare: "minimal", finance: "corporate", sales: "gradient", hr: "pastel", education: "glass", operations: "corporate",
};

export function buildDashboardPlan(dataset: Dataset, theme: DashboardTheme) {
  const profile = profileDataset(dataset);
  const fields = dataset.semantic?.fields ?? profile.fields;
  const measures = fields.flatMap(({ role }, index) => role === "measure" && profile.fields[index].kind === "number" ? [index] : []);
  const numeric = profile.fields.flatMap(({ kind }, index) => kind === "number" ? [index] : []);
  const measure = measures[0] ?? numeric[0];
  const date = profile.fields.findIndex(({ kind }) => kind === "date" || kind === "datetime");
  const category = fields.findIndex(({ role }, index) => role === "dimension" &&
    profile.fields[index].distinct > 1 && profile.fields[index].distinct <= 20);
  const latitude = numeric.find((index) => /^(lat|latitude)$/i.test(dataset.columns[index].trim()));
  const longitude = numeric.find((index) => /^(lon|lng|long|longitude)$/i.test(dataset.columns[index].trim()));
  const charts: DashboardChartSpec[] = [];
  function add(kind: DashboardChartSpec["kind"], index: number, page: string, title: string, description: string, x?: number) {
    const spec = { kind, measure: index, title: title.slice(0, 120), description, page, ...(x === undefined ? {} : { x }) };
    if (chartData(spec, dataset, dataset.rows).values.length) charts.push(spec);
  }
  if (measure !== undefined) {
    const name = dataset.columns[measure];
    if (date >= 0) {
      add("line", measure, "Trends", `${name} over time`, "Average of numeric observations per date, in chronological order.", date);
      add("area", measure, "Trends", `${name} trend area`, "The same average per date shown as a filled trend.", date);
    }
    if (category >= 0) {
      const dimension = dataset.columns[category];
      add("bar", measure, "Breakdowns", `${name} by ${dimension}`, "Sum of numeric observations for each category.", category);
      const nonnegative = dataset.rows.every((row) => (numericValue(row[measure]) ?? 0) >= 0);
      if (nonnegative) add(profile.fields[category].distinct <= 4 ? "pie" : "donut", measure, "Breakdowns",
        `Share of ${name} by ${dimension}`, "Relative share of positive category totals.", category);
      if (nonnegative && /^(stage|phase|funnel stage)$/i.test(dimension.trim()) && profile.fields[category].distinct <= 8) {
        add("funnel", measure, "Breakdowns", `${name} by supplied stage`, "Totals in first-observed stage order. This does not calculate conversion rates.", category);
      }
      if (/\b(change|delta|variance)\b/i.test(name)) {
        add("waterfall", measure, "Breakdowns", `${name} contributions`, "Signed category totals applied in first-observed order.", category);
      }
    }
    add("histogram", measure, "Distribution", `Distribution of ${name}`, "Counts observations in six equal-width bins.");
    const paired = measures.find((index) => index !== measure);
    if (paired !== undefined) add("scatter", measure, "Distribution", `${name} versus ${dataset.columns[paired]}`, "Paired numeric observations in source row order.", paired);
    if (date < 0 && category < 0) add("bar", measure, "Highlights", `${name} sample`, "Up to 24 numeric observations in row order.");
  } else if (category >= 0) {
    add("bar", category, "Breakdowns", `Records by ${dataset.columns[category]}`,
      "Counts rows for each nonempty category.", category);
  }
  if (latitude !== undefined && longitude !== undefined) {
    add("map", latitude, "Geography", "Recorded locations", "Uses numeric latitude and longitude in geographic bounds.", longitude);
  }
  const domain = dataset.semantic?.domain ?? profile.domain;
  return { charts: charts.slice(0, 12), kpis: recommendMetrics(dataset), theme: Object.hasOwn(domainThemes, domain) ? domainThemes[domain] : theme };
}

export function chartData(spec: DashboardChartSpec, dataset: Dataset, rows: string[][]): {
  labels: string[]; values: number[]; xValues?: number[]; pointRows: number[][];
} {
  if (spec.aggregation && !["map", "scatter", "histogram"].includes(spec.kind)) {
    const groups = new Map<string, { cells: string[]; indexes: number[] }>();
    for (const [index, row] of rows.entries()) {
      const label = spec.x == null ? "All records" : (row[spec.x]?.trim() || "(blank)");
      const key = (spec.kind === "line" || spec.kind === "area") && /^\d{4}-\d{2}-\d{2}/.test(label) ? label.slice(0, 10) : label;
      const group = groups.get(key) ?? { cells: [], indexes: [] };
      const cell = row[spec.measure]?.trim() ?? "";
      if (cell) group.cells.push(cell);
      group.indexes.push(index);
      groups.set(key, group);
    }
    const points = [...groups].flatMap(([label, { cells, indexes }]) => {
      const numbers = cells.flatMap((cell) => numericValue(cell) ?? []);
      let value: number;
      switch (spec.aggregation) {
        case "count": value = indexes.length; break;
        case "distinct": value = new Set(cells).size; break;
        case "avg": value = numbers.reduce((sum, number) => sum + number / numbers.length, 0); break;
        case "min": value = Math.min(...numbers); break;
        case "max": value = Math.max(...numbers); break;
        default: value = numbers.reduce((sum, number) => sum + number, 0);
      }
      const available = numbers.length > 0 || spec.aggregation === "count" || spec.aggregation === "distinct";
      return available && Number.isFinite(value) ? [{ label, value, indexes }] : [];
    });
    if (["pie", "donut", "funnel"].includes(spec.kind) && points.some(({ value }) => value < 0)) {
      return { labels: [], values: [], pointRows: [] };
    }
    if (spec.kind === "line" || spec.kind === "area") points.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }));
    const sample = points.slice(0, 24);
    return { labels: sample.map(({ label }) => label), values: sample.map(({ value }) => value), pointRows: sample.map(({ indexes }) => indexes) };
  }
  if (spec.kind === "bar" && spec.x === spec.measure) {
    const counts = new Map<string, number[]>();
    for (const [index, row] of rows.entries()) {
      const category = row[spec.measure]?.trim();
      if (category) {
        const members = counts.get(category) ?? [];
        members.push(index);
        counts.set(category, members);
      }
    }
    const groups = [...counts].slice(0, 24);
    return { labels: groups.map(([label]) => label), values: groups.map(([, members]) => members.length), pointRows: groups.map(([, members]) => members) };
  }
  const data = rows.flatMap((row, index) => {
    const value = numericValue(row[spec.measure] ?? "");
    return value === undefined ? [] : [{ label: spec.x == null ? String(index + 1) : (row[spec.x] ?? "").trim(), value, index }];
  });
  if (spec.kind === "scatter" || spec.kind === "map") {
    const pairs = data.flatMap(({ label, value, index }) => {
      const x = numericValue(label);
      return x === undefined || (spec.kind === "map" && (Math.abs(x) > 180 || Math.abs(value) > 90)) ? [] : [{ x, value, index }];
    }).slice(0, 300);
    return { labels: pairs.map(({ x }) => String(x)), values: pairs.map(({ value }) => value), xValues: pairs.map(({ x }) => x), pointRows: pairs.map(({ index }) => [index]) };
  }
  if (spec.kind === "histogram") {
    if (!data.length) return { labels: [], values: [], pointRows: [] };
    const values = data.map(({ value }) => value);
    const lower = Math.min(...values);
    const upper = Math.max(...values);
    if (lower === upper) return { labels: [String(lower)], values: [values.length], pointRows: [data.map(({ index }) => index)] };
    const scale = Math.max(Math.abs(lower), Math.abs(upper));
    const start = lower / scale;
    const width = (upper / scale - start) / 6;
    const bins = Array.from({ length: 6 }, () => [] as number[]);
    for (const { value, index } of data) bins[Math.min(5, Math.max(0, Math.floor((value / scale - start) / width)))].push(index);
    return { labels: bins.map((_, index) => `${((start + width * index) * scale).toPrecision(5)} – ${((start + width * (index + 1)) * scale).toPrecision(5)}`),
      values: bins.map((bin) => bin.length), pointRows: bins };
  }
  if (spec.x == null) {
    const sample = data.slice(0, 24);
    return { labels: sample.map((_, index) => String(index + 1)), values: sample.map(({ value }) => value), pointRows: sample.map(({ index }) => [index]) };
  }
  const temporal = (spec.kind === "line" || spec.kind === "area") && spec.x < dataset.columns.length;
  const proportions = spec.kind === "pie" || spec.kind === "donut" || spec.kind === "funnel";
  if (proportions && data.some(({ value }) => value < 0)) return { labels: [], values: [], pointRows: [] };
  const groups = new Map<string, { sum: number; indexes: number[] }>();
  for (const { label, value, index } of data) {
    if (!label) continue;
    const key = temporal && /^\d{4}-\d{2}-\d{2}/.test(label) ? label.slice(0, 10) : label;
    const entry = groups.get(key) ?? { sum: 0, indexes: [] };
    const count = entry.indexes.length;
    entry.sum = temporal ? entry.sum * (count / (count + 1)) + value / (count + 1) : entry.sum + value;
    entry.indexes.push(index);
    groups.set(key, entry);
  }
  const selected = [...groups].filter(([, { sum }]) => Number.isFinite(sum) && (!proportions || sum > 0));
  if (temporal) selected.sort(([a], [b]) => a.localeCompare(b));
  const bounded = temporal ? selected.slice(-24) : selected.slice(0, 24);
  return { labels: bounded.map(([label]) => label), values: bounded.map(([, { sum }]) => sum), pointRows: bounded.map(([, { indexes }]) => indexes) };
}
