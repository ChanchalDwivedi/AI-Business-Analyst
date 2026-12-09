"use client";

import { useEffect, useRef, useState } from "react";
import type { Dataset, FilterRule } from "@ai-business-analyst/shared";
import { DatasetPreview } from "./dataset-preview";

export type ChartSelection = { label: string; rows: string[][]; column: number };

export function ChartExploration({ dataset, selection, onCrossFilter, onDismiss }: {
  dataset: Dataset; selection: ChartSelection;
  onCrossFilter: (rule: FilterRule) => void; onDismiss: () => void;
}) {
  const [levels, setLevels] = useState<{ column: number; value: string }[]>([]);
  const [column, setColumn] = useState("");
  const [records, setRecords] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => { title.current?.focus(); }, []);
  const rows = selection.rows.filter((row) => levels.every((level) => row[level.column] === level.value));
  const next = column === "" ? undefined : Number(column);
  const counts = new Map<string, number>();
  if (next !== undefined) for (const row of rows) counts.set(row[next], (counts.get(row[next]) ?? 0) + 1);
  const crossColumn = levels.at(-1)?.column ?? selection.column;
  const values = [...new Set(rows.map((row) => row[crossColumn]))];
  const canCross = values.length > 0 && values.length <= 30;

  return <section className="dashboard-upload-file" aria-label="Explore chart selection">
    <h3 ref={title} tabIndex={-1} className="dashboard-selection-title">{selection.label} · {rows.length} matching rows</h3>
    {levels.length > 0 && <nav aria-label="Drill-down path" className="dashboard-actions">
      <button className="dashboard-secondary" type="button" onClick={() => setLevels([])}>Selection</button>
      {levels.map(({ column, value }, index) => <button className="dashboard-secondary" key={index} type="button" onClick={() => setLevels(levels.slice(0, index + 1))}>
        {dataset.columns[column]}: {value || "(blank)"}
      </button>)}
    </nav>}
    <div className="dashboard-actions">
      <button type="button" className="primary-action" disabled={!canCross}
        onClick={() => onCrossFilter({ column: crossColumn, values })}>Filter dashboard by selection</button>
      <button type="button" className="dashboard-secondary" aria-expanded={records} onClick={() => setRecords(!records)}>
        {records ? "Hide records" : "Drill through to records"}
      </button>
      <button type="button" className="dashboard-secondary" onClick={onDismiss}>Close selection</button>
    </div>
    {!canCross && <p>Choose a narrower drill-down group to cross-filter up to 30 matching values.</p>}
    {levels.length < 6 && <label className="form-label">Drill down by<select aria-label="Drill down by" className="form-control" value={column}
      onChange={(event) => setColumn(event.target.value)}>
      <option value="">Choose a field</option>
      {dataset.columns.map((name, index) => <option key={name} value={index}
        disabled={levels.some((level) => level.column === index)}>{name}</option>)}
    </select></label>}
    {next !== undefined && levels.length < 6 && <div className="table-scroll" role="region" aria-label="Drill-down groups" tabIndex={0}>
      <table><thead><tr><th scope="col">{dataset.columns[next]}</th><th scope="col">Rows</th></tr></thead>
        <tbody>{[...counts].sort(([, a], [, b]) => b - a).map(([value, count]) => <tr key={value}>
          <td><button className="dashboard-secondary" type="button" onClick={() => {
            setLevels([...levels, { column: next, value }]); setColumn("");
          }}>{value || "(blank)"}</button></td><td>{count}</td>
        </tr>)}</tbody>
      </table>
    </div>}
    {records && <DatasetPreview dataset={{ ...dataset, rows }} />}
  </section>;
}
