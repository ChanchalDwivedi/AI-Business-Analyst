"use client";

import { useEffect, useState } from "react";
import { createReport, createSchedule, deleteSchedule, loadReports, loadSchedules, previewReport, reportRequestSchema, type ReportRequest } from "@/lib/reports";

const types = ["executive", "performance", "kpi", "trend", "anomaly", "forecast", "custom"] as const;
type Document = Awaited<ReturnType<typeof previewReport>>;
type History = Awaited<ReturnType<typeof loadReports>>["reports"];
type Schedules = Awaited<ReturnType<typeof loadSchedules>>["schedules"];
type EvidenceItem = ReportRequest["evidence"][number];

export function ReportsWorkspace() {
  const [type, setType] = useState<(typeof types)[number]>("executive");
  const [title, setTitle] = useState("");
  const [rawEvidence, setRawEvidence] = useState('[{"id":"revenue_total","label":"Total revenue","detail":"$125,000 total revenue, calculated as the sum of the Revenue column across 1,240 valid rows."},{"id":"revenue_change","label":"Revenue change","detail":"Revenue increased 8.4% compared with the previous period using the same date field."}]');
  const [rawLimits, setRawLimits] = useState("Forecasts depend on the selected history window.");
  const [rawInsights, setRawInsights] = useState("");
  const [sectionIds, setSectionIds] = useState("");
  const [scheduleEnabled, setScheduleEnabled] = useState(false);
  const [recipients, setRecipients] = useState("");
  const [frequency, setFrequency] = useState<"daily" | "weekly" | "monthly">("weekly");
  const [document, setDocument] = useState<Document>();
  const [history, setHistory] = useState<History>([]);
  const [schedules, setSchedules] = useState<Schedules>([]);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  async function refresh() {
    try {
      const [reports, schedulesResult] = await Promise.all([loadReports(), loadSchedules()]);
      setHistory(reports.reports); setSchedules(schedulesResult.schedules);
    } catch (reason) { if (reason instanceof Error && !reason.message.includes("401")) setError(reason.message); }
  }
  useEffect(() => { Promise.resolve().then(() => refresh()); }, []);

  function request(): ReportRequest {
    let evidence: EvidenceItem[];
    let limitations: string[];
    let commentary: ReportRequest["commentary"];
    try { evidence = JSON.parse(rawEvidence) as EvidenceItem[]; }
    catch { throw new Error("Enter evidence as a JSON array with id, label, and detail fields."); }
    try { limitations = rawLimits.split("\n").map((line) => line.trim()).filter(Boolean); }
    catch { limitations = []; }
    if (rawInsights.trim()) {
      try { commentary = JSON.parse(rawInsights) as ReportRequest["commentary"]; }
      catch { throw new Error("AI commentary must be valid JSON with insights and recommendations arrays."); }
    }
    return reportRequestSchema.parse({ type, title: title || undefined, evidence, limitations,
      sectionIds: sectionIds.trim() ? sectionIds.split(",").map((id) => id.trim()).filter(Boolean) : undefined, commentary });
  }

  async function run(action: "preview" | "save") {
    setBusy(true); setError(""); setStatus("");
    try {
      const input = request();
      if (action === "preview") { setDocument(await previewReport(input)); setStatus("Report preview generated."); }
      else {
        const result = await createReport(input); setDocument(result.report); setStatus(`Report ${result.status}.`); await refresh();
        if (scheduleEnabled) {
          const addressList = recipients.split(",").map((email) => email.trim()).filter(Boolean);
          await createSchedule({ ...input, recipients: addressList, frequency });
          setStatus(`Report saved and scheduled ${frequency}. Delivery runs through configured SMTP.`); await refresh();
        }
      }
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Report generation failed."); }
    finally { setBusy(false); }
  }

  function download(format: "pdf" | "html") {
    if (!document) return;
    const printable = `<!doctype html><html><head><meta charset="utf-8"><title>${document.title}</title><style>body{font:16px/1.5 system-ui;max-width:850px;margin:40px auto;padding:0 20px}section{margin:28px 0}</style></head><body><h1>${document.title}</h1>${document.sections.map((section) => `<section><h2>${section.title}</h2><p>${section.body}</p><ul>${section.items.map((item) => `<li>${item}</li>`).join("")}</ul></section>`).join("")}<p>Generated ${document.createdAt}</p></body></html>`;
    if (format === "html") {
      const link = URL.createObjectURL(new Blob([printable], { type: "text/html" })); const anchor = window.document.createElement("a");
      anchor.href = link; anchor.download = "analytical-report.html"; anchor.click(); URL.revokeObjectURL(link);
    } else {
      const popup = window.open("", "_blank", "noopener,noreferrer");
      if (!popup) { setError("Allow the report preview window to print to PDF."); return; }
      popup.document.write(printable); popup.document.close(); popup.focus(); popup.print();
    }
  }

  async function exportSaved(id: string, format: "pdf" | "html") {
    const response = await fetch(`/api/v1/reports/${encodeURIComponent(id)}/export/${format}`, { credentials: "same-origin" });
    if (!response.ok) { setError("Could not download the report. Sign in and try again."); return; }
    const blob = await response.blob(); const link = URL.createObjectURL(blob); const anchor = window.document.createElement("a");
    anchor.href = link; anchor.download = `report-${id}.${format}`; anchor.click(); URL.revokeObjectURL(link);
  }

  return <div className="reports-workspace">
    <section className="sql-catalog" aria-label="Generate a report">
      <h2>Create an evidence-backed report</h2>
      <p>Provide calculated findings from your dataset or analysis. AI commentary is optional and must cite the evidence IDs below.</p>
      <div className="sql-fields">
        <label className="form-label">Report type<select className="form-control" value={type} onChange={(event) => setType(event.target.value as typeof type)}>{types.map((item) => <option key={item} value={item}>{item[0].toUpperCase() + item.slice(1)}</option>)}</select></label>
        <label className="form-label">Title<input className="form-control" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Optional report title" /></label>
      </div>
      <label className="form-label">Findings evidence (JSON)<textarea className="form-control" rows={7} value={rawEvidence} onChange={(event) => setRawEvidence(event.target.value)} /></label>
      <label className="form-label">Uncertainty and limitations (one per line)<textarea className="form-control" rows={2} value={rawLimits} onChange={(event) => setRawLimits(event.target.value)} /></label>
      <label className="form-label">Custom report sections: evidence IDs, comma separated<input className="form-control" value={sectionIds} onChange={(event) => setSectionIds(event.target.value)} placeholder="Leave empty to include all findings" /></label>
      <details><summary>Evidence-linked AI commentary (optional JSON)</summary><textarea aria-label="AI commentary" className="form-control" rows={5} value={rawInsights} onChange={(event) => setRawInsights(event.target.value)} placeholder={'{"insights":[{"text":"...","evidenceIds":["revenue_total"]}],"recommendations":[]}'}/></details>
      <div className="dashboard-actions"><button type="button" className="dashboard-secondary" disabled={busy} onClick={() => void run("preview")}>Preview report</button><button type="button" className="primary-action" disabled={busy} onClick={() => void run("save")}>{busy ? "Generating…" : "Generate and save"}</button></div>
      <label className="form-label"><span><input type="checkbox" checked={scheduleEnabled} onChange={(event) => setScheduleEnabled(event.target.checked)} /> Schedule email delivery when saving</span></label>
      {scheduleEnabled && <div className="sql-fields"><label className="form-label">Recipients (comma separated)<input className="form-control" value={recipients} onChange={(event) => setRecipients(event.target.value)} placeholder="analyst@example.com" /></label><label className="form-label">Frequency<select className="form-control" value={frequency} onChange={(event) => setFrequency(event.target.value as typeof frequency)}><option value="daily">Daily</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option></select></label></div>}
      {error && <p role="alert">{error}</p>}{status && <p role="status">{status}</p>}
    </section>
    {document && <section className="sql-catalog" aria-label="Report preview"><h2>{document.title}</h2><p>Preview · {document.reportType} · {new Date(document.createdAt).toLocaleString()}</p>{document.sections.map((section) => <section key={section.title}><h3>{section.title}</h3>{section.body && <p>{section.body}</p>}{section.items.length > 0 && <ul>{section.items.map((item, index) => <li key={index}>{item}</li>)}</ul>}</section>)}<div className="dashboard-actions"><button className="dashboard-secondary" onClick={() => download("pdf")}>Print / Save PDF</button><button className="dashboard-secondary" onClick={() => download("html")}>Download HTML</button></div></section>}
    <section className="sql-catalog" aria-label="Report history"><h2>Report history</h2>{history.length ? history.map((item) => <article key={item.id}><h3>{item.title}</h3><p>{item.reportType} · {item.status} · {new Date(item.createdAt).toLocaleString()}</p>{item.failure && <p role="alert">{item.failure}</p>}{item.status === "completed" && <div className="dashboard-actions"><button className="dashboard-secondary" onClick={() => { setDocument(item.result ?? undefined); window.scrollTo({ top: 0, behavior: "smooth" }); }}>Open report</button><button className="dashboard-secondary" onClick={() => void exportSaved(item.id, "pdf")}>PDF</button><button className="dashboard-secondary" onClick={() => void exportSaved(item.id, "html")}>HTML</button></div>}</article>) : <p>Sign in and generate a report to build report history.</p>}</section>
    <section className="sql-catalog" aria-label="Scheduled reports"><h2>Scheduled delivery</h2>{schedules.length ? schedules.map((item) => <article key={item.id}><h3>{item.title}</h3><p>{item.frequency} · next run {new Date(item.nextRunAt).toLocaleString()} · {item.lastStatus ?? "not sent yet"}</p><p>To: {item.recipients.join(", ")}</p>{item.lastError && <p role="alert">Delivery failed: {item.lastError}</p>}<button className="dashboard-secondary" onClick={() => void deleteSchedule(item.id).then(refresh).catch((reason: Error) => setError(reason.message))}>Remove schedule</button></article>) : <p>No scheduled reports.</p>}</section>
  </div>;
}
