"use client";

import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { API_PREFIX } from "@ai-business-analyst/shared";
import { requestJson } from "@/lib/api-client";
import { useAccount } from "@/lib/account";
import { fetchAccountDashboard, useSavedDashboards } from "@/lib/account-dashboards";
import { useLocale } from "@/lib/locale";
import styles from "./data-workflows.module.css";

const catalogSchema = z.array(z.object({ id: z.string(), name: z.string(), columns: z.array(z.string()) }));
const queryResultSchema = z.object({ columns: z.array(z.string()), rows: z.array(z.array(z.unknown())), rowCount: z.number().int(), durationMs: z.number().int() });
const historySchema = z.array(z.object({ id: z.string(), datasetId: z.string(), datasetName: z.string(), sql: z.string(), status: z.enum(["success", "error"]), rowCount: z.number().int().nullable(), durationMs: z.number().int().nullable(), errorMessage: z.string().nullable(), createdAt: z.string() }));
const evaluationSchema = z.object({ evaluatedAt: z.string(), observedValue: z.number().nullable(), outcome: z.enum(["triggered", "clear", "error"]), message: z.string().nullable() });
const alertSchema = z.object({ id: z.string(), dashboardId: z.string(), metricName: z.string(), direction: z.enum(["above", "below"]), threshold: z.number(), target: z.number().nullable(), frequency: z.enum(["hourly", "daily", "weekly"]), enabled: z.boolean(), notifyInApp: z.boolean().default(true), notifyEmail: z.boolean().default(false), createdAt: z.string(), updatedAt: z.string(), latestEvaluation: evaluationSchema.nullable().optional() });
const alertsSchema = z.array(alertSchema);
const alertHistorySchema = z.array(evaluationSchema);
const API = `${API_PREFIX}/analyst` as const;
type Alert = z.infer<typeof alertSchema>;
type AlertAction = { kind: "save" | "evaluate" | "history" | "delete"; id?: string };
const toolViews = [
  { id: "sql-editor", label: "sqlTitle" },
  { id: "query-history", label: "queryHistory" },
  { id: "kpi-alert", label: "alertsTitle" },
] as const;

function display(value: unknown) {
  if (value == null) return "—";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

export function AnalystTools() {
  const { locale, t } = useLocale();
  const account = useAccount();
  const accountEmail = account.data?.account?.email;
  const client = useQueryClient();
  const catalog = useQuery({ queryKey: ["analyst", "catalog", account.data?.account?.email], queryFn: () => requestJson(`${API}/catalog`, catalogSchema), enabled: Boolean(account.data?.account), retry: false });
  const history = useQuery({ queryKey: ["analyst", "history", account.data?.account?.email], queryFn: () => requestJson(`${API}/history`, historySchema), enabled: Boolean(account.data?.account), retry: false });
  const alertsQuery = useQuery({
    queryKey: ["analyst", "alerts", accountEmail],
    queryFn: () => requestJson(`${API}/alerts`, alertsSchema),
    enabled: Boolean(account.data?.account),
    retry: false,
  });
  const dashboards = useSavedDashboards();
  const [view, setView] = useState<(typeof toolViews)[number]["id"]>("sql-editor");
  const editor = useRef<HTMLTextAreaElement>(null);
  const [datasetSelection, setDatasetId] = useState("");
  const datasetId = catalog.data?.find(({ id }) => id === datasetSelection)?.id ?? catalog.data?.[0]?.id ?? "";
  const [sql, setSql] = useState("SELECT * FROM dataset LIMIT 100");
  const [result, setResult] = useState<z.infer<typeof queryResultSchema>>();
  const [queryError, setQueryError] = useState("");
  const [historyError, setHistoryError] = useState("");
  const [sqlPrompt, setSqlPrompt] = useState("");
  const [sqlSuggestion, setSqlSuggestion] = useState<{ suggestion: string; explanation: string }>();
  const [sqlAssistError, setSqlAssistError] = useState("");
  const [sqlAssistBusy, setSqlAssistBusy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [dashboardSelection, setDashboardId] = useState("");
  const dashboardId = dashboardSelection
    ? dashboards.data?.find(({ id }) => id === dashboardSelection)?.id ?? ""
    : dashboards.data?.[0]?.id ?? "";
  const dashboard = useQuery({
    queryKey: ["analyst", "dashboard", account.data?.account?.email, dashboardId],
    queryFn: () => fetchAccountDashboard(dashboardId),
    enabled: Boolean(account.data?.account && dashboardId),
    retry: false,
  });
  const metrics = dashboard.data?.metrics?.kpis ?? [];
  const [metricSelection, setMetricName] = useState("");
  const metricName = metrics.find(({ name }) => name === metricSelection)?.name ?? metrics[0]?.name ?? "";
  const [direction, setDirection] = useState<"above" | "below">("above");
  const [threshold, setThreshold] = useState("");
  const [target, setTarget] = useState("");
  const [frequency, setFrequency] = useState<"hourly" | "daily" | "weekly">("daily");
  const [enabled, setEnabled] = useState(true);
  const [notifyInApp, setNotifyInApp] = useState(true);
  const [notifyEmail, setNotifyEmail] = useState(false);
  const [editing, setEditing] = useState<string>();
  const alerts = alertsQuery.data ?? [];
  const [alertHistory, setAlertHistory] = useState<z.infer<typeof alertHistorySchema>>([]);
  const [alertError, setAlertError] = useState("");
  const [alertStatus, setAlertStatus] = useState("");
  const alertsLoading = Boolean(account.data?.account && alertsQuery.isPending);
  const [alertAction, setAlertAction] = useState<AlertAction | null>(null);
  const dateTimeFormatter = useMemo(() => new Intl.DateTimeFormat(locale === "hi" ? "hi-IN" : "en-IN", {
    dateStyle: "medium", timeStyle: "short",
  }), [locale]);

  async function runQuery() {
    setBusy(true); setQueryError(""); setResult(undefined);
    try {
      const next = await requestJson(`${API}/query`, queryResultSchema, undefined, { method: "POST", body: { datasetId, sql }, timeoutMs: 30_000 });
      setResult(next);
      await client.invalidateQueries({ queryKey: ["analyst", "history"] });
    } catch (reason) {
      setQueryError(reason instanceof Error ? reason.message : t("errorGeneric"));
      await client.invalidateQueries({ queryKey: ["analyst", "history"] });
    } finally { setBusy(false); }
  }

  async function assistSql(event: React.FormEvent) {
    event.preventDefault(); setSqlAssistBusy(true); setSqlAssistError(""); setSqlSuggestion(undefined);
    try {
      setSqlSuggestion(await requestJson(`${API}/assist`, z.object({ suggestion: z.string(), explanation: z.string() }), undefined, {
        method: "POST", body: { kind: "sql", prompt: sqlPrompt, datasetId, columns: currentDataset?.columns ?? [] }, timeoutMs: 30_000,
      }));
    } catch (reason) { setSqlAssistError(reason instanceof Error ? reason.message : t("errorGeneric")); }
    finally { setSqlAssistBusy(false); }
  }

  async function refreshAlerts() {
    setAlertError("");
    const refreshed = await alertsQuery.refetch();
    if (refreshed.error) throw refreshed.error;
  }

  async function saveAlert(event: React.FormEvent) {
    event.preventDefault();
    if (alertAction) return;
    const wasEditing = Boolean(editing);
    setAlertAction({ kind: "save" });
    setAlertError("");
    setAlertStatus("");
    try {
      const body = { dashboardId, metricName, direction, threshold: Number(threshold), ...(target.trim() ? { target: Number(target) } : {}), frequency, enabled, notifyInApp, notifyEmail };
      if (!body.dashboardId || !body.metricName || !Number.isFinite(body.threshold) || (body.target !== undefined && !Number.isFinite(body.target))) throw new Error("Enter a valid dashboard, KPI, and numeric threshold.");
      await requestJson(editing ? `${API}/alerts/${editing}` : `${API}/alerts`, z.unknown(), undefined, { method: editing ? "PUT" : "POST", body });
      setEditing(undefined); setThreshold(""); setTarget(""); await refreshAlerts();
      setAlertStatus(t(wasEditing ? "alertUpdated" : "alertSaved"));
    } catch (reason) { setAlertError(reason instanceof Error ? reason.message : t("errorGeneric")); }
    finally { setAlertAction(null); }
  }

  function editAlert(alert: Alert) {
    setAlertStatus("");
    setEditing(alert.id); setDashboardId(alert.dashboardId); setMetricName(alert.metricName); setDirection(alert.direction);
    setThreshold(String(alert.threshold)); setTarget(alert.target == null ? "" : String(alert.target)); setFrequency(alert.frequency); setEnabled(alert.enabled);
    setNotifyInApp(alert.notifyInApp); setNotifyEmail(alert.notifyEmail);
  }

  async function evaluateAlert(id: string) {
    if (alertAction) return;
    setAlertAction({ kind: "evaluate", id });
    setAlertError("");
    setAlertStatus("");
    try {
      await requestJson(`${API}/alerts/${id}/evaluate`, z.unknown(), undefined, { method: "POST", body: {} });
      await refreshAlerts(); setAlertHistory(await requestJson(`${API}/alerts/${id}/history`, alertHistorySchema));
    } catch (reason) { setAlertError(reason instanceof Error ? reason.message : t("errorGeneric")); }
    finally { setAlertAction(null); }
  }

  async function viewAlertHistory(id: string) {
    if (alertAction) return;
    setAlertAction({ kind: "history", id });
    setAlertError("");
    setAlertStatus("");
    try { setAlertHistory(await requestJson(`${API}/alerts/${id}/history`, alertHistorySchema)); }
    catch (reason) { setAlertError(reason instanceof Error ? reason.message : t("errorGeneric")); }
    finally { setAlertAction(null); }
  }

  async function removeAlert(id: string) {
    if (alertAction) return;
    if (!window.confirm(locale === "hi" ? "यह अलर्ट हटाएँ?" : "Delete this alert?")) return;
    setAlertAction({ kind: "delete", id });
    setAlertError("");
    setAlertStatus("");
    try {
      await requestJson(`${API}/alerts/${id}`, z.undefined(), undefined, { method: "DELETE" });
      await refreshAlerts();
      setAlertStatus(t("alertDeleted"));
    }
    catch (reason) { setAlertError(reason instanceof Error ? reason.message : t("errorGeneric")); }
    finally { setAlertAction(null); }
  }

  function resetAlertForm() {
    setEditing(undefined);
    setDashboardId("");
    setMetricName("");
    setDirection("above");
    setThreshold("");
    setTarget("");
    setFrequency("daily");
    setEnabled(true);
    setNotifyInApp(true);
    setNotifyEmail(false);
    setAlertError("");
    setAlertStatus("");
  }

  if (account.isPending) return <p role="status">{t("checkingSession")}</p>;
  if (!account.data?.account) return <section className={`content-panel ${styles.workflow}`}>
    <h2>{t("signInTitle")}</h2>
    <p>{t("signInDescription")}</p>
    <div><Link href="/settings" className="primary-action">{t("goSettings")}</Link></div>
  </section>;
  const currentDataset = catalog.data?.find((item) => item.id === datasetId);
  const numericResults = result?.columns.map((_, index) =>
    Boolean(result.rows.length) && result.rows.every((row) => row[index] == null || typeof row[index] === "number"));

  return <div className={styles.workflow}>
    <div className={styles.toolNav} role="group" aria-label={t("analystTools")}>
      {toolViews.map(({ id, label }) => <button
        key={id}
        type="button"
        className="dashboard-secondary"
        aria-pressed={view === id}
        aria-controls={id}
        onClick={() => setView(id)}
      >{t(label)}</button>)}
    </div>
    <section id="sql-editor" className="content-panel analyst-panel" aria-labelledby="sql-editor-heading" hidden={view !== "sql-editor"}>
      <h2 id="sql-editor-heading">{t("sqlTitle")}</h2>
      {catalog.isError && <p role="alert">{catalog.error.message}</p>}
      {catalog.isPending && <p role="status">{t("loadingDatasets")}</p>}
      {catalog.isSuccess && !catalog.data.length && <p>{t("noDatasets")}{" "}<Link href="/data-upload" className="underline underline-offset-4">{t("upload")}</Link></p>}
      {catalog.data && catalog.data.length > 0 && <div className={styles.editor}>
        <label className="form-label">{t("dataset")}<select className="form-control" value={datasetId} onChange={(event) => setDatasetId(event.target.value)}>
          <option value="">{t("chooseDataset")}</option>{catalog.data.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select></label>
        {Boolean(currentDataset?.columns.length) && <details className={`w-full ${styles.columns}`}>
          <summary>{locale === "hi" ? "कॉलम" : "Dataset columns"} ({currentDataset?.columns.length})</summary>
          <p className="analyst-columns">{currentDataset?.columns.join(" · ")}</p>
        </details>}
        <label className="form-label">{t("sqlLabel")}<textarea ref={editor} className="form-control analyst-sql-input" rows={7} spellCheck={false} value={sql} onChange={(event) => setSql(event.target.value)} /></label>
        <button className="primary-action" type="button" disabled={busy || !datasetId || !sql.trim()} onClick={() => void runQuery()}>{busy ? t("runningQuery") : t("runQuery")}</button>
        <details className="formula-assistant w-full"><summary>{t("aiSqlTitle")}</summary><p>{t("sqlHelp")}</p>
          <form onSubmit={(event) => void assistSql(event)}><label className="form-label">{t("assistPrompt")}<textarea className="form-control" rows={2} maxLength={500} required value={sqlPrompt} onChange={(event) => setSqlPrompt(event.target.value)} /></label>
            <button className="dashboard-secondary" disabled={sqlAssistBusy || !datasetId || !sqlPrompt.trim()}>{sqlAssistBusy ? t("thinking") : t("getSuggestion")}</button></form>
          {sqlAssistError && <p role="alert">{sqlAssistError}</p>}{sqlSuggestion && <div className="formula-assistant-answer"><p><strong>{t("explanation")}:</strong> {sqlSuggestion.explanation}</p><code>{sqlSuggestion.suggestion}</code>
            <button className="dashboard-secondary" type="button" onClick={() => {
              setSql(sqlSuggestion.suggestion);
              editor.current?.focus();
            }}>{t("insertQuery")}</button></div>}
        </details>
      </div>}
      {queryError && <p role="alert">{queryError}</p>}
      {result && <div className="analyst-results">
        <div className={styles.resultsHeader}>
          <h3 id="analyst-results-heading">{t("queryResults")}</h3>
          <p role="status">{result.rowCount} {t("rows")} · {result.durationMs} {t("ms")}</p>
        </div>
        <div className="analyst-table-scroll" role="region" tabIndex={0} aria-labelledby="analyst-results-heading">
          <table>
            <thead><tr>{result.columns.map((column, index) => <th scope="col" className={`${styles.resultCell} ${numericResults?.[index] ? styles.numeric : ""}`} key={index}>{column}</th>)}</tr></thead>
            <tbody>{result.rows.map((row, rowIndex) => <tr key={rowIndex}>{row.map((cell, index) => <td className={`${styles.resultCell} ${numericResults?.[index] ? styles.numeric : ""}`} key={index}>{display(cell)}</td>)}</tr>)}</tbody>
          </table>
        </div>
      </div>}
    </section>

    <section id="query-history" className="content-panel analyst-panel" aria-labelledby="query-history-heading" hidden={view !== "query-history"}>
      <div className="analyst-section-heading"><h2 id="query-history-heading">{t("queryHistory")}</h2>
        {!!history.data?.length && <button className="dashboard-secondary" type="button" onClick={async () => {
          if (!window.confirm(t("clearConfirm"))) return;
          setHistoryError("");
          try {
            await requestJson(`${API}/history`, z.undefined(), undefined, { method: "DELETE" });
            await client.invalidateQueries({ queryKey: ["analyst", "history"] });
          } catch (reason) {
            setHistoryError(reason instanceof Error ? reason.message : t("errorGeneric"));
          }
        }}>{t("clearHistory")}</button>}
      </div>
      {(history.error || historyError) && <p role="alert">{historyError || history.error?.message}</p>}
      {history.data?.length ? <ul className="analyst-history">{history.data.map((item) => <li className={styles.historyItem} key={item.id}>
        <div><strong>{item.datasetName}</strong><p>{item.status} · {item.rowCount ?? 0} {t("rows")} · {item.durationMs ?? 0} {t("ms")} · {dateTimeFormatter.format(new Date(item.createdAt))}</p>
          <code>{item.sql}</code>{item.errorMessage && <p role="alert">{item.errorMessage}</p>}</div>
        <button className="dashboard-secondary" type="button" onClick={() => {
          setDatasetId(item.datasetId);
          setSql(item.sql);
          setResult(undefined);
          setQueryError("");
          setView("sql-editor");
          requestAnimationFrame(() => editor.current?.focus());
        }}>{t("useQuery")}</button>
      </li>)}</ul> : history.isSuccess && <p>{t("noHistory")}</p>}
    </section>

    <section id="kpi-alert" className="content-panel analyst-panel" aria-labelledby="kpi-alert-heading" aria-busy={Boolean(alertAction) || alertsLoading} hidden={view !== "kpi-alert"}>
      <h2 id="kpi-alert-heading">{t("alertsTitle")}</h2>
      <form className={`analyst-form ${styles.alertForm}`} onSubmit={(event) => void saveAlert(event)}>
        <label className="form-label">{t("dashboard")}<select className="form-control" value={dashboardId} disabled={Boolean(alertAction)} onChange={(event) => setDashboardId(event.target.value)}>
          <option value="">{t("chooseDashboard")}</option>{dashboards.data?.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select></label>
        <label className="form-label">{t("metric")}<select className="form-control" value={metricName} disabled={Boolean(alertAction)} onChange={(event) => setMetricName(event.target.value)}>
          <option value="">{t("chooseMetric")}</option>{metrics.map((metric) => <option key={metric.name} value={metric.name}>{metric.name}</option>)}
        </select></label>
        <label className="form-label">{t("direction")}<select className="form-control" value={direction} disabled={Boolean(alertAction)} onChange={(event) => setDirection(event.target.value === "below" ? "below" : "above")}><option value="above">{t("above")}</option><option value="below">{t("below")}</option></select></label>
        <label className="form-label">{t("threshold")}<input className="form-control" type="number" step="any" required disabled={Boolean(alertAction)} value={threshold} onChange={(event) => setThreshold(event.target.value)} /></label>
        <label className="form-label">{t("target")}<input className="form-control" type="number" step="any" disabled={Boolean(alertAction)} value={target} onChange={(event) => setTarget(event.target.value)} /></label>
        <label className="form-label">{t("frequency")}<select className="form-control" value={frequency} disabled={Boolean(alertAction)} onChange={(event) => setFrequency(event.target.value as typeof frequency)}><option value="hourly">{t("hourly")}</option><option value="daily">{t("daily")}</option><option value="weekly">{t("weekly")}</option></select></label>
        {!metrics.length && dashboardId && <p className={styles.alertOptions}>{t("noMetrics")}</p>}
        <fieldset className={styles.alertOptions}>
          <legend>{locale === "hi" ? "अलर्ट विकल्प" : "Alert options"}</legend>
          <label className="analyst-checkbox"><input type="checkbox" disabled={Boolean(alertAction)} checked={enabled} onChange={(event) => setEnabled(event.target.checked)} />{t("enabled")}</label>
          <label className="analyst-checkbox"><input type="checkbox" disabled={Boolean(alertAction)} checked={notifyInApp} onChange={(event) => setNotifyInApp(event.target.checked)} />{t("notifyInApp")}</label>
          <label className="analyst-checkbox"><input type="checkbox" disabled={Boolean(alertAction)} checked={notifyEmail} onChange={(event) => setNotifyEmail(event.target.checked)} />{t("notifyEmail")}</label>
        </fieldset>
        <div className="dashboard-actions"><button className="primary-action" type="submit" disabled={Boolean(alertAction) || !dashboardId || !metricName}>{alertAction?.kind === "save" ? t(editing ? "updatingAlert" : "savingAlert") : editing ? t("updateAlert") : t("saveAlert")}</button>{editing && <button className="dashboard-secondary" type="button" disabled={Boolean(alertAction)} onClick={resetAlertForm}>{t("cancel")}</button>}</div>
      </form>
      {(alertError || alertsQuery.error || dashboards.error) && <p role="alert">{alertError || alertsQuery.error?.message || dashboards.error?.message}</p>}
      {alertStatus && <p role="status">{alertStatus}</p>}
      {alertsLoading && <p role="status">{t("loadingAlerts")}</p>}
      {alerts.length > 0 && <ul className="analyst-history">{alerts.map((alert) => <li className={styles.historyItem} key={alert.id}>
        <div><strong>{alert.metricName}</strong><p>{alert.direction === "above" ? t("above") : t("below")} {alert.threshold}{alert.target != null ? ` · ${t("target")} ${alert.target}` : ""} · {t(alert.frequency)} · {alert.enabled ? t("enabledState") : t("disabledState")} · {[alert.notifyInApp ? t("notifyInApp") : "", alert.notifyEmail ? t("notifyEmail") : ""].filter(Boolean).join(", ")}</p></div>
        <div className="dashboard-actions"><button className="dashboard-secondary" type="button" disabled={Boolean(alertAction)} onClick={() => void evaluateAlert(alert.id)}>{alertAction?.kind === "evaluate" && alertAction.id === alert.id ? t("evaluatingAlert") : t("evaluate")}</button><button className="dashboard-secondary" type="button" disabled={Boolean(alertAction)} onClick={() => void viewAlertHistory(alert.id)}>{alertAction?.kind === "history" && alertAction.id === alert.id ? t("loadingAlertHistory") : t("viewHistory")}</button><button className="dashboard-secondary" type="button" disabled={Boolean(alertAction)} onClick={() => editAlert(alert)}>{t("edit")}</button><button className="dashboard-secondary" type="button" disabled={Boolean(alertAction)} onClick={() => void removeAlert(alert.id)}>{alertAction?.kind === "delete" && alertAction.id === alert.id ? t("deletingAlert") : t("delete")}</button></div>
      </li>)}</ul>}
      {!alertsLoading && alerts.length === 0 && !alertError && !alertsQuery.error && !dashboards.error && <p>{t("noAlerts")}</p>}
      {alertHistory.length > 0 && <div className="analyst-alert-history"><h3>{t("alertHistory")}</h3>{alertHistory.map((event, index) => <p key={`${event.evaluatedAt}-${index}`}>{dateTimeFormatter.format(new Date(event.evaluatedAt))} · {event.observedValue ?? "—"} · {t(event.outcome)}{event.message ? ` · ${event.message}` : ""}</p>)}</div>}
    </section>
  </div>;
}
