"use client";

import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { createReport, createSchedule, deleteSchedule, loadReports, loadSchedules, previewReport, reportRequestSchema, type ReportRequest } from "@/lib/reports";
import { listDatasets, openDataset } from "@/lib/imports";
import { buildBusinessEvidence } from "@/lib/business-evidence";
import { useLocale } from "@/lib/locale";
import { useAccount } from "@/lib/account";
import { ActionLink } from "./ui/action-link";

const types = ["executive", "performance", "kpi", "trend", "anomaly", "forecast", "custom"] as const;
type Document = Awaited<ReturnType<typeof previewReport>>;
type EvidenceItem = ReportRequest["evidence"][number];

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;",
  })[character]!);
}

function chartDomain(values: number[]) {
  const minimum = Math.min(0, ...values);
  const maximum = Math.max(0, ...values);
  return { minimum, maximum: maximum === minimum ? minimum + 1 : maximum };
}

function ReportChart({ chart }: { chart: Document["charts"][number] }) {
  const { locale } = useLocale();
  const format = new Intl.NumberFormat(locale);
  const width = 640;
  const height = 240;
  const left = 42;
  const right = 18;
  const top = 18;
  const bottom = 34;
  const plotWidth = width - left - right;
  const plotHeight = height - top - bottom;
  const { minimum, maximum } = chartDomain(chart.values);
  const y = (value: number) => top + ((maximum - value) / (maximum - minimum)) * plotHeight;
  const zeroY = y(0);
  const step = plotWidth / Math.max(chart.values.length, 1);
  const linePoints = chart.values.map((value, index) => `${left + step * (index + 0.5)},${y(value)}`).join(" ");
  const titleId = `report-chart-${chart.id.replace(/[^A-Za-z0-9_-]/g, "-")}`;
  return <figure className="report-chart" aria-labelledby={titleId}>
    <figcaption id={titleId}>{chart.title}</figcaption>
    <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-labelledby={titleId}>
      <line x1={left} x2={width - right} y1={zeroY} y2={zeroY} stroke="currentColor" opacity=".45" />
      {chart.kind === "bar" ? chart.values.map((value, index) => {
        const barWidth = Math.max(2, step * 0.62);
        const valueY = y(value);
        return <rect key={`${chart.id}-${index}`} x={left + step * index + (step - barWidth) / 2}
          y={Math.min(zeroY, valueY)} width={barWidth} height={Math.max(1, Math.abs(zeroY - valueY))}
          fill="var(--primary-action, #3569a8)"><title>{`${chart.labels[index]}: ${value}`}</title></rect>;
      }) : <>
        <polyline points={linePoints} fill="none" stroke="var(--primary-action, #3569a8)" strokeWidth="3" />
        {chart.values.map((value, index) => <circle key={`${chart.id}-${index}`} cx={left + step * (index + 0.5)} cy={y(value)} r="4" fill="var(--primary-action, #3569a8)"><title>{`${chart.labels[index]}: ${value}`}</title></circle>)}
      </>}
      {chart.labels.map((label, index) => <text key={`${chart.id}-label-${index}`} x={left + step * (index + 0.5)} y={height - 8}
        textAnchor="middle" fontSize="10">{label.length > 14 ? `${label.slice(0, 13)}…` : label}</text>)}
    </svg>
    <details className="report-disclosure">
      <summary>{locale === "hi" ? "चार्ट का डेटा" : "Chart data"}</summary>
      <table className="report-chart-values data-table"><caption>{chart.title} · {chart.kind === "bar" ? "bar" : "line"} data</caption>
      <thead><tr><th scope="col">Category</th><th scope="col">Value</th></tr></thead>
      <tbody>{chart.labels.map((label, index) => <tr key={`${chart.id}-row-${index}`}><th scope="row">{label}</th><td>{format.format(chart.values[index])}</td></tr>)}</tbody>
      </table>
    </details>
  </figure>;
}

function artifactsHtml(document: Document) {
  const charts = document.charts.map((chart) => {
    const width = 640, height = 240, left = 42, right = 18, top = 18, bottom = 34;
    const plotWidth = width - left - right, plotHeight = height - top - bottom;
    const { minimum, maximum } = chartDomain(chart.values);
    const y = (value: number) => top + ((maximum - value) / (maximum - minimum)) * plotHeight;
    const zeroY = y(0), step = plotWidth / Math.max(chart.values.length, 1);
    const marks = chart.kind === "bar"
      ? chart.values.map((value, index) => { const barWidth = Math.max(2, step * 0.62), valueY = y(value); return `<rect x="${left + step * index + (step - barWidth) / 2}" y="${Math.min(zeroY, valueY)}" width="${barWidth}" height="${Math.max(1, Math.abs(zeroY - valueY))}" fill="#3569a8"><title>${escapeHtml(chart.labels[index])}: ${value}</title></rect>`; }).join("")
      : `<polyline points="${chart.values.map((value, index) => `${left + step * (index + 0.5)},${y(value)}`).join(" ")}" fill="none" stroke="#3569a8" stroke-width="3"/>${chart.values.map((value, index) => `<circle cx="${left + step * (index + 0.5)}" cy="${y(value)}" r="4" fill="#3569a8"><title>${escapeHtml(chart.labels[index])}: ${value}</title></circle>`).join("")}`;
    const labels = chart.labels.map((label, index) => `<text x="${left + step * (index + 0.5)}" y="${height - 8}" text-anchor="middle" font-size="10">${escapeHtml(label.length > 14 ? `${label.slice(0, 13)}…` : label)}</text>`).join("");
    const rows = chart.labels.map((label, index) => `<tr><th>${escapeHtml(label)}</th><td>${chart.values[index]}</td></tr>`).join("");
    return `<section><h2>${escapeHtml(chart.title)}</h2><svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeHtml(chart.title)}"><line x1="${left}" x2="${width - right}" y1="${zeroY}" y2="${zeroY}" stroke="#555"/>${marks}${labels}</svg><table><caption>${escapeHtml(chart.title)} values</caption><thead><tr><th>Category</th><th>Value</th></tr></thead><tbody>${rows}</tbody></table></section>`;
  }).join("");
  const tables = document.tables.map((table) => `<section><h2>${escapeHtml(table.title)}</h2><table><caption>${escapeHtml(table.title)}</caption><thead><tr>${table.columns.map((column) => `<th>${escapeHtml(column)}</th>`).join("")}</tr></thead><tbody>${table.rows.map((row) => `<tr>${row.map((value) => `<td>${escapeHtml(value == null ? "—" : String(value))}</td>`).join("")}</tr>`).join("")}</tbody></table></section>`).join("");
  return `${charts}${tables}`;
}

export function ReportsWorkspace() {
  const account = useAccount();
  return <ReportsWorkspaceForm
    key={account.data?.account?.email ?? "signed-out"}
    accountEmail={account.data?.account?.email}
    accountPending={account.isPending}
    accountError={account.isError ? account.error : undefined}
  />;
}

function ReportsWorkspaceForm({ accountEmail, accountPending, accountError }: {
  accountEmail?: string;
  accountPending: boolean;
  accountError?: Error;
}) {
  const { t, locale } = useLocale();
  const datasetsQuery = useQuery({
    queryKey: ["account", "datasets", accountEmail],
    queryFn: ({ signal }) => listDatasets(signal),
    enabled: Boolean(accountEmail),
    retry: false,
  });
  const historyQuery = useQuery({
    queryKey: ["account", "reports", accountEmail],
    queryFn: () => loadReports(),
    enabled: Boolean(accountEmail),
    retry: false,
  });
  const schedulesQuery = useQuery({
    queryKey: ["account", "report-schedules", accountEmail],
    queryFn: () => loadSchedules(),
    enabled: Boolean(accountEmail),
    retry: false,
  });
  const history = historyQuery.data?.reports ?? [];
  const schedules = schedulesQuery.data?.schedules ?? [];
  const datasets = datasetsQuery.data ?? [];
  const [type, setType] = useState<(typeof types)[number]>("executive");
  const [title, setTitle] = useState("");
  const [rawEvidence, setRawEvidence] = useState("");
  const [datasetId, setDatasetId] = useState("");
  const [loadingDatasets, setLoadingDatasets] = useState(false);
  const [rawLimits, setRawLimits] = useState("Forecasts depend on the selected history window.");
  const [rawInsights, setRawInsights] = useState("");
  const [sectionIds, setSectionIds] = useState("");
  const [scheduleEnabled, setScheduleEnabled] = useState(false);
  const [recipients, setRecipients] = useState("");
  const [frequency, setFrequency] = useState<"daily" | "weekly" | "monthly">("weekly");
  const [document, setDocument] = useState<Document>();
  const previewHeading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (document) previewHeading.current?.focus();
  }, [document]);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  async function refresh() {
    await Promise.all([historyQuery.refetch(), schedulesQuery.refetch()]);
  }

  async function loadEvidenceFromDataset(id: string) {
    setDatasetId(id);
    setError("");
    setStatus("");
    setRawEvidence("");
    if (!id) return;
    setLoadingDatasets(true);
    setError("");
    try {
      const dataset = await openDataset(id);
      const evidence = buildBusinessEvidence([{ dataset }], "summary performance trend total average count");
      setRawEvidence(JSON.stringify(evidence.slice(0, 24)));
      if (!evidence.length) setError("This dataset has no supported numeric or time based findings.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The saved dataset could not be read.");
    } finally { setLoadingDatasets(false); }
  }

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
    return reportRequestSchema.parse({ type, title: title || undefined, ...(datasetId ? { sourceDatasetIds: [datasetId] } : {}), evidence, limitations,
      sectionIds: sectionIds.trim() ? sectionIds.split(",").map((id) => id.trim()).filter(Boolean) : undefined, commentary });
  }

  async function run(action: "preview" | "save") {
    if (!accountEmail) {
      setError(t("noReportHistory"));
      return;
    }
    if (!datasetId || !rawEvidence) {
      setError(t("reportEvidenceHelp"));
      return;
    }
    setBusy(true); setError(""); setStatus("");
    try {
      const input = request();
      if (action === "preview") { setDocument(await previewReport(input)); setStatus("Report preview generated."); }
      else {
        const addressList = recipients.split(",").map((email) => email.trim()).filter(Boolean);
        if (scheduleEnabled && (!addressList.length || addressList.some((email) => !z.string().email().safeParse(email).success))) {
          throw new Error("Enter one or more valid email addresses, separated by commas.");
        }
        const result = await createReport(input); setDocument(result.report); setStatus(`Report ${result.status}.`); await refresh();
        if (scheduleEnabled) {
          try {
            await createSchedule({ ...input, recipients: addressList, frequency });
            setStatus(`Report saved and scheduled ${frequency}. Delivery runs through configured SMTP.`);
            await refresh();
          } catch (reason) {
            setStatus("Report saved, but the email schedule could not be created.");
            setError(reason instanceof Error ? reason.message : t("errorGeneric"));
          }
        }
      }
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Report generation failed."); }
    finally { setBusy(false); }
  }

  function download(format: "pdf" | "html") {
    if (!document) return;
    const printable = `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(document.title)}</title><style>body{font:16px/1.5 system-ui;max-width:850px;margin:40px auto;padding:0 20px}section{margin:28px 0}svg{width:100%;max-height:300px}table{border-collapse:collapse;width:100%;margin:12px 0}td,th{border:1px solid #ddd;padding:.45rem;text-align:left}</style></head><body><h1>${escapeHtml(document.title)}</h1>${document.sections.map((section) => `<section><h2>${escapeHtml(section.title)}</h2>${section.body ? `<p>${escapeHtml(section.body)}</p>` : ""}${section.items.length ? `<ul>${section.items.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>` : ""}</section>`).join("")}${artifactsHtml(document)}<p>Generated ${escapeHtml(document.createdAt)}</p></body></html>`;
    if (format === "html") {
      const link = URL.createObjectURL(new Blob([printable], { type: "text/html" })); const anchor = window.document.createElement("a");
      anchor.href = link; anchor.download = "analytical-report.html";
      window.document.body.append(anchor); anchor.click(); anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(link), 1000);
    } else {
      const popup = window.open("", "_blank");
      if (!popup) { setError("Allow the report preview window to print to PDF."); return; }
      popup.opener = null;
      popup.document.write(printable); popup.document.close(); popup.focus(); popup.print();
    }
  }

  async function exportSaved(id: string, format: "pdf" | "html") {
    try {
      const response = await fetch(`/api/v1/reports/${encodeURIComponent(id)}/export/${format}`, { credentials: "same-origin" });
      if (!response.ok) throw new Error("Could not download the report. Sign in and try again.");
      const blob = await response.blob();
      const link = URL.createObjectURL(blob);
      const anchor = window.document.createElement("a");
      anchor.href = link;
      anchor.download = `report-${id}.${format}`;
      window.document.body.append(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(link), 1000);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not download the report. Sign in and try again.");
    }
  }

  const date = (value: string) => new Date(value).toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" });
  return <div className="reports-workspace">
    <section className="report-panel report-create" aria-labelledby="create-report-heading">
      <header>
        <h2 id="create-report-heading">{t("createReport")}</h2>
        <p>{t("reportEvidenceHelp")}</p>
      </header>
      {accountPending && <p role="status">{t("checkingSession")}</p>}
      {accountError && <p className="feedback" data-tone="error" role="alert">{accountError.message}</p>}
      {!accountEmail && !accountPending && !accountError && <div className="report-account-prompt">
        <p>{t("noReportHistory")}</p>
        <ActionLink href="/settings">{t("goSettings")}</ActionLink>
      </div>}
      <label className="form-label">{t("dataset")}
        <select className="form-control" value={datasetId} disabled={loadingDatasets || datasetsQuery.isPending || !accountEmail}
          onChange={(event) => void loadEvidenceFromDataset(event.target.value)}>
          <option value="">{t("chooseSavedDataset")}</option>
          {datasets.map(({ id, name, row_count }) => <option value={id} key={id}>{name} · {row_count} rows</option>)}
        </select>
      </label>
      {datasetsQuery.isPending && accountEmail && <p role="status">{t("loadingDatasets")}</p>}
      {datasetsQuery.error && <p className="feedback" data-tone="error" role="alert">{datasetsQuery.error.message}</p>}
      {datasetsQuery.data?.length === 0 && <p>{t("noSavedDatasets")} <ActionLink href="/data-upload">{t("dataUploadTitle")}</ActionLink></p>}
      {loadingDatasets && <p role="status">{t("calculatingFindings")}</p>}
      <div className="report-fields">
        <label className="form-label">{t("reportType")}
          <select className="form-control" value={type} onChange={(event) => setType(event.target.value as typeof type)}>
            {types.map((item) => <option key={item} value={item}>{t(item)}</option>)}
          </select>
        </label>
        <label className="form-label">{t("title")}
          <input className="form-control" value={title} onChange={(event) => setTitle(event.target.value)} placeholder={t("optionalReportTitle")} />
        </label>
      </div>

      <details className="report-disclosure">
        <summary>{t("reviewFindings")}</summary>
        <label className="form-label">{t("evidence")}<textarea className="form-control" rows={7} value={rawEvidence} readOnly /></label>
      </details>
      <details className="report-disclosure">
        <summary>{locale === "hi" ? "रिपोर्ट विकल्प" : "Report options"}</summary>
        <div className="report-options">
          <label className="form-label">{t("uncertaintyLimits")}
            <textarea className="form-control" rows={2} value={rawLimits} onChange={(event) => setRawLimits(event.target.value)} />
          </label>
          <label className="form-label">{t("customSections")}
            <input className="form-control" value={sectionIds} onChange={(event) => setSectionIds(event.target.value)} placeholder={t("allFindingsPlaceholder")} />
          </label>
          <label className="form-label">{t("aiCommentary")}
            <textarea className="form-control" rows={5} value={rawInsights} onChange={(event) => setRawInsights(event.target.value)}
              aria-describedby="report-commentary-help" placeholder={'{"insights":[{"text":"…","evidenceIds":["revenue_total"]}],"recommendations":[]}'}/>
          </label>
          <p id="report-commentary-help">{t("reportCommentaryHelp")}</p>
        </div>
      </details>

      <label className="report-checkbox">
        <input type="checkbox" checked={scheduleEnabled} onChange={(event) => setScheduleEnabled(event.target.checked)} />
        {t("scheduleEmail")}
      </label>
      {scheduleEnabled && <div className="report-fields">
        <label className="form-label">{t("recipients")}
          <input className="form-control" type="email" multiple name="recipients" autoComplete="email" required
            value={recipients} onChange={(event) => setRecipients(event.target.value)} placeholder="analyst@example.com" />
        </label>
        <label className="form-label">{t("frequency")}
          <select className="form-control" value={frequency} onChange={(event) => setFrequency(event.target.value as typeof frequency)}>
            <option value="daily">{t("daily")}</option>
            <option value="weekly">{t("weekly")}</option>
            <option value="monthly">{t("monthly")}</option>
          </select>
        </label>
      </div>}
      {error && <p className="feedback" data-tone="error" role="alert">{error}</p>}
      {status && <p className="feedback" data-tone="success" role="status">{status}</p>}
      <div className="dashboard-actions">
        <button type="button" className="dashboard-secondary" disabled={busy || loadingDatasets || !accountEmail || !datasetId || !rawEvidence} onClick={() => void run("preview")}>{t("previewReport")}</button>
        <button type="button" className="primary-action" disabled={busy || loadingDatasets || !accountEmail || !datasetId || !rawEvidence} onClick={() => void run("save")}>{busy ? t("generating") : t("generateSave")}</button>
      </div>
    </section>

    {document && <section className="report-panel report-preview" aria-label={t("reportPreview")}>
      <header className="report-row">
        <div>
          <h2 ref={previewHeading} tabIndex={-1}>{document.title}</h2>
          <p>{t("preview")} · {t(document.reportType)} · {date(document.createdAt)}</p>
        </div>
        <div className="dashboard-actions">
          <button type="button" className="dashboard-secondary" onClick={() => download("pdf")}>{t("printPdf")}</button>
          <button type="button" className="dashboard-secondary" onClick={() => download("html")}>{t("downloadHtml")}</button>
        </div>
      </header>
      {document.sections.map((section) => <section key={section.title}>
        <h3>{section.title}</h3>
        {section.body && <p>{section.body}</p>}
        {section.items.length > 0 && <ul className="report-findings">{section.items.map((item, index) => <li key={index}>{item}</li>)}</ul>}
      </section>)}
      {document.charts.length > 0 && <section className="report-options">
        <h3>{locale === "hi" ? "चार्ट" : "Charts"}</h3>
        {document.charts.map((chart) => <ReportChart key={chart.id} chart={chart} />)}
      </section>}
      {document.tables.length > 0 && <section className="report-options">
        <h3>{locale === "hi" ? "तालिकाएँ" : "Tables"}</h3>
        {document.tables.map((table) => <section key={table.id}>
          <h4>{table.title}</h4>
          <div className="table-scroll" role="region" tabIndex={0} aria-label={table.title}>
            <table className="data-table">
              <caption className="sr-only">{table.title}</caption>
              <thead><tr>{table.columns.map((column) => <th key={column} scope="col">{column}</th>)}</tr></thead>
              <tbody>{table.rows.map((row, rowIndex) => <tr key={rowIndex}>
                {row.map((cell, index) => index === 0 ? <th scope="row" key={index}>{cell ?? "—"}</th> : <td key={index}>{cell ?? "—"}</td>)}
              </tr>)}</tbody>
            </table>
          </div>
        </section>)}
      </section>}
    </section>}

    <div className="report-library">
      <section className="report-panel" aria-labelledby="report-history-heading" aria-busy={Boolean(accountEmail && historyQuery.isPending)}>
        <h2 id="report-history-heading">{t("reportHistory")}</h2>
        {historyQuery.error && <p role="alert">{historyQuery.error.message}</p>}
        {accountEmail && historyQuery.isPending ? <p role="status">{t("loadingReportHistory")}</p> : history.length ? history.map((item) => <article className="report-row report-entry" key={item.id}>
          <div>
            <h3>{item.title}</h3>
            <p>{t(item.reportType)} · {item.status} · {date(item.createdAt)}</p>
            {item.failure && <p role="alert">{item.failure}</p>}
          </div>
          {item.status === "completed" && <div className="dashboard-actions">
            <button type="button" className="dashboard-secondary" onClick={() => {
              if (item.result === document) previewHeading.current?.focus();
              else setDocument(item.result ?? undefined);
            }}>{t("openReport")}</button>
            <button type="button" className="dashboard-secondary" onClick={() => void exportSaved(item.id, "pdf")}>PDF</button>
            <button type="button" className="dashboard-secondary" onClick={() => void exportSaved(item.id, "html")}>HTML</button>
          </div>}
        </article>) : <p>{t("noReportHistory")}</p>}
      </section>
      <section className="report-panel" aria-labelledby="report-schedules-heading" aria-busy={Boolean(accountEmail && schedulesQuery.isPending)}>
        <h2 id="report-schedules-heading">{t("scheduledDelivery")}</h2>
        {schedulesQuery.error && <p role="alert">{schedulesQuery.error.message}</p>}
        {accountEmail && schedulesQuery.isPending ? <p role="status">{t("loadingScheduledReports")}</p> : schedules.length ? schedules.map((item) => <article className="report-row report-entry" key={item.id}>
          <div>
            <h3>{item.title}</h3>
            <p>{t(item.frequency)} · {t("nextRun")} {date(item.nextRunAt)} · {item.lastStatus ?? t("notSentYet")}</p>
            <p>{t("to")}: {item.recipients.join(", ")}</p>
            {item.lastError && <p role="alert">{t("deliveryFailed")}: {item.lastError}</p>}
          </div>
          <button type="button" className="dashboard-secondary" onClick={() => {
            if (window.confirm(t("removeSchedule") + "?")) void deleteSchedule(item.id).then(refresh).catch((reason: Error) => setError(reason.message));
          }}>{t("removeSchedule")}</button>
        </article>) : <p>{t("noSchedule")}</p>}
      </section>
    </div>
  </div>;
}
