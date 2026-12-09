"use client";

import { useMemo, useState } from "react";
import { API_PREFIX, type Dataset } from "@ai-business-analyst/shared";
import { useMutation, useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { inspectQuality, cleanDataset, describeCleaningRule, type CleaningRule } from "@/lib/data-quality";
import { listDatasetVersions, openDatasetVersion } from "@/lib/imports";
import { requestJson } from "@/lib/api-client";
import { DatasetPreview } from "./dataset-preview";

const kinds = [
  ["trim", "Trim whitespace"], ["dedupe", "Remove duplicate rows"], ["rename", "Rename column"],
  ["replace", "Replace exact value"], ["fill", "Fill missing values"], ["date", "Normalize dates and times"],
  ["number", "Normalize numbers"], ["filter", "Remove matching rows"], ["case", "Standardize letter case"],
] as const;
type Version = { dataset: Dataset; label: string };

export function DataQualityReview({ original, savedId, email, onSelect, onSave }: {
  original: Dataset; savedId?: string; email?: string; onSelect: (dataset: Dataset) => void;
  onSave?: (dataset: Dataset, label: string) => Promise<void>;
}) {
  const [current, setCurrent] = useState(original);
  const [history, setHistory] = useState<Version[]>([]);
  const [rules, setRules] = useState<CleaningRule[]>([]);
  const [custom, setCustom] = useState<CleaningRule>({ kind: "trim" });
  const [draft, setDraft] = useState<Version>();
  const [label, setLabel] = useState("Original");
  const [error, setError] = useState("");
  const scan = useMemo(() => inspectQuality(current), [current]);
  const after = useMemo(() => draft ? inspectQuality(draft.dataset) : null, [draft]);
  const versions = useQuery({
    queryKey: ["account", "dataset-versions", email, savedId], enabled: Boolean(savedId && email), retry: false,
    queryFn: ({ signal }) => listDatasetVersions(savedId!, signal),
  });
  const ai = useMutation({ mutationFn: () => requestJson(
    `${API_PREFIX}/data-quality/recommendations`, z.object({ recommendations: z.array(z.string()) }),
    undefined, { method: "POST", timeoutMs: 50_000, body: {
      columns: current.columns, findings: scan.findings.slice(0, 10).map((finding) => finding.slice(0, 250)),
    } },
  ) });
  const save = useMutation({ mutationFn: async () => {
    await onSave?.(current, label);
    if (savedId) await versions.refetch();
  } });
  const recover = useMutation({ mutationFn: (id: string) => openDatasetVersion(savedId!, id),
    onSuccess: (dataset) => setDraft({ dataset, label: "Restored version" }) });

  function queue(rule: CleaningRule) {
    setRules([...rules, rule]);
    setDraft(undefined);
  }

  function preview() {
    setError("");
    try {
      const dataset = cleanDataset(current, rules);
      if (new Blob([JSON.stringify(dataset)]).size > 2 * 1024 * 1024) throw new Error("The cleaned data exceeds 2 MiB.");
      setDraft({ dataset, label: `Cleaning: ${rules.map((rule) => rule.kind).join(", ")}`.slice(0, 120) });
    } catch (reason) {
      setDraft(undefined);
      setError(reason instanceof Error ? reason.message : "Unable to preview this cleaning plan.");
    }
  }

  const needsColumn = custom.kind !== "trim" && custom.kind !== "dedupe";
  return <details className="dashboard-upload-file">
    <summary>Data quality and cleaning</summary>
    <p role="status">Quality score {scan.score}/100</p>
    <ul>{scan.findings.map((finding, index) => <li key={index}>{finding}</li>)}</ul>
    <div className="dashboard-actions">
      {scan.recommendations.map((rule, index) => <button key={index} className="dashboard-secondary" type="button"
        onClick={() => queue(rule)}>Queue {describeCleaningRule(rule, current.columns)}</button>)}
      <button className="dashboard-secondary" type="button" disabled={ai.isPending || !scan.findings.length}
        onClick={() => ai.mutate()}>{ai.isPending ? "Reviewing…" : "Ask local AI for recommendations"}</button>
    </div>
    {ai.error && <p role="alert">{ai.error.message}</p>}
    {ai.data && <ul>{ai.data.recommendations.map((item, index) => <li key={index}>{item}</li>)}</ul>}
    <fieldset className="sql-fields">
      <legend>Custom cleaning rule</legend>
      <label className="form-label">Operation<select aria-label="Operation" className="form-control" value={custom.kind} onChange={(event) => {
        const kind = kinds.find(([value]) => value === event.target.value)?.[0];
        if (kind) setCustom({ kind });
      }}>{kinds.map(([value, title]) => <option key={value} value={value}>{title}</option>)}</select></label>
      {custom.kind !== "dedupe" && <label className="form-label">Column<select className="form-control"
        value={custom.column ?? (needsColumn ? 0 : "")} onChange={(event) => setCustom({
          ...custom, column: event.target.value === "" ? undefined : Number(event.target.value),
        })}>
        {!needsColumn && <option value="">All columns</option>}
        {current.columns.map((column, index) => <option key={column} value={index}>{column}</option>)}
      </select></label>}
      {["replace", "filter"].includes(custom.kind) && <label className="form-label">Match value<input className="form-control"
        value={custom.value ?? ""} onChange={(event) => setCustom({ ...custom, value: event.target.value })} /></label>}
      {["rename", "replace", "fill"].includes(custom.kind) && <label className="form-label">New value<input className="form-control"
        value={custom.replacement ?? ""} onChange={(event) => setCustom({ ...custom, replacement: event.target.value })} /></label>}
      {custom.kind === "case" && <label className="form-label">Letter case<select className="form-control" value={custom.replacement ?? "lower"}
        onChange={(event) => setCustom({ ...custom, replacement: event.target.value })}><option value="lower">Lowercase</option><option value="upper">Uppercase</option></select></label>}
      {(custom.kind === "date" || custom.kind === "number") && <label className="form-label">Input format<select className="form-control"
        value={custom.value ?? ""} onChange={(event) => setCustom({ ...custom, value: event.target.value || undefined })}>
        {custom.kind === "date" ? <><option value="">Year first</option><option value="dmy">Day first</option><option value="mdy">Month first</option></>
          : <><option value="">Decimal point</option><option value="comma">Decimal comma</option></>}
      </select></label>}
      <button className="dashboard-secondary" type="button" onClick={() => queue({
        ...custom, column: custom.column ?? (needsColumn ? 0 : undefined),
        value: ["filter", "replace"].includes(custom.kind) ? custom.value ?? "" : custom.value,
        replacement: custom.replacement ?? (custom.kind === "case" ? "lower" : ""),
      })}>Queue rule</button>
    </fieldset>
    {rules.length > 0 && <>
      <ol>{rules.map((rule, index) => <li key={index}>{describeCleaningRule(rule, current.columns)}{" "}
        <button type="button" onClick={() => { setRules(rules.filter((_, at) => at !== index)); setDraft(undefined); }}>Remove rule {index + 1}</button>
      </li>)}</ol>
      <button className="dashboard-secondary" type="button" onClick={preview}>Preview cleaning</button>
    </>}
    {error && <p role="alert">{error}</p>}
    {draft && after && <>
      <section aria-label="Before cleaning"><h3>Before · {scan.score}/100</h3><DatasetPreview dataset={current} /></section>
      <section aria-label="After cleaning"><h3>After · {after.score}/100</h3><DatasetPreview dataset={draft.dataset} /></section>
      <div className="dashboard-actions">
        <button type="button" className="primary-action" onClick={() => {
          setHistory([...history, { dataset: current, label }]);
          setCurrent(draft.dataset);
          setLabel(draft.label);
          onSelect(draft.dataset);
          setDraft(undefined);
          setRules([]);
          ai.reset();
        }}>Approve changes</button>
        <button className="dashboard-secondary" type="button" onClick={() => { setDraft(undefined); setRules([]); }}>Reject changes</button>
      </div>
    </>}
    {(history.length > 0 || savedId) && <section aria-label="Transformation history">
      <h3>Transformation history</h3>
      <ul>{[...history, { dataset: current, label }].map((version, index) => <li key={index}>
        {version.label}{" "}{index < history.length && <button type="button" onClick={() => setDraft({ ...version, label: "Restored version" })}>Preview recovery</button>}
      </li>)}</ul>
      <ul>{versions.data?.map((version) => <li key={version.id}>{version.label} · {new Date(version.created_at).toLocaleString()}{" "}
        <button type="button" disabled={recover.isPending} onClick={() => recover.mutate(version.id)}>Preview saved version</button>
      </li>)}</ul>
      {(versions.error ?? recover.error) && <p role="alert">{(versions.error ?? recover.error)?.message}</p>}
      {onSave && history.length > 0 && <button className="primary-action" type="button" disabled={save.isPending}
        onClick={() => save.mutate()}>Save cleaned version</button>}
      {save.isSuccess && <p role="status">Dataset version saved.</p>}
      {save.error && <p role="alert">{save.error.message}</p>}
    </section>}
  </details>;
}
