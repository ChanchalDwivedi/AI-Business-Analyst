"use client";

import { clientId } from "@/lib/client-id";
import { useState, type ReactNode } from "react";
import { useMutation } from "@tanstack/react-query";
import { z } from "zod";
import { API_PREFIX, analysisRunSchema, type AnalysisRun, type Dataset } from "@ai-business-analyst/shared";
import { analyzeDataset, type AnalyticsOptions } from "@/lib/advanced-analytics";
import { profileDataset } from "@/lib/dataset-profile";
import { requestJson } from "@/lib/api-client";
import { dashboardChatSummary, isPrivateChatText, isPrivateField, isRestrictedDashboardQuestion, privateChatReply, safeChatReply } from "@/lib/dashboard-chat-privacy";

const insightSchema = z.object({ answer: z.string().max(1000), evidenceIds: z.array(z.string()).max(12) });
type Settings = AnalysisRun["settings"];

export function AdvancedAnalytics({ dataset, rows, numeric, measure, filter, history, onSave }: {
  dataset: Dataset; rows: string[][]; numeric: number[]; measure: number; filter: string;
  history: AnalysisRun[]; onSave?: (next: AnalysisRun[]) => void;
}) {
  const [selection, select] = useState<Partial<Settings>>({});
  const [question, setQuestion] = useState("");
  const [request, setRequest] = useState("");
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
      result: await requestJson(`${API_PREFIX}/business-assistant/dashboard`, insightSchema, undefined, {
        method: "POST", timeoutMs: 50_000, body: {
          question: `Give a summary with the total, average and count for ${run.measure}.`, history: [],
          ...dashboardChatSummary(dataset, rows, [run.settings.measure], run.measure),
        },
      }),
    }),
  });

  function run(overrides: Partial<AnalyticsOptions> = {}) {
    setError("");
    selectHistory("");
    setDraft(undefined);
    ai.reset();
    if (currentMeasure === undefined) return;
    try {
      const settings = {
        measure: currentMeasure, horizon: selection.horizon ?? 3,
        date: allowed(selection.date), compare: allowed(selection.compare), group: allowed(selection.group),
        ...overrides,
      };
      const result = analyzeDataset(dataset, rows, settings);
      setDraft(analysisRunSchema.parse({
        id: clientId(), createdAt: new Date().toISOString(), measure: dataset.columns[settings.measure],
        filter, settings, ...result,
      }));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The analysis could not be calculated.");
    }
  }

  function analyzeMessage() {
    const input = question.trim();
    if (!input) return;
    if (isRestrictedDashboardQuestion(input, dataset.columns)) {
      setError(privateChatReply);
      return;
    }
    const text = input.toLowerCase();
    const mentioned = numeric.filter((index) => !isPrivateField(dataset.columns[index]) && text.includes(dataset.columns[index].toLowerCase()));
    if (mentioned.length === 0) {
      setError("Include the name of a numeric field, for example “Forecast Revenue for 3 months.”");
      return;
    }
    const wantsTrend = /\b(?:trend|forecast|monthly|month)\b/.test(text);
    const date = wantsTrend ? profileDataset(dataset).fields.findIndex(({ kind }) => kind === "date" || kind === "datetime") : -1;
    if (wantsTrend && date < 0) {
      setError("Add a date field to run a trend or forecast.");
      return;
    }
    const months = Number(text.match(/\b(1|3|6|12)\s+months?\b/)?.[1]);
    const overrides = { measure: mentioned[0], compare: mentioned[1], date: date >= 0 ? date : undefined,
      horizon: months || selection.horizon || 3 };
    select((previous) => ({ ...previous, ...overrides }));
    setRequest(input);
    setQuestion("");
    run(overrides);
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

  return <div className="dashboard-chat-tool">
    <p className="dashboard-chat-bubble" data-role="assistant">Choose a measure to analyze. Add a date field for a trend and forecast, or select a group to investigate contributors.</p>
    {numeric.length > 0 ? <>
      {request && <p className="dashboard-chat-bubble" data-role="user"><strong>You</strong>{request}</p>}
      <form className="dashboard-chat-composer" onSubmit={(event) => { event.preventDefault(); analyzeMessage(); }}>
        <label className="form-label">Analysis message<input className="form-control" value={question} maxLength={1000}
          onChange={(event) => setQuestion(event.target.value)} placeholder="Forecast Revenue for 6 months" /></label>
        <button type="submit" className="primary-action" disabled={!question.trim()}>Send analysis message</button>
      </form>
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
      <button type="button" className="dashboard-secondary" onClick={() => { setRequest(""); run(); }}>Run analysis</button>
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
      <dl>{report.evidence.filter(({ label, detail }) => !isPrivateChatText(label) && !isPrivateChatText(detail)).map(({ id, label, detail }) => <div key={id}>
        <dt><strong>{label}</strong> <small>[{id}]</small></dt><dd>{detail}</dd>
      </div>)}</dl>
      {report.limitations.length > 0 && <>
        <h3>Uncertainty and limitations</h3>
        <ul>{report.limitations.map((item, index) => <li key={index}>{item}</li>)}</ul>
      </>}
      <div className="dashboard-actions">
        {onSave && !history.some(({ id }) => id === report.id) && <button type="button" className="dashboard-secondary"
          onClick={() => onSave([report, ...history].slice(0, 10))}>Keep analysis in dashboard history</button>}
        {!selectedHistory && <button type="button" className="dashboard-secondary"
          disabled={ai.isPending || isPrivateField(report.measure)}
          onClick={() => ai.mutate(report)}>{ai.isPending ? "Generating insights…" : "Ask local AI for insights"}</button>}
      </div>
      {ai.error && <p role="alert">{safeChatReply(ai.error.message)}</p>}
      {commentary && <section aria-label="AI summary">
        <h3>AI summary</h3>
        <p>{safeChatReply(commentary.answer)}</p>
      </section>}
    </section>}
  </div>;
}
