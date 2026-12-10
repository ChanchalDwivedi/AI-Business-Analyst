"use client";

import { clientId } from "@/lib/client-id";
import { useMemo, useState } from "react";
import { API_PREFIX, datasetSchema, type Dataset } from "@ai-business-analyst/shared";
import { z } from "zod";
import { integrateDatasets, recommendKeys, type JoinStep } from "@/lib/dataset-integration";
import { openDataset } from "@/lib/imports";
import { requestJson } from "@/lib/api-client";
import { DatasetPreview } from "./dataset-preview";

const kinds = ["inner", "left", "right", "full", "union"] as const;
const lineage = z.object({ sources: z.array(z.uuid()), steps: z.array(z.object({
  kind: z.enum(kinds), leftKey: z.string(), rightKey: z.string(),
})) });
const suggestions = z.object({ suggestions: z.array(z.object({
  leftKey: z.string(), rightKey: z.string(), label: z.string(),
})) });
const emptyStep: JoinStep = { kind: "inner", leftKey: "", rightKey: "" };
const endpoint = `${API_PREFIX}/datasets` as const;
type Input = { id: string; name: string; dataset?: Dataset; saved?: boolean };

export function DatasetIntegration({ inputs, email, onUse, onSaved }: {
  inputs: Input[]; email?: string; onUse: (dataset: Dataset) => void; onSaved: () => Promise<void>;
}) {
  const [ordered, setOrdered] = useState<string[]>([]);
  const [sources, setSources] = useState<Dataset[]>([]);
  const [steps, setSteps] = useState<JoinStep[]>([]);
  const [output, setOutput] = useState<{ dataset: Dataset; warnings: string[] }>();
  const [id, setId] = useState("");
  const [existing, setExisting] = useState("");
  const [name, setName] = useState("Unified dataset");
  const [advice, setAdvice] = useState<Record<number, z.infer<typeof suggestions>["suggestions"]>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const canSave = Boolean(email && ordered.every((key) => inputs.some((input) => input.id === key && input.saved)));

  async function run(action: () => Promise<void>) {
    setBusy(true); setError(""); setMessage("");
    try { await action(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Dataset integration failed."); }
    finally { setBusy(false); }
  }

  async function load(selected: string[]) {
    return Promise.all(selected.map((key) => {
      const input = inputs.find((item) => item.id === key);
      if (input?.saved) return openDataset(key);
      if (input?.dataset) return input.dataset;
      throw new Error("A source is unavailable. Open it again or update the source selection.");
    }));
  }

  function preview(data: Dataset[], plan: JoinStep[], title: string) {
    if (data.length < 2 || plan.length !== data.length - 1) throw new Error("Load at least two sources.");
    if (!title.trim()) throw new Error("Enter a name for the unified dataset.");
    let dataset = data[0];
    const warnings: string[] = [];
    for (const [index, step] of plan.entries()) {
      const next = integrateDatasets(dataset, data[index + 1], step);
      dataset = next.dataset;
      warnings.push(...next.warnings.map((warning) => `Step ${index + 1}: ${warning}`));
    }
    const named = { ...dataset, name: title.trim() };
    return { dataset: named.rows.length ? datasetSchema.parse(named) : named, warnings };
  }

  function change(index: number, step: JoinStep) {
    setSteps(steps.map((item, at) => at === index ? step : item));
    setOutput(undefined);
    setAdvice({});
  }

  const leftSides = useMemo(() => {
    let left: Dataset | undefined = sources[0];
    const sides: (Dataset | undefined)[] = [];
    for (const [index, step] of steps.entries()) {
      sides.push(left);
      try { left = left ? integrateDatasets(left, sources[index + 1], step).dataset : undefined; }
      catch { left = undefined; }
    }
    return sides;
  }, [sources, steps]);

  return <details className="dashboard-upload-file">
    <summary>Combine datasets</summary>
    <p>Choose 2–5 sources in the order you want to combine them. Save each uploaded source first to retain lineage and refresh later.</p>
    <fieldset disabled={busy}>
      <legend>Integration sources</legend>
      <div className="sql-columns">{inputs.map(({ id: sourceId, name: sourceName }) =>
        <label key={sourceId}><input type="checkbox" checked={ordered.includes(sourceId)} disabled={!ordered.includes(sourceId) && ordered.length >= 5}
          onChange={(event) => {
            setOrdered(event.target.checked ? [...ordered, sourceId] : ordered.filter((item) => item !== sourceId));
            setSources([]); setSteps([]); setOutput(undefined); setId(""); setAdvice({});
          }} /> {sourceName}{ordered.includes(sourceId) && ` (${ordered.indexOf(sourceId) + 1})`}</label>)}</div>
    </fieldset>
    <div className="dashboard-actions">
      <button type="button" className="dashboard-secondary" disabled={busy || ordered.length < 2} onClick={() => void run(async () => {
        const data = await load(ordered);
        setSources(data); setSteps(data.slice(1).map(() => ({ ...emptyStep }))); setOutput(undefined); setAdvice({});
      })}>Load integration sources</button>
      {email && <><label className="form-label">Saved dataset to edit<select className="form-control" value={existing} disabled={busy}
        onChange={(event) => setExisting(event.target.value)}>
        <option value="">Select saved output</option>
        {inputs.filter((input) => input.saved).map((input) => <option key={input.id} value={input.id}>{input.name}</option>)}
      </select></label>
      <button type="button" className="dashboard-secondary" disabled={busy || !existing} onClick={() => void run(async () => {
        const plan = await requestJson(`${endpoint}/${existing}/lineage`, lineage);
        const [data, savedOutput] = await Promise.all([load(plan.sources), openDataset(existing)]);
        setOrdered(plan.sources); setSources(data); setSteps(plan.steps); setId(existing);
        setName(savedOutput.name); setOutput(undefined); setAdvice({});
      })}>Load saved relationship</button></>}
    </div>
    {steps.map((step, index) => {
      const lhs = leftSides[index];
      const rhs = sources[index + 1];
      return <fieldset key={index} className="sql-fields" disabled={busy || !lhs}>
        <legend>Step {index + 1} · {rhs.name}</legend>
        <label className="form-label">Operation<select aria-label={`Operation ${index + 1}`} className="form-control" value={step.kind}
          onChange={(event) => change(index, { ...step, kind: z.enum(kinds).parse(event.target.value) })}>
          {kinds.map((kind) => <option key={kind} value={kind}>{kind === "union" ? "Union" : `${kind} join`}</option>)}
        </select></label>
        {step.kind !== "union" && <>
          {(["leftKey", "rightKey"] as const).map((key) => <label key={key} className="form-label">{key === "leftKey" ? "Left key" : "Right key"}
            <select aria-label={`${key === "leftKey" ? "Left" : "Right"} key ${index + 1}`} className="form-control" value={step[key]}
              onChange={(event) => change(index, { ...step, [key]: event.target.value })}>
              <option value="">Choose a column</option>
              {(key === "leftKey" ? lhs?.columns : rhs.columns)?.map((column) => <option key={column} value={column}>{column}</option>)}
            </select></label>)}
          {lhs && <div className="dashboard-actions">
            {[...recommendKeys(lhs, rhs), ...(advice[index] ?? [])].map((pair, at) =>
              <button key={at} className="dashboard-secondary" type="button"
                onClick={() => change(index, { ...step, leftKey: pair.leftKey, rightKey: pair.rightKey })}>{pair.label}</button>)}
            <button className="dashboard-secondary" type="button" onClick={() => void run(async () => {
              const result = await requestJson(`${API_PREFIX}/relationships/suggestions`, suggestions, undefined, {
                method: "POST", timeoutMs: 50000, body: { left: lhs.columns, right: rhs.columns },
              });
              setAdvice((all) => ({ ...all, [index]: result.suggestions }));
              if (!result.suggestions.length) setMessage("The local model found no candidate relationships.");
            })}>Ask local AI</button>
          </div>}
        </>}
      </fieldset>;
    })}
    {sources.length > 0 && <>
      <label className="form-label">Unified dataset name<input className="form-control" value={name} maxLength={255}
        disabled={busy} onChange={(event) => { setName(event.target.value); setOutput(undefined); }} /></label>
      <div className="dashboard-actions">
        <button type="button" className="dashboard-secondary" disabled={busy} onClick={() => void run(async () => {
          setOutput(undefined); setOutput(preview(sources, steps, name));
        })}>Preview relationship</button>
        <button type="button" className="dashboard-secondary" disabled={busy} onClick={() => void run(async () => {
          setOutput(undefined);
          const data = await load(ordered); setSources(data); setOutput(preview(data, steps, name));
          setMessage("Sources reloaded. Review the preview before saving.");
        })}>Reload sources and preview</button>
      </div>
    </>}
    {output && <>
      {output.warnings.map((warning) => <p key={warning} role="status">{warning}</p>)}
      <DatasetPreview dataset={output.dataset} />
      <ol>{sources.map((source, index) => <li key={index}>{source.name}{index > 0 && ` · ${steps[index - 1].kind}`}</li>)}</ol>
      <div className="dashboard-actions">
        <button type="button" className="primary-action" disabled={busy || !output.dataset.rows.length} onClick={() => onUse(output.dataset)}>Use unified dataset</button>
        {canSave && <button type="button" className="dashboard-secondary" disabled={busy || !output.dataset.rows.length} onClick={() => void run(async () => {
          const target = id || clientId();
          setId(target);
          await requestJson(`${endpoint}/${target}/lineage`, z.unknown(), undefined, {
            method: "PUT", body: { sources: ordered, steps, dataset: output.dataset },
            headers: { "X-Analyst-Account": encodeURIComponent(email!) },
          });
          await onSaved(); setMessage("Unified dataset and lineage saved.");
        })}>Save unified dataset</button>}
      </div>
    </>}
    {busy && <p role="status">Working…</p>}
    {message && <p role="status">{message}</p>}
    {error && <p role="alert">{error}</p>}
  </details>;
}
