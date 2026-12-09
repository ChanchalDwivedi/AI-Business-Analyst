"use client";

import { useState, type ReactNode } from "react";
import { useMutation } from "@tanstack/react-query";
import { z } from "zod";
import { API_PREFIX, analysisRunSchema, type AnalysisRun, type Dataset } from "@ai-business-analyst/shared";
import { analyzeDataset } from "@/lib/advanced-analytics";
import { requestJson } from "@/lib/api-client";

const citedText = z.object({ text: z.string(), evidenceIds: z.array(z.string()).min(1) });
const insightSchema = z.object({ insights: z.array(citedText), recommendations: z.array(citedText) });
type Settings = AnalysisRun["settings"];

export function AdvancedAnalytics({ dataset, rows, numeric, measure, filter, history, onSave }: {
  dataset: Dataset; rows: string[][]; numeric: number[]; measure: number; filter: string;
  history: AnalysisRun[]; onSave?: (next: AnalysisRun[]) => void;
}) {
  const [selection, select] = useState<Partial<Settings>>({});
  const [draft, setDraft] = useState<AnalysisRun>();
  const [selectedHistory, selectHistory] = useState("");
  const [error, setError] = useState("");
  const report = selectedHistory ? history.find(({ id }) => id === selectedHistory) : draft;
  const currentMeasure = selection.measure != null && numeric.includes(selection.measure)
    ? selection.measure : numeric.includes(measure) ? measure : numeric[0];
  const allowed = (index: number | null | undefined) => index != null && index < dataset.columns.length ? index : undefined;
  const ai = useMutation({
    mutationFn: async (run: AnalysisRun) => ({
      id: run.id,
      result: await requestJson(`${API_PREFIX}/analytics/insights`, insightSchema, undefined, {
        method: "POST", timeoutMs: 50_000, body: { evidence: run.evidence.filter(({ id }) => id !== "drivers") },
      }),
    }),
  });

  function run() {
    setError("");
    selectHistory("");
    setDraft(undefined);
    ai.reset();
    if (currentMeasure === undefined) return;
    try {
      const settings = {
        measure: currentMeasure, horizon: selection.horizon ?? 3,
        date: allowed(selection.date), compare: allowed(selection.compare), group: allowed(selection.group),
      };
      const result = analyzeDataset(dataset, rows, settings);
      setDraft(analysisRunSchema.parse({
        id: crypto.randomUUID(), createdAt: new Date().toISOString(), measure: dataset.columns[currentMeasure],
        filter, settings, ...result,
      }));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The analysis could not be calculated.");
    }
  }

  function field(name: string, key: "date" | "compare" | "group", options: ReactNode) {
    return <label className="form-label">{name}<select aria-label={name} className="form-control"
      value={allowed(selection[key]) ?? ""} onChange={(event) => select({
        ...selection, [key]: event.target.value === "" ? undefined : Number(event.target.value),
      })}><option value="">None</option>{options}</select></label>;
  }

  const numericOptions = numeric.map((index) => <option key={index} value={index}>{dataset.columns[index]}</option>);
  const columns = dataset.columns.map((name, index) => <option key={name} value={index}>{name}</option>);
  const commentary = ai.data?.id === report?.id ? ai.data?.result : undefined;

  return <details className="dashboard-upload-file">
    <summary>Advanced analytics</summary>
    <p>Analyze the currently filtered rows. Select a date field for time-based analysis and a group field to investigate contributors.</p>
    {numeric.length > 0 ? <>
      <fieldset className="sql-fields">
        <legend>Analysis settings</legend>
        <label className="form-label">Analysis measure<select aria-label="Analysis measure" className="form-control"
          value={currentMeasure} onChange={(event) => select({ ...selection, measure: Number(event.target.value) })}>{numericOptions}</select></label>
        {field("Analysis date", "date", columns)}
        {field("Correlation field", "compare", numericOptions)}
        {field("Investigate by group", "group", columns)}
        <label className="form-label">Forecast months<select aria-label="Forecast months" className="form-control"
          value={selection.horizon ?? 3} onChange={(event) => select({ ...selection, horizon: Number(event.target.value) })}>
          {[1, 3, 6, 12].map((months) => <option key={months}>{months}</option>)}
        </select></label>
      </fieldset>
      <button type="button" className="primary-action" onClick={run}>Run analysis</button>
    </> : <p>Use a dataset with a numeric field to run an analysis.</p>}
    {history.length > 0 && <label className="form-label">Analysis history<select aria-label="Analysis history" className="form-control"
      value={selectedHistory} onChange={(event) => { selectHistory(event.target.value); ai.reset(); }}>
      <option value="">Current analysis</option>
      {history.map(({ id, createdAt, measure }) => <option key={id} value={id}>{measure} · {new Date(createdAt).toLocaleString()}</option>)}
    </select></label>}
    {error && <p role="alert">{error}</p>}
    {report && <section className="sql-catalog" aria-label="Analysis results">
      <h3>Results for {report.measure}</h3>
      <p>{report.filter ? `Filter at run time: ${report.filter}` : "All dashboard rows"}</p>
      <dl>{report.evidence.map(({ id, label, detail }) => <div key={id}>
        <dt><strong>{label}</strong> <small>[{id}]</small></dt><dd>{detail}</dd>
      </div>)}</dl>
      {report.limitations.length > 0 && <>
        <h3>Uncertainty and limitations</h3>
        <ul>{report.limitations.map((item, index) => <li key={index}>{item}</li>)}</ul>
      </>}
      <div className="dashboard-actions">
        {onSave && !history.some(({ id }) => id === report.id) && <button type="button" className="dashboard-secondary"
          onClick={() => onSave([report, ...history].slice(0, 10))}>Keep analysis in dashboard history</button>}
        <button type="button" className="dashboard-secondary" disabled={ai.isPending || !report.evidence.length}
          onClick={() => ai.mutate(report)}>{ai.isPending ? "Generating insights…" : "Ask local AI for insights"}</button>
      </div>
      {ai.error && <p role="alert">{ai.error.message}</p>}
      {commentary && (["insights", "recommendations"] as const).map((kind) => <section key={kind}>
        <h3>{kind === "insights" ? "AI insights" : "AI recommendations to review"}</h3>
        {commentary[kind].length ? <ul>{commentary[kind].map(({ text, evidenceIds }, index) =>
          <li key={index}>{text} <small>[{evidenceIds.join(", ")}]</small></li>)}</ul> : <p>No evidence-backed suggestions were returned.</p>}
      </section>)}
    </section>}
  </details>;
}
