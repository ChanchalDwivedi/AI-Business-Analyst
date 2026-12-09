import { datasetSchema, type Dataset } from "@ai-business-analyst/shared";

export type JoinStep = {
  kind: "inner" | "left" | "right" | "full" | "union";
  leftKey: string;
  rightKey: string;
};

const normalized = (name: string) => name.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
const keyValue = (value: string) => value.trim() === "" ? undefined : value;
const keyLike = (name: string) => /(?:^|[^a-z])(?:id|key|code)$/i.test(name) || /(?:Id|ID|Key|Code)$/.test(name);

function indexRows(rows: string[][], column: number) {
  const groups = new Map<string, number[]>();
  for (const [index, row] of rows.entries()) {
    const key = keyValue(row[column]);
    if (key === undefined) continue;
    const group = groups.get(key);
    if (group) group.push(index);
    else groups.set(key, [index]);
  }
  return groups;
}

export function recommendKeys(left: Dataset, right: Dataset) {
  const leftGroups = left.columns.map((_, index) => indexRows(left.rows, index));
  const rightGroups = right.columns.map((_, index) => indexRows(right.rows, index));
  const candidates = left.columns.flatMap((leftKey, leftIndex) => right.columns.flatMap((rightKey, rightIndex) => {
    const a = leftGroups[leftIndex];
    const b = rightGroups[rightIndex];
    const commonName = normalized(leftKey) !== "" && normalized(leftKey) === normalized(rightKey);
    const overlap = [...a.keys()].filter((key) => b.has(key)).length;
    const leftPrimary = a.size === left.rows.length;
    const rightPrimary = b.size === right.rows.length;
    const coverage = overlap / Math.max(1, Math.min(a.size, b.size));
    if (!commonName && (overlap < 2 || coverage < 0.8 || !(leftPrimary || rightPrimary))) return [];
    const relation = leftPrimary && rightPrimary ? "both unique" : leftPrimary ? "left primary key candidate"
      : rightPrimary ? "right primary key candidate" : "duplicates possible";
    const foreign = leftPrimary && b.size > 0 && overlap === b.size && !rightPrimary ? " · right foreign key candidate"
      : rightPrimary && a.size > 0 && overlap === a.size && !leftPrimary ? " · left foreign key candidate" : "";
    return [{ leftKey, rightKey, label: `${leftKey} ↔ ${rightKey} · ${overlap} shared keys · ${relation}${foreign}`,
      score: Number(commonName) * 3 + Number(leftPrimary || rightPrimary) + coverage
        + Number(overlap > 0 && keyLike(leftKey) && keyLike(rightKey)) * 2 }];
  }));
  return candidates.sort((a, b) => b.score - a.score).slice(0, 10)
    .map(({ leftKey, rightKey, label }) => ({ leftKey, rightKey, label }));
}

function availableName(name: string, used: Set<string>) {
  if (!used.has(name)) return name;
  for (let index = 2; ; index++) {
    const suffix = ` (${index})`;
    const candidate = name.slice(0, 120 - suffix.length) + suffix;
    if (!used.has(candidate)) return candidate;
  }
}

function result(columns: string[], name: string) {
  if (columns.length > 30) throw new Error("The combined result exceeds 30 columns.");
  const dataset: Dataset = { name, columns, rows: [] };
  const encoder = new TextEncoder();
  let bytes = encoder.encode(JSON.stringify(dataset)).length;
  return {
    dataset,
    append(row: string[]) {
      bytes += encoder.encode(JSON.stringify(row)).length + 1;
      if (bytes > 2 * 1024 * 1024 || dataset.rows.length >= 3000) {
        throw new Error("The combined result exceeds 3,000 rows or 2 MiB. Filter the source rows or choose different join keys.");
      }
      dataset.rows.push(row);
    },
  };
}

const intermediateSchema = datasetSchema.safeExtend({
  rows: datasetSchema.shape.rows.min(0),
});

export function integrateDatasets(left: Dataset, right: Dataset, step: JoinStep) {
  intermediateSchema.parse(left);
  datasetSchema.parse(right);
  const warnings: string[] = [];
  const name = "Unified dataset";
  if (step.kind === "union") {
    const columns = [...new Set([...left.columns, ...right.columns])];
    const output = result(columns, name);
    for (const dataset of [left, right]) {
      const indexes = columns.map((column) => dataset.columns.indexOf(column));
      if (indexes.includes(-1)) warnings.push(`${dataset.name} has missing union columns. Those cells will be blank.`);
      for (const row of dataset.rows) output.append(indexes.map((index) => row[index] ?? ""));
    }
    return { dataset: output.dataset, warnings };
  }

  const leftIndex = left.columns.indexOf(step.leftKey);
  const rightIndex = right.columns.indexOf(step.rightKey);
  if (leftIndex < 0 || rightIndex < 0) throw new Error("Select a join key for each dataset.");
  const leftGroups = indexRows(left.rows, leftIndex);
  const rightGroups = indexRows(right.rows, rightIndex);
  const duplicates = (groups: Map<string, number[]>) => [...groups.values()].filter((rows) => rows.length > 1).length;
  const leftDuplicates = duplicates(leftGroups);
  const rightDuplicates = duplicates(rightGroups);
  if (leftDuplicates) warnings.push(`Left dataset has ${leftDuplicates} duplicate keys.`);
  if (rightDuplicates) warnings.push(`Right dataset has ${rightDuplicates} duplicate keys.`);
  const manyToMany = [...leftGroups].filter(([key, rows]) => rows.length > 1 && (rightGroups.get(key)?.length ?? 0) > 1).length;
  if (manyToMany) warnings.push(`Many-to-many relationship for ${manyToMany} shared keys. Matching rows are multiplied.`);
  const leftEmpty = left.rows.length - [...leftGroups.values()].reduce((sum, group) => sum + group.length, 0);
  const rightEmpty = right.rows.length - [...rightGroups.values()].reduce((sum, group) => sum + group.length, 0);
  if (leftEmpty || rightEmpty) warnings.push(`Blank keys do not match (${leftEmpty} left, ${rightEmpty} right).`);

  const used = new Set(left.columns);
  const rightFields = right.columns.flatMap((column, index) => {
    if (index === rightIndex) return [];
    const name = availableName(column, used);
    used.add(name);
    return [{ name, index }];
  });
  const output = result([...left.columns, ...rightFields.map((field) => field.name)], name);
  const matchedRight = new Set<number>();
  for (const row of left.rows) {
    const key = keyValue(row[leftIndex]);
    const matches = key === undefined ? undefined : rightGroups.get(key);
    if (matches) {
      for (const index of matches) {
        output.append([...row, ...rightFields.map((field) => right.rows[index][field.index])]);
        matchedRight.add(index);
      }
    } else if (step.kind === "left" || step.kind === "full") {
      output.append([...row, ...rightFields.map(() => "")]);
    }
  }
  if (step.kind === "right" || step.kind === "full") {
    for (const [index, row] of right.rows.entries()) {
      if (matchedRight.has(index)) continue;
      const leading = left.columns.map((_, column) => column === leftIndex ? row[rightIndex] : "");
      output.append([...leading, ...rightFields.map((field) => row[field.index])]);
    }
  }
  if (!output.dataset.rows.length) warnings.push("The join returned no rows.");
  return { dataset: output.dataset, warnings };
}
