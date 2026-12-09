import type { Dataset } from "@ai-business-analyst/shared";
import { numericValue } from "./dashboards";

const domains = {
  healthcare: /\b(patient|diagnosis|clinical|encounter|treatment|hospital|medication|icd)\b/,
  finance: /\b(ledger|debit|credit|asset|liability|balance|portfolio|interest|transaction|expense)\b/,
  hr: /\b(employee|payroll|salary|hire|headcount|recruitment|tenure|hr)\b/,
  sales: /\b(customer|order|revenue|sales|sku|discount|product|invoice)\b/,
  education: /\b(student|course|grade|enrollment|school|teacher|semester)\b/,
  operations: /\b(inventory|warehouse|shipment|supplier|production|downtime|machine|throughput)\b/,
};

function normalize(name: string) {
  return name.replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

function kindOf(values: string[]) {
  if (!values.length) return "empty";
  if (values.every((value) => /^(true|false|yes|no)$/i.test(value))) return "boolean";
  if (values.every((value) => numericValue(value) !== undefined)) return "number";
  if (values.every((value) => /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(value) && Number.isFinite(Date.parse(value)))) return "datetime";
  if (values.every((value) => /^\d{4}-\d{2}-\d{2}$/.test(value)
    && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value)) return "date";
  if (values.every((value) => /^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(value))) return "time";
  return "text";
}

function interpret(name: string, kind: string) {
  if (/\b(id|identifier|uuid|guid|key|sku|code|postal|zip)\b/.test(name)) return { role: "identifier", semantic: "identifier" };
  if (["date", "time", "datetime"].includes(kind) || /\b(date|timestamp|year|month)\b/.test(name)) return { role: "time", semantic: "temporal field" };
  if (/\b(email|phone|name|status|category|region|department)\b/.test(name)) return { role: "dimension", semantic: name };
  if (kind === "number") return { role: "measure", semantic: name || "numeric measure" };
  return { role: "dimension", semantic: name || "attribute" };
}

function unitOf(name: string, original: string) {
  if (original.includes("%") || /\b(percent|percentage|pct)\b/.test(name)) return "%";
  const currency = name.match(/\b(usd|eur|gbp|inr|jpy|cad|aud)\b/);
  if (currency) return currency[0].toUpperCase();
  const measurement = name.match(/\b(kg|mg|km|cm|mm|mph|kwh|seconds|minutes|hours|days|bytes|liters|count)\b/);
  return measurement?.[0] ?? "";
}

export function profileDataset(dataset: Dataset) {
  const fields = dataset.columns.map((name, index) => {
    const values = dataset.rows.map((row) => row[index].trim())
      .filter((value) => value && !/^(?:n\/a|null|nan)$/i.test(value));
    const distinct = new Set(values).size;
    const kind = kindOf(values);
    const normalized = normalize(name);
    const { role, semantic } = interpret(normalized, kind);
    return { name, kind, role, semantic, unit: unitOf(normalized, name), missing: dataset.rows.length - values.length, distinct };
  });
  const tokens = [...dataset.columns.map(normalize), normalize(dataset.name)];
  const ranked = Object.entries(domains).map(([domain, pattern]) =>
    ({ domain, score: tokens.filter((token) => pattern.test(token)).length })).sort((left, right) => right.score - left.score);
  const domain = ranked[0].score > ranked[1].score ? ranked[0].domain : "unknown";
  const temporal = fields.some(({ role }) => role === "time");
  const numeric = fields.some(({ role }) => role === "measure");
  const relationships = fields.flatMap((field) => {
    if (field.role !== "identifier" || field.distinct === 0) return [];
    if (field.missing === 0 && field.distinct === dataset.rows.length && dataset.rows.length > 1) {
      return [`${field.name}: candidate primary key. Every row has a distinct value.`];
    }
    return field.distinct < dataset.rows.length - field.missing
      ? [`${field.name}: repeated identifiers may reference another dataset. Verify the relationship with that source.`]
      : [];
  });
  return {
    domain,
    classification: temporal && numeric ? "time-based measures" : numeric ? "measures and attributes" : "records and attributes",
    relationships,
    fields,
  };
}
