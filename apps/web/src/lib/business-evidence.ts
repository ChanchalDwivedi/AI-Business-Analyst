import type { Dataset } from "@ai-business-analyst/shared";
import { analyzeDataset } from "./advanced-analytics";
import { profileDataset } from "./dataset-profile";
import { numericValue } from "./dashboards";

export type BusinessSource = {
  dataset: Dataset;
  rows?: string[][];
  facts?: { label: string; detail: string }[];
};

function terms(text: string) {
  return text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
}

const numberFormat = new Intl.NumberFormat("en-US", { maximumSignificantDigits: 8 });

export function buildBusinessEvidence(sources: BusinessSource[], question: string) {
  const evidence: { id: string; label: string; detail: string }[] = [];
  const inputs = sources.slice(0, 5);
  const budget = Math.floor(40 / Math.max(inputs.length, 1));
  const query = new Set(terms(question));
  const match = (label: string) => terms(label).filter((term) => query.has(term)).length;
  for (const [position, { dataset, rows = dataset.rows, facts = [] }] of inputs.entries()) {
    const start = evidence.length;
    function add(key: string, label: string, detail: string) {
      if (evidence.length - start >= budget || !detail.trim()) return;
      evidence.push({
        id: `S${position + 1}-${key}`, label: `${dataset.name} · ${label}`.slice(0, 160), detail: detail.slice(0, 600),
      });
    }
    const profile = profileDataset({ ...dataset, rows });
    const measureFields = profile.fields.map((field, index) => ({ field, index, match: match(field.name) }))
      .filter(({ field }) => field.kind === "number")
      .sort((a, b) => b.match - a.match || Number(b.field.role === "measure") - Number(a.field.role === "measure"));
    const relevantFields = profile.fields.map((field, index) => ({ field, index, match: match(field.name) }))
      .sort((a, b) => b.match - a.match).slice(0, 8);
    add("profile", "Dataset scope", `${rows.length} analyzed rows of ${dataset.rows.length}, ${dataset.columns.length} fields. Domain: ${dataset.semantic?.domain ?? profile.domain}. Fields: ${relevantFields.map(({ field }) => `${field.name} (${field.kind})`).join(", ")}.`);
    for (const { field, index } of measureFields.slice(0, 3)) {
      const values = rows.flatMap((row) => numericValue(row[index]) ?? []);
      const total = values.reduce((sum, value) => sum + value, 0);
      add(`measure-${index}`, field.name, `Numeric observations: ${values.length}. Sum: ${Number.isFinite(total) ? numberFormat.format(total) : "unavailable"}. Mean = sum divided by numeric observations.${field.unit ? ` Observed unit hint: ${field.unit}.` : ""}`);
    }
    const chartFacts = facts.map((fact, index) => ({ ...fact, index }))
      .sort((a, b) => match(b.label) - match(a.label));
    for (const fact of chartFacts.slice(0, Math.min(8, Math.floor(budget / 3)))) add(`dashboard-${fact.index}`, fact.label, fact.detail);
    const date = profile.fields.map((field, index) => ({ field, index }))
      .filter(({ field }) => ["date", "datetime"].includes(field.kind))
      .sort((a, b) => match(b.field.name) - match(a.field.name))[0]?.index;
    for (const { field, index } of measureFields.slice(0, 2)) {
      const compare = measureFields.find((entry) => entry.index !== index)?.index;
      const analysis = analyzeDataset(dataset, rows, { measure: index, compare, date, horizon: 1 });
      const ranked = [...analysis.evidence].sort((a, b) => {
        const score = (item: typeof a) => match(item.label) + (item.id === "summary" ? 1 : 0);
        return score(b) - score(a);
      });
      for (const item of ranked.filter(({ id }) => id !== "drivers").slice(0, Math.max(2, Math.floor(budget / 2)))) {
        add(`measure-${index}-${item.id}`, `${field.name}: ${item.label}`, item.detail);
      }
    }
  }
  return evidence;
}
