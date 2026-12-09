import type { CalculatedColumn, Dataset, MetricDefinition } from "@ai-business-analyst/shared";
import { numericValue } from "./dashboards";
import { profileDataset } from "./dataset-profile";

type Mode = "metric" | "row";
type Value = number | null;
type Context = { rows: string[][]; row?: string[] };
type Expression = (context: Context) => Value;

const missing = (value: string) => !value.trim() || /^(?:n\/a|null|nan)$/i.test(value.trim());
const finite = (value: number): Value => Number.isFinite(value) ? value : null;
const reference = (name: string) => `[${name.replaceAll("]", "]]")}]`;

function aggregate(name: string, index: number | null, rows: string[][]): Value {
  if (index === null) return rows.length;
  const values = rows.map((row) => row[index]).filter((value) => !missing(value));
  if (name === "COUNT") return values.length;
  if (name === "DISTINCT" || name === "DISTINCT_COUNT") return new Set(values).size;
  const numbers = values.flatMap((value) => numericValue(value) ?? []);
  if (!numbers.length) return null;
  if (name === "MIN") return Math.min(...numbers);
  if (name === "MAX") return Math.max(...numbers);
  const total = numbers.reduce((sum, number) => sum + number, 0);
  return finite(name === "AVG" || name === "AVERAGE" ? total / numbers.length : total);
}

function compile(formula: string, columns: string[], mode: Mode): Expression {
  if (!formula.trim() || formula.length > 300) throw new Error("Enter a formula of up to 300 characters.");
  const tokens = formula.match(/\[(?:\]\]|[^\]])*\]|(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?|[A-Za-z_]+|[^\s]/gi) ?? [];
  let position = 0;
  const peek = () => tokens[position];
  function take(token: string) {
    if (peek() !== token) return false;
    position++;
    return true;
  }
  function expect(token: string) {
    if (!take(token)) throw new Error(`Expected ${token} in the formula.`);
  }
  function column() {
    const token = tokens[position++];
    if (!token?.startsWith("[") || !token.endsWith("]")) throw new Error("Use a column reference such as [Revenue].");
    const index = columns.indexOf(token.slice(1, -1).replaceAll("]]", "]"));
    if (index === -1) throw new Error(`Unknown column ${token}.`);
    return index;
  }
  function atom(): Expression {
    if (take("(")) {
      const nested = expression(0);
      expect(")");
      return nested;
    }
    if (mode === "row" && peek()?.startsWith("[")) {
      const index = column();
      return ({ row }) => numericValue(row?.[index] ?? "") ?? null;
    }
    const token = tokens[position++];
    if (!token) throw new Error("The formula is incomplete.");
    const number = numericValue(token);
    if (number !== undefined) return () => number;
    const name = token.toUpperCase();
    if (mode !== "metric" || !["SUM", "AVG", "AVERAGE", "COUNT", "DISTINCT", "DISTINCT_COUNT", "MIN", "MAX"].includes(name)) {
      throw new Error(`Unexpected formula token ${token}.`);
    }
    expect("(");
    const index = name === "COUNT" && peek() === ")" ? null : column();
    expect(")");
    return ({ rows }) => aggregate(name, index, rows);
  }
  function factor(): Expression {
    if (take("+")) return factor();
    if (take("-")) {
      const inner = factor();
      return (context) => {
        const value = inner(context);
        return value === null ? null : -value;
      };
    }
    const inner = atom();
    if (!take("%")) return inner;
    return (context) => {
      const value = inner(context);
      return value === null ? null : value / 100;
    };
  }
  const precedence: Record<string, number> = { "+": 1, "-": 1, "*": 2, "/": 2 };
  function expression(minimum: number): Expression {
    let read = factor();
    while (Object.hasOwn(precedence, peek()) && precedence[peek()] >= minimum) {
      const operator = tokens[position++];
      const left = read;
      const right = expression(precedence[operator] + 1);
      read = (context) => {
        const a = left(context);
        const b = right(context);
        if (a === null || b === null || (operator === "/" && b === 0)) return null;
        switch (operator) {
          case "+": return finite(a + b);
          case "-": return finite(a - b);
          case "*": return finite(a * b);
          default: return finite(a / b);
        }
      };
    }
    return read;
  }
  const compiled = expression(0);
  if (position !== tokens.length) throw new Error("Unexpected text after the formula.");
  return compiled;
}

function periodIndex(raw: string, period: NonNullable<MetricDefinition["period"]>) {
  const value = raw.trim();
  if (!/^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})?)?$/.test(value)) return null;
  const date = value.slice(0, 10);
  const stamp = Date.parse(date);
  if (!Number.isFinite(stamp) || new Date(stamp).toISOString().slice(0, 10) !== date || !Number.isFinite(Date.parse(value))) return null;
  const year = Number(date.slice(0, 4));
  const month = Number(date.slice(5, 7)) - 1;
  if (period === "year") return year;
  if (period === "quarter") return year * 4 + Math.floor(month / 3);
  return year * 12 + month;
}

export function calculateMetric(dataset: Dataset, rows: string[][], definition: MetricDefinition): Value {
  const evaluate = compile(definition.formula, dataset.columns, "metric");
  const { comparison, dateColumn, period } = definition;
  if (!comparison && !period && dateColumn == null) return evaluate({ rows });
  if (!comparison || !period || dateColumn == null || !Number.isInteger(dateColumn)
    || dateColumn < 0 || dateColumn >= dataset.columns.length) {
    throw new Error("Choose a comparison, calendar period and date column.");
  }
  const groups = new Map<number, string[][]>();
  for (const row of rows) {
    const index = periodIndex(row[dateColumn], period);
    if (index === null) continue;
    const group = groups.get(index) ?? [];
    group.push(row);
    groups.set(index, group);
  }
  if (!groups.size) return null;
  const latest = Math.max(...groups.keys());
  const prior = groups.get(latest - 1);
  if (!prior) return null;
  const current = evaluate({ rows: groups.get(latest)! });
  const previous = evaluate({ rows: prior });
  if (current === null || previous === null) return null;
  if (comparison === "change") return finite(current - previous);
  return previous === 0 ? null : finite(100 * (current - previous) / previous);
}

export function materializeColumns(dataset: Dataset, definitions: CalculatedColumn[]): Dataset {
  if (!definitions.length) return dataset;
  if (dataset.columns.length + definitions.length > 30) throw new Error("A dataset supports up to 30 columns.");
  const columns = [...dataset.columns];
  const rows = dataset.rows.map((row) => [...row]);
  for (const { name, formula } of definitions) {
    if (!name.trim() || name.length > 80 || columns.includes(name)) throw new Error("Use a unique calculated column name of up to 80 characters.");
    const evaluate = compile(formula, columns, "row");
    for (const row of rows) {
      const value = evaluate({ rows: [], row });
      row.push(value === null ? "" : String(value));
    }
    columns.push(name);
  }
  const semantic = dataset.semantic && {
    ...dataset.semantic,
    fields: [...dataset.semantic.fields, ...definitions.map(({ name }) =>
      ({ name, kind: "number", role: "measure", semantic: "calculated value", unit: "" }))],
  };
  return { ...dataset, columns, rows, ...(semantic ? { semantic } : {}) };
}

const domainSignals: Record<string, RegExp> = {
  healthcare: /patient|admission|visit|stay/i,
  finance: /balance|expense|income|credit|debit|transaction|asset/i,
  hr: /employee|salary|headcount|tenure|payroll/i,
  sales: /revenue|sale|amount|price|quantity|discount/i,
  education: /score|grade|attendance|enrollment/i,
  operations: /inventory|throughput|downtime|volume|shipment/i,
};

export function recommendMetrics(dataset: Dataset): MetricDefinition[] {
  const profile = profileDataset(dataset);
  const domain = dataset.semantic?.domain ?? profile.domain;
  const roles = dataset.semantic?.fields ?? profile.fields;
  const measureIndexes = roles.flatMap(({ role }, index) => role === "measure" && profile.fields[index].kind === "number" ? [index] : []);
  const signal = Object.hasOwn(domainSignals, domain) ? domainSignals[domain] : undefined;
  const sorted = [...measureIndexes.filter((index) => signal?.test(dataset.columns[index])),
    ...measureIndexes.filter((index) => !signal?.test(dataset.columns[index]))];
  const dateColumn = roles.findIndex(({ role }, index) => role === "time" && ["date", "datetime"].includes(profile.fields[index].kind));
  const measure = sorted[0];
  const identity = roles.findIndex(({ role, name }) => role === "identifier" && (signal?.test(name) ?? true));
  const suggestions: MetricDefinition[] = [{
    name: "Record count", formula: "COUNT()", description: "Counts every row in the filtered result.",
  }];
  if (identity >= 0) {
    const name = dataset.columns[identity];
    suggestions.push({ name: `Distinct · ${name}`.slice(0, 80), formula: `DISTINCT(${reference(name)})`,
      description: `Counts distinct non-missing values in ${name}.` });
  }
  if (measure !== undefined) {
    const name = dataset.columns[measure];
    const ref = reference(name);
    suggestions.push({ name: `Average · ${name}`.slice(0, 80), formula: `AVG(${ref})`,
      description: `Arithmetic mean of numeric values in ${name}.` });
    if (!/%|\b(?:percent|pct|rate|average|score|unit price)\b/i.test(name)) {
      suggestions.push({ name: `Total · ${name}`.slice(0, 80), formula: `SUM(${ref})`,
        description: `Adds the numeric values in ${name}.` });
    }
    if (dateColumn >= 0) suggestions.push({ name: `Monthly growth · ${name}`.slice(0, 80), formula: `AVG(${ref})`,
      dateColumn, period: "month", comparison: "growth", description: `Percentage change in average ${name} from the immediately preceding calendar month.` });
  }
  return suggestions;
}
