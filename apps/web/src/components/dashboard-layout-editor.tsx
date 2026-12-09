"use client";

import { useState, type ReactNode } from "react";
import type { DashboardChartSpec, DashboardView } from "@ai-business-analyst/shared";

type Cards = NonNullable<DashboardView["kpiCards"]>;
type LayoutChange = { charts: DashboardChartSpec[]; pages: string[]; kpiCards: Cards; origins: number[] };
type Props = Omit<LayoutChange, "origins"> & {
  columns: string[];
  kpis: string[];
  onChange: (change: LayoutChange) => void;
  onUndo: () => void;
  onRedo: () => void;
  onReset: () => void;
  onDuplicate: () => void;
  canUndo: boolean;
  canRedo: boolean;
};

const types = ["bar", "line", "area", "pie", "donut", "scatter", "funnel", "waterfall", "map", "histogram"] as const;
const aggregations = ["sum", "avg", "count", "distinct", "min", "max"] as const;

function move<T>(items: T[], from: number, to: number): T[] {
  const next = items.slice();
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

function Field({ name, children }: { name: string; children: ReactNode }) {
  return <label className="form-label">{name}{children}</label>;
}

function TextSetting({ name, value, limit, onCommit }: {
  name: string; value: string; limit: number; onCommit: (value: string) => void;
}) {
  const [draft, setDraft] = useState<string>();
  return <Field name={name}><input className="form-control" value={draft ?? value}
    maxLength={limit} onChange={(event) => setDraft(event.target.value)} onBlur={() => {
      if (draft !== undefined && draft.trim() !== value) onCommit(draft.trim());
      setDraft(undefined);
    }} onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }} /></Field>;
}

export function DashboardLayoutEditor({
  charts, pages, columns, kpis, kpiCards, onChange, onUndo, onRedo, onReset, onDuplicate, canUndo, canRedo,
}: Props) {
  const [newPage, setNewPage] = useState("");
  const [error, setError] = useState("");
  const origins = charts.map((_, index) => index);

  function apply(changes: Partial<LayoutChange>) {
    setError("");
    onChange({ charts, pages, kpiCards, origins, ...changes });
  }

  function editChart(index: number, change: Partial<DashboardChartSpec>) {
    apply({ charts: charts.map((chart, at) => at === index ? { ...chart, ...change } : chart) });
  }

  function reorderChart(from: number, to: number) {
    if (from === to || from < 0 || from >= charts.length || to < 0 || to >= charts.length) return;
    apply({ charts: move(charts, from, to), origins: move(origins, from, to) });
  }

  function editPage(name: string, index?: number) {
    if (index !== undefined && name === pages[index]) return;
    if (!name || name.toLowerCase() === "overview" || pages.some((page) => page.toLowerCase() === name.toLowerCase())) {
      setError("Use a unique page name. Overview is reserved.");
      return;
    }
    if (index === undefined) {
      apply({ pages: [...pages, name] });
      setNewPage("");
      return;
    }
    apply({
      pages: pages.map((page, at) => at === index ? name : page),
      charts: charts.map((chart) => chart.page === pages[index] ? { ...chart, page: name } : chart),
    });
  }

  function editCard(name: string, change: Partial<Cards[number]>) {
    const existing = kpiCards.find((card) => card.name === name);
    const card = { name, ...existing, ...change };
    const remaining = kpiCards.filter((item) => item.name !== name);
    if (card.label || card.hidden) remaining.push(card);
    apply({ kpiCards: remaining });
  }

  return <details className="dashboard-upload-file dashboard-layout-editor">
    <summary>Dashboard layout editor</summary>
    <div className="dashboard-actions">
      <button type="button" className="dashboard-secondary" disabled={!canUndo} onClick={onUndo}>Undo</button>
      <button type="button" className="dashboard-secondary" disabled={!canRedo} onClick={onRedo}>Redo</button>
      <button type="button" className="dashboard-secondary" onClick={onDuplicate}>Duplicate dashboard layout</button>
      <button type="button" className="dashboard-secondary" onClick={onReset}>Reset layout</button>
    </div>
    <section aria-label="Edit dashboard pages" className="sql-catalog">
      <h3>Pages</h3>
      <form className="dashboard-actions" onSubmit={(event) => {
        event.preventDefault();
        if (newPage.trim() && pages.length < 12) editPage(newPage.trim());
      }}>
        <Field name="New page name"><input className="form-control" value={newPage} maxLength={80}
          onChange={(event) => setNewPage(event.target.value)} /></Field>
        <button type="submit" className="dashboard-secondary" disabled={!newPage.trim() || pages.length >= 12}>Add page</button>
      </form>
      {pages.map((page, index) => <div key={index} className="dashboard-actions">
        <TextSetting name={`Page ${index + 1} name`} value={page} limit={80} onCommit={(name) => editPage(name, index)} />
        <button className="dashboard-secondary" type="button" disabled={!index} onClick={() => apply({ pages: move(pages, index, index - 1) })}>Move page {index + 1} up</button>
        <button className="dashboard-secondary" type="button" disabled={index >= pages.length - 1} onClick={() => apply({ pages: move(pages, index, index + 1) })}>Move page {index + 1} down</button>
        <button className="dashboard-secondary" type="button" onClick={() => apply({
          pages: pages.filter((_, at) => at !== index),
          charts: charts.map((chart) => chart.page === page ? { ...chart, page: null } : chart),
        })}>Remove page {index + 1}</button>
      </div>)}
    </section>
    <section aria-label="Edit charts" className="sql-catalog">
      <div className="analyst-section-heading">
        <h3>Charts</h3>
        <button type="button" className="dashboard-secondary" disabled={!columns.length || charts.length >= 12}
          onClick={() => apply({ charts: [...charts, { kind: "bar", measure: 0 }], origins: [...origins, -1] })}>Add chart</button>
      </div>
      {charts.length > 1 && <p>Drag a chart by its handle, or use the move buttons to reorder it.</p>}
      <ol className="import-file-list">{charts.map((chart, index) => <li key={index}
        onDragOver={(event) => {
          if (event.dataTransfer.types.includes("application/x-dashboard-chart")) {
            event.preventDefault();
            event.dataTransfer.dropEffect = "move";
          }
        }}
        onDrop={(event) => {
          const value = event.dataTransfer.getData("application/x-dashboard-chart");
          if (!/^\d+$/.test(value)) return;
          event.preventDefault();
          const from = Number(value);
          if (from < charts.length) reorderChart(from, index);
        }}>
        <span className="chart-drag-handle" draggable onDragStart={(event) => {
          event.dataTransfer.effectAllowed = "move";
          event.dataTransfer.setData("application/x-dashboard-chart", String(index));
        }}>Drag chart {index + 1}</span>
        <details>
          <summary>{chart.title || `${chart.kind} · ${columns[chart.measure]}`} · {chart.page || "Overview"}</summary>
          <div className="dashboard-actions">
            <button className="dashboard-secondary" type="button" disabled={!index} onClick={() => reorderChart(index, index - 1)}>Move chart {index + 1} up</button>
            <button className="dashboard-secondary" type="button" disabled={index >= charts.length - 1} onClick={() => reorderChart(index, index + 1)}>Move chart {index + 1} down</button>
            <button className="dashboard-secondary" type="button" disabled={charts.length >= 12} onClick={() => apply({
              charts: [...charts.slice(0, index + 1), { ...chart }, ...charts.slice(index + 1)],
              origins: [...origins.slice(0, index + 1), index, ...origins.slice(index + 1)],
            })}>Duplicate chart {index + 1}</button>
            <button className="dashboard-secondary" type="button" onClick={() => apply({
              charts: charts.filter((_, at) => at !== index), origins: origins.filter((at) => at !== index),
            })}>Remove chart {index + 1}</button>
          </div>
          <fieldset className="sql-fields">
            <legend>Chart {index + 1} settings</legend>
            <TextSetting name="Chart title" value={chart.title ?? ""} limit={160} onCommit={(title) => editChart(index, { title: title || null })} />
            <Field name="Chart type"><select aria-label="Chart type" className="form-control" value={chart.kind} onChange={(event) => {
              const kind = types.find((type) => type === event.target.value);
              if (kind) editChart(index, { kind });
            }}>{types.map((type) => <option key={type}>{type}</option>)}</select></Field>
            <Field name="Value field"><select aria-label="Value field" className="form-control" value={chart.measure}
              onChange={(event) => editChart(index, { measure: Number(event.target.value) })}>
              {columns.map((column, at) => <option key={column} value={at}>{column}</option>)}</select></Field>
            <Field name="Category or X field"><select aria-label="Category or X field" className="form-control" value={chart.x ?? ""}
              onChange={(event) => editChart(index, { x: event.target.value === "" ? null : Number(event.target.value) })}>
              <option value="">None</option>{columns.map((column, at) => <option key={column} value={at}>{column}</option>)}</select></Field>
            <Field name="Aggregation"><select aria-label="Aggregation" className="form-control" value={chart.aggregation ?? ""}
              disabled={["map", "scatter", "histogram"].includes(chart.kind)} onChange={(event) =>
                editChart(index, { aggregation: aggregations.find((item) => item === event.target.value) ?? null })}>
              <option value="">Default</option>{aggregations.map((item) => <option key={item}>{item}</option>)}</select></Field>
            <Field name="Chart page"><select aria-label="Chart page" className="form-control" value={chart.page ?? ""}
              onChange={(event) => editChart(index, { page: event.target.value || null })}>
              <option value="">Overview</option>{pages.map((page) => <option key={page}>{page}</option>)}</select></Field>
            <Field name="Chart width"><select aria-label="Chart width" className="form-control" value={chart.width ?? 1}
              onChange={(event) => editChart(index, { width: event.target.value === "2" ? 2 : 1 })}>
              <option value={1}>One column</option><option value={2}>Full width</option></select></Field>
            <TextSetting name="Chart height (px)" value={String(chart.height ?? 260)} limit={3} onCommit={(value) => {
              if (!/^\d+$/.test(value) || Number(value) < 180 || Number(value) > 600) {
                setError("Chart height must be between 180 and 600 pixels.");
              } else editChart(index, { height: Number(value) });
            }} />
            <TextSetting name="X-axis label" value={chart.xLabel ?? ""} limit={80} onCommit={(xLabel) => editChart(index, { xLabel: xLabel || null })} />
            <TextSetting name="Y-axis label" value={chart.yLabel ?? ""} limit={80} onCommit={(yLabel) => editChart(index, { yLabel: yLabel || null })} />
            <label className="analyst-checkbox"><input type="checkbox" checked={chart.legend ?? false} onChange={(event) => editChart(index, { legend: event.target.checked })} /> Show legend</label>
          </fieldset>
        </details>
      </li>)}</ol>
    </section>
    {kpis.length > 0 && <section aria-label="Edit KPI cards" className="sql-catalog">
      <h3>KPI cards</h3>
      {kpis.map((name) => {
        const card = kpiCards.find((item) => item.name === name);
        return <div key={name} className="dashboard-actions">
          <TextSetting name={`Label for ${name}`} value={card?.label ?? ""} limit={80} onCommit={(label) => editCard(name, { label: label || null })} />
          <label className="analyst-checkbox"><input type="checkbox" checked={card?.hidden ?? false} onChange={(event) => editCard(name, { hidden: event.target.checked })} /> Hide {name}</label>
        </div>;
      })}
    </section>}
    {error && <p role="alert">{error}</p>}
  </details>;
}
