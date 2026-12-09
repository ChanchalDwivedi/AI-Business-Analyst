import { datasetSchema, type Dataset } from "@ai-business-analyst/shared";
import { numericValue } from "./dashboards";

export type CleaningRule = {
  kind: "trim" | "dedupe" | "rename" | "replace" | "fill" | "date" | "number" | "filter" | "case";
  column?: number;
  value?: string;
  replacement?: string;
};

const missing = (value: string) => /^(?:|n\/a|null|nan)$/i.test(value.trim());
const normalize = (value: string) => value.trim().normalize("NFKC").toLowerCase();

function canonicalDate(value: string, order?: string) {
  const match = value.trim().match(/^(\d{1,4})([-/.])(\d{1,2})\2(\d{1,4})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/);
  if (!match) return undefined;
  const [, first, , second, third, hours, minutes, seconds] = match;
  const parts = first.length === 4 && third.length <= 2 ? [first, second, third]
    : third.length === 4 && first.length <= 2 && order === "dmy" ? [third, second, first]
    : third.length === 4 && first.length <= 2 && order === "mdy" ? [third, first, second] : null;
  if (!parts) return undefined;
  const [year, month, day] = parts;
  const date = `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
  const stamp = new Date(`${date}T00:00:00Z`);
  if (!Number.isFinite(stamp.valueOf()) || stamp.toISOString().slice(0, 10) !== date) return undefined;
  if (hours === undefined) return date;
  if (Number(hours) > 23 || Number(minutes) > 59 || Number(seconds ?? 0) > 59) return undefined;
  return `${date}T${hours.padStart(2, "0")}:${minutes}:${seconds ?? "00"}`;
}

function canonicalNumber(value: string, format?: string) {
  const trimmed = value.trim();
  const localized = format === "comma"
    ? (/^[+-]?(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d+)?$/.test(trimmed) ? trimmed.replaceAll(".", "").replace(",", ".") : undefined)
    : (/^[+-]?\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(trimmed) ? trimmed.replaceAll(",", "") : trimmed);
  if (localized === undefined || numericValue(localized) === undefined) return undefined;
  // Preserve precision when normalizing numeric strings.
  return localized;
}

function distinctRows(rows: Dataset["rows"]) {
  return [...new Map(rows.map((row) => [JSON.stringify(row), row])).values()];
}

export function inspectQuality({ columns, rows }: Dataset) {
  const findings: string[] = [];
  const recommendations: CleaningRule[] = [];
  let affected = 0;
  const duplicates = rows.length - distinctRows(rows).length;
  if (duplicates) {
    findings.push(`${duplicates} exact duplicate rows.`);
    recommendations.push({ kind: "dedupe" });
    affected += duplicates * columns.length;
  }
  const headers = new Set<string>();
  columns.forEach((column, index) => {
    const key = normalize(column);
    if (!key || headers.has(key) || /[\p{Cc}]/u.test(column) || column !== column.trim()) {
      findings.push(`Column ${index + 1} has an empty, nonstandard, or equivalent name.`);
      let replacement = column.trim().replace(/[\p{Cc}]/gu, "").trim() || `Column ${index + 1}`;
      let suffix = 2;
      while (columns.some((other, position) => position !== index && normalize(other) === normalize(replacement))) {
        replacement = `${column.trim().replace(/[\p{Cc}]/gu, "").slice(0, 110) || "Column"} ${suffix++}`;
      }
      recommendations.push({ kind: "rename", column: index, replacement });
      affected += 1;
    }
    headers.add(key);
    const present = rows.map((row) => row[index]).filter((value) => !missing(value));
    const blanks = rows.length - present.length;
    if (blanks) {
      findings.push(`${column}: ${blanks} missing values.`);
      affected += blanks;
    }
    const malformed = present.filter((value) => /[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffd]/.test(value)).length;
    if (malformed) {
      findings.push(`${column}: ${malformed} values contain control or encoding replacement characters.`);
      affected += malformed;
    }
    const whitespace = present.filter((value) => value !== value.trim()).length;
    if (whitespace) {
      findings.push(`${column}: ${whitespace} values have leading or trailing whitespace.`);
      recommendations.push({ kind: "trim", column: index });
      affected += whitespace;
    }
    const numbers = present.map((value) => canonicalNumber(value)).filter((value): value is string => value !== undefined);
    const parsedDates = present.map((value) => canonicalDate(value));
    const dateCount = parsedDates.filter(Boolean).length;
    const booleanCount = present.filter((value) => /^(true|false)$/i.test(value.trim())).length;
    const expected = [numbers.length, dateCount, booleanCount].find((count) => count > present.length / 2);
    if (expected && expected < present.length) {
      findings.push(`${column}: ${present.length - expected} values differ from the majority type or format.`);
      affected += present.length - expected;
    }
    const invalidDates = present.filter((value) => /^\d{4}[-/.]\d{1,2}[-/.]\d{1,2}/.test(value.trim()) && !canonicalDate(value)).length;
    if (invalidDates) {
      findings.push(`${column}: ${invalidDates} invalid calendar or time values.`);
      if (!expected || expected === present.length) affected += invalidDates;
    }
    if (dateCount > present.length / 2 && parsedDates.some((value, position) => value && value !== present[position])) {
      findings.push(`${column}: dates or times can be normalized to ISO format.`);
      recommendations.push({ kind: "date", column: index });
    }
    if (numbers.length > present.length / 2) {
      if (present.some((value) => canonicalNumber(value) && numericValue(value) === undefined)) {
        findings.push(`${column}: numeric grouping separators can be normalized.`);
        recommendations.push({ kind: "number", column: index, value: "dot" });
      }
      const sorted = numbers.map(Number).sort((a, b) => a - b);
      if (sorted.length >= 5) {
        const lower = sorted[Math.floor((sorted.length - 1) * 0.25)];
        const upper = sorted[Math.ceil((sorted.length - 1) * 0.75)];
        const spread = upper - lower;
        const outliers = rows.flatMap((row, position) => {
          const parsed = canonicalNumber(row[index]);
          const number = Number(parsed);
          return number < lower - 1.5 * spread || number > upper + 1.5 * spread ? [position + 1] : [];
        });
        if (outliers.length) findings.push(`${column}: ${outliers.length} potential outliers outside the 1.5× interquartile fences (rows ${outliers.slice(0, 5).join(", ")}${outliers.length > 5 ? ", …" : ""}). Review before changing them.`);
      }
    }
    const categories = new Map<string, Set<string>>();
    for (const value of present) {
      const key = normalize(value);
      if (!categories.has(key)) categories.set(key, new Set());
      categories.get(key)?.add(value);
    }
    if ([...categories.values()].some((variants) => variants.size > 1)) {
      findings.push(`${column}: values differ only by case, Unicode form, or surrounding whitespace.`);
    }
  });
  return { score: Math.max(0, Math.round(100 * (1 - affected / (columns.length * (rows.length + 1))))), findings, recommendations };
}

export function describeCleaningRule(rule: CleaningRule, columns: string[]) {
  const column = rule.column === undefined ? "all columns" : columns[rule.column] ?? "selected column";
  switch (rule.kind) {
    case "trim": return `Trim whitespace in ${column}`;
    case "dedupe": return "Remove exact duplicate rows";
    case "rename": return `Rename ${column} to ${rule.replacement}`;
    case "replace": return `Replace exact values in ${column}`;
    case "fill": return `Fill missing values in ${column}`;
    case "date": return `Normalize dates in ${column}`;
    case "number": return `Normalize numbers in ${column}`;
    case "filter": return `Remove rows with matching values in ${column}`;
    case "case": return `Normalize text case in ${column}`;
  }
}

export function cleanDataset(dataset: Dataset, rules: CleaningRule[]): Dataset {
  const columns = [...dataset.columns];
  let rows = dataset.rows.map((row) => [...row]);
  for (const { kind, column, value, replacement } of rules) {
    if (kind === "dedupe") {
      rows = distinctRows(rows);
      continue;
    }
    if (kind === "trim" && column === undefined) {
      rows = rows.map((row) => row.map((cell) => cell.trim()));
      continue;
    }
    if (column === undefined || !Number.isInteger(column) || column < 0 || column >= columns.length) {
      throw new Error("Choose a valid column for each cleaning operation.");
    }
    if (kind === "rename") {
      columns[column] = replacement?.trim() ?? "";
      continue;
    }
    if (kind === "filter") {
      if (value === undefined) throw new Error("Enter the exact value to filter.");
      rows = rows.filter((row) => row[column] !== value);
      continue;
    }
    for (const row of rows) {
      const cell = row[column];
      switch (kind) {
        case "trim": row[column] = cell.trim(); break;
        case "replace": if (cell === value) row[column] = replacement ?? ""; break;
        case "fill": if (missing(cell)) row[column] = replacement ?? ""; break;
        case "date": row[column] = canonicalDate(cell, value) ?? cell; break;
        case "number": row[column] = canonicalNumber(cell, value) ?? cell; break;
        case "case": row[column] = replacement === "upper" ? cell.toUpperCase() : cell.toLowerCase(); break;
      }
    }
  }
  const semantic = dataset.semantic && {
    ...dataset.semantic,
    fields: dataset.semantic.fields.map((field, index) => ({ ...field, name: columns[index] })),
  };
  const result = { ...dataset, columns, rows, ...(semantic ? { semantic } : {}) };
  if (!datasetSchema.safeParse(result).success) {
    throw new Error("Cleaning must leave at least one row and valid cells and unique column names.");
  }
  return result;
}
