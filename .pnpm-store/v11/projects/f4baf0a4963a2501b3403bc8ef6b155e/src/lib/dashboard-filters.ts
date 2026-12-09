import type { FilterRule } from "@ai-business-analyst/shared";

export function filterRows(rows: string[][], rules: FilterRule[]) {
  if (!rules.length) return rows;
  const predicates = rules.map(({ column, values, from, to }) => {
    if (values) {
      const allowed = new Set(values);
      return (row: string[]) => allowed.has(row[column]);
    }
    return (row: string[]) => {
      const raw = row[column]?.trim() ?? "";
      const date = raw.slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}(?:$|[T ]\d{2}:\d{2})/.test(raw)) return false;
      const stamp = Date.parse(date);
      return Number.isFinite(stamp) && new Date(stamp).toISOString().slice(0, 10) === date
        && (!from || date >= from) && (!to || date <= to);
    };
  });
  return rows.filter((row) => predicates.every((predicate) => predicate(row)));
}
