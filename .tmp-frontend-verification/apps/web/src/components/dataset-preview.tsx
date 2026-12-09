import type { Dataset } from "@ai-business-analyst/shared";
import { numericColumns } from "@/lib/dashboards";
import styles from "./data-workflows.module.css";

export function DatasetPreview({ dataset }: { dataset: Dataset }) {
  const numeric = new Set(numericColumns(dataset));
  const types = dataset.columns.map((_, index) => {
    if (numeric.has(index)) return "Number";
    const values = dataset.rows.map((row) => row[index].trim()).filter(Boolean);
    if (!values.length) return "Empty";
    if (values.every((value) => /^(true|false)$/i.test(value))) return "Boolean";
    if (values.every((value) => /^\d{4}-\d{2}-\d{2}$/.test(value)
      && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value)) return "Date";
    return "Text";
  });
  return <div className="table-scroll" role="region" aria-label="Dataset preview" tabIndex={0}>
    <table>
      <caption>First {Math.min(10, dataset.rows.length)} of {dataset.rows.length} rows · {dataset.columns.length} columns</caption>
      <thead><tr>{dataset.columns.map((column, index) =>
        <th scope="col" className={numeric.has(index) ? styles.numeric : undefined} key={column}>{column}<small>{types[index]}</small></th>)}</tr></thead>
      <tbody>{dataset.rows.slice(0, 10).map((row, index) =>
        <tr key={index}>{row.map((cell, column) => <td className={numeric.has(column) ? styles.numeric : undefined} key={column}>{cell || "—"}</td>)}</tr>)}</tbody>
    </table>
  </div>;
}

