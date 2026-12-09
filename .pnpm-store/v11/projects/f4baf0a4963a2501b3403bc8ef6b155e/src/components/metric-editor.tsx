"use client";

import { useMemo, useState } from "react";
import type { CalculatedColumn, Dataset, MetricDefinition } from "@ai-business-analyst/shared";
import { dashboardMetricsSchema } from "@ai-business-analyst/shared";
import { calculateMetric, materializeColumns, recommendMetrics } from "@/lib/metrics";
import { FormulaAssistant } from "./formula-assistant";

export type MetricSettings = { kpis: MetricDefinition[]; columns: CalculatedColumn[] };

export function MetricEditor({ original, dataset, settings, onChange }: {
  original: Dataset; dataset: Dataset; settings: MetricSettings; onChange: (settings: MetricSettings) => void;
}) {
  const [mode, setMode] = useState<"metric" | "column">("metric");
  const [name, setName] = useState("");
  const [formula, setFormula] = useState("");
  const [description, setDescription] = useState("");
  const [dateColumn, setDateColumn] = useState("");
  const [period, setPeriod] = useState<"month" | "quarter" | "year">("month");
  const [comparison, setComparison] = useState<"change" | "growth">("growth");
  const [error, setError] = useState("");
  const recommendations = useMemo(() => recommendMetrics(dataset), [dataset]);

  function validate(next: MetricSettings) {
    setError("");
    try {
      if (next.columns.length > 8 || next.kpis.length > 8) throw new Error("Use up to eight metrics and eight calculated columns.");
      if (new Set(next.kpis.map((metric) => metric.name)).size !== next.kpis.length) throw new Error("Use a unique name for each metric.");
      if (!dashboardMetricsSchema.safeParse(next).success) throw new Error("Check the calculation name, formula, and comparison settings.");
      const derived = materializeColumns(original, next.columns);
      for (const metric of next.kpis) calculateMetric(derived, derived.rows, metric);
      onChange(next);
      return true;
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The calculation is invalid.");
      return false;
    }
  }

  function add() {
    if (!name.trim() || !formula.trim()) { setError("Enter a name and formula."); return; }
    const definition = { name: name.trim(), formula: formula.trim() };
    const next = mode === "column"
      ? { ...settings, columns: [...settings.columns, definition] }
      : { ...settings, kpis: [...settings.kpis, {
        ...definition, description: description.trim(), ...(dateColumn ? { dateColumn: Number(dateColumn), period, comparison } : {}),
      }] };
    if (validate(next)) { setName(""); setFormula(""); setDescription(""); }
  }

  return <details className="dashboard-upload-file">
    <summary>KPIs and calculations</summary>
    <p>Metrics aggregate filtered rows. Calculated columns evaluate once per row. Use exact column names in brackets, such as <code>SUM([Revenue]) / COUNT()</code>, <code>MIN([Revenue])</code>, or <code>MAX([Revenue])</code>.</p>
    <div className="dashboard-actions">
      {recommendations.map((metric) => <button type="button" className="dashboard-secondary" key={metric.name}
        disabled={settings.kpis.some((item) => item.name === metric.name)}
        onClick={() => validate({ ...settings, kpis: [...settings.kpis, metric] })}>Add {metric.name}</button>)}
    </div>
    <fieldset className="sql-fields">
      <legend>Custom calculation</legend>
      <label className="form-label">Calculation type<select aria-label="Calculation type" className="form-control" value={mode}
        onChange={(event) => setMode(event.target.value === "column" ? "column" : "metric")}>
        <option value="metric">KPI or measure</option><option value="column">Calculated column</option>
      </select></label>
      <label className="form-label">Calculation name<input className="form-control" maxLength={80} value={name}
        onChange={(event) => setName(event.target.value)} /></label>
      <label className="form-label">Formula<input className="form-control" maxLength={300} value={formula}
        onChange={(event) => setFormula(event.target.value)} /></label>
      {mode === "metric" && <>
        <label className="form-label">Description<input className="form-control" maxLength={240} value={description}
          onChange={(event) => setDescription(event.target.value)} /></label>
        <label className="form-label">Comparison date field<select aria-label="Comparison date field" className="form-control"
          value={dateColumn} onChange={(event) => setDateColumn(event.target.value)}>
          <option value="">No comparison</option>
          {dataset.columns.map((column, index) => <option key={column} value={index}>{column}</option>)}
        </select></label>
        {dateColumn && <>
          <label className="form-label">Period<select aria-label="Period" className="form-control" value={period} onChange={(event) => {
            const value = event.target.value;
            if (value === "month" || value === "quarter" || value === "year") setPeriod(value);
          }}><option value="month">Month</option><option value="quarter">Quarter</option><option value="year">Year</option></select></label>
          <label className="form-label">Comparison<select aria-label="Comparison" className="form-control" value={comparison}
            onChange={(event) => setComparison(event.target.value === "change" ? "change" : "growth")}>
            <option value="growth">Growth (%)</option><option value="change">Absolute change</option>
          </select></label>
        </>}
      </>}
    </fieldset>
    <FormulaAssistant columns={dataset.columns} onUse={setFormula} />
    <button type="button" className="primary-action" onClick={add}>Add calculation</button>
    {error && <p role="alert">{error}</p>}
    {settings.columns.length > 0 && <ul aria-label="Calculated columns">{settings.columns.map((column, index) =>
      <li key={index}>{column.name} · <code>{column.formula}</code>{" "}
        <button type="button" disabled={index !== settings.columns.length - 1}
          onClick={() => validate({ ...settings, columns: settings.columns.slice(0, -1) })}>Remove column {index + 1}</button>
      </li>)}</ul>}
    {settings.kpis.length > 0 && <ul aria-label="Custom metrics">{settings.kpis.map((metric, index) =>
      <li key={index}>{metric.name} · <code>{metric.formula}</code>{" "}
        <button type="button" onClick={() => validate({ ...settings, kpis: settings.kpis.filter((_, at) => at !== index) })}>Remove metric {index + 1}</button>
      </li>)}</ul>}
  </details>;
}
