"use client";

import { useMemo, useState } from "react";
import type { FilterRule } from "@ai-business-analyst/shared";

type Draft = {
  column: number; kind: "values" | "date"; values: string[]; from: string; to: string; index?: number;
};

function newDraft(): Draft {
  return { column: 0, kind: "values", values: [], from: "", to: "" };
}

function validDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

const valueLabel = (value: string) => value === "" ? "(Blank)" : value;

export function DashboardFiltersEditor({ columns, rows, rules, onChange, scope }: {
  columns: string[];
  rows: string[][];
  rules: FilterRule[];
  onChange: (rules: FilterRule[]) => void;
  scope: string;
}) {
  const [draft, setDraft] = useState<Draft>();
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const column = draft?.column;
  const choices = useMemo(() => column === undefined ? []
    : [...new Set(rows.flatMap((row) => row[column] === undefined ? [] : [row[column]]))]
      .sort((left, right) => left.localeCompare(right, undefined, { numeric: true })), [column, rows]);

  function open(rule?: FilterRule, index?: number) {
    setError("");
    setSearch("");
    setDraft(rule ? {
      column: rule.column, index, kind: rule.values ? "values" : "date",
      values: rule.values ?? [], from: rule.from ?? "", to: rule.to ?? "",
    } : newDraft());
  }

  function apply() {
    if (!draft || draft.column >= columns.length) {
      setError("Choose an available filter field.");
      return;
    }
    const { column, kind, values, from, to, index } = draft;
    let rule: FilterRule;
    if (kind === "values") {
      if (!values.length) {
        setError("Select at least one value.");
        return;
      }
      rule = { column, values };
    } else {
      if ((!from && !to) || (from && !validDate(from)) || (to && !validDate(to)) || (from && to && from > to)) {
        setError("Enter a valid start date, end date, or both in chronological order.");
        return;
      }
      rule = { column, ...(from ? { from } : {}), ...(to ? { to } : {}) };
    }
    onChange(index === undefined ? [...rules, rule] : rules.map((item, position) => position === index ? rule : item));
    setDraft(undefined);
    setError("");
  }

  const term = search.trim().toLocaleLowerCase();
  const matched = draft ? [...new Set([...draft.values, ...choices])]
    .filter((value) => valueLabel(value).toLocaleLowerCase().includes(term)) : [];

  return <details className="dashboard-filters">
    <summary>{scope} filters{rules.length ? ` (${rules.length})` : ""}</summary>
    {rules.length > 0 && <ul>
      {rules.map((rule, index) => <li key={index}>
        <div>
          <strong>{columns[rule.column] ?? "Unavailable field"}</strong>{" "}
          {rule.values?.map(valueLabel).join(", ") ?? `${rule.from ?? "Any date"} to ${rule.to ?? "Any date"}`}
        </div>
        <div className="dashboard-actions">
          <button className="dashboard-secondary" type="button" onClick={() => open(rule, index)}>Edit filter {index + 1}</button>
          <button className="dashboard-secondary" type="button" onClick={() => {
            setDraft(undefined);
            onChange(rules.filter((_, position) => position !== index));
          }}>Remove filter {index + 1}</button>
        </div>
      </li>)}
    </ul>}
    <div className="dashboard-actions">
      <button className="dashboard-secondary" type="button" disabled={rules.length >= 10 || !columns.length}
        onClick={() => open()}>Add filter</button>
      {rules.length > 0 && <button className="dashboard-secondary" type="button" onClick={() => {
        setDraft(undefined); onChange([]);
      }}>Reset {scope.toLowerCase()} filters</button>}
    </div>
    {draft && <fieldset className="sql-fields">
      <legend>{draft.index === undefined ? "New filter" : "Edit filter"}</legend>
      <label className="form-label">Filter field<select aria-label="Filter field" className="form-control" value={draft.column}
        onChange={(event) => {
          setDraft({ ...newDraft(), index: draft.index, kind: draft.kind, column: Number(event.target.value) });
          setError(""); setSearch("");
        }}>
        {columns.map((name, index) => <option key={name} value={index}>{name}</option>)}
      </select></label>
      <label className="form-label">Filter type<select aria-label="Filter type" className="form-control" value={draft.kind}
        onChange={(event) => {
          setDraft({ ...draft, kind: event.target.value === "date" ? "date" : "values" });
          setError("");
        }}><option value="values">Select values</option><option value="date">Date range</option></select></label>
      {draft.kind === "values" ? <details open>
        <summary>Filter values ({draft.values.length} selected)</summary>
        <label className="form-label">Search values<input className="form-control" type="search" value={search}
          onChange={(event) => setSearch(event.target.value)} /></label>
        {matched.length === 0 ? <p role="status">No matching values.</p> : <ul>
          {matched.slice(0, 80).map((value) => <li key={value}><label>
            <input type="checkbox" checked={draft.values.includes(value)}
              disabled={draft.values.length >= 30 && !draft.values.includes(value)}
              onChange={(event) => {
                setDraft({ ...draft, values: event.target.checked ? [...draft.values, value] : draft.values.filter((item) => item !== value) });
                setError("");
              }} />{" "}{valueLabel(value)}
          </label></li>)}
        </ul>}
        {matched.length > 80 && <p>Showing 80 values. Search to narrow the list.</p>}
        {draft.values.length >= 30 && <p role="status">30 values selected. Deselect a value to add another.</p>}
      </details> : <>
        <label className="form-label">Start date<input className="form-control" type="date" value={draft.from}
          onChange={(event) => { setDraft({ ...draft, from: event.target.value }); setError(""); }} /></label>
        <label className="form-label">End date<input className="form-control" type="date" value={draft.to}
          onChange={(event) => { setDraft({ ...draft, to: event.target.value }); setError(""); }} /></label>
      </>}
      <div className="dashboard-actions">
        <button className="primary-action" type="button" onClick={apply}>Apply filter</button>
        <button className="dashboard-secondary" type="button" onClick={() => setDraft(undefined)}>Cancel</button>
      </div>
      {error && <p role="alert">{error}</p>}
    </fieldset>}
  </details>;
}
