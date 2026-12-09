"use client";

import { useState } from "react";
import { dashboardDraftSchema } from "@ai-business-analyst/shared";
import { z } from "zod";
import { requestJson } from "@/lib/api-client";
import { API_PREFIX } from "@ai-business-analyst/shared";
import type { DashboardDraft } from "@ai-business-analyst/shared";

const accessSchema = z.object({ draft: dashboardDraftSchema, permission: z.enum(["viewer", "editor"]) });

export function SharedDashboard({ token }: { token: string }) {
  const [password, setPassword] = useState("");
  const [result, setResult] = useState<z.infer<typeof accessSchema>>();
  const [draft, setDraft] = useState<DashboardDraft>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function open(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setError("");
    try {
      const data = await requestJson(`${API_PREFIX}/dashboards/shared/${encodeURIComponent(token)}/access`, accessSchema, undefined, { method: "POST", body: { password: password || undefined } });
      setResult(data); setDraft(data.draft);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "This share link is unavailable."); }
    finally { setBusy(false); }
  }
  if (!result) return <form onSubmit={open} className="content-panel"><p>This link may require an account or password.</p><label className="form-label">Share password<input className="form-control" type="password" value={password} onChange={(event) => setPassword(event.target.value)} /></label><button className="primary-action" disabled={busy}>{busy ? "Opening…" : "Open shared dashboard"}</button>{error && <p role="alert">{error}</p>}</form>;
  const current = draft ?? result.draft;
  async function save() {
    if (!draft || !result || result.permission !== "editor") return;
    setBusy(true); setError("");
    try {
      await requestJson(`${API_PREFIX}/dashboards/shared/${encodeURIComponent(token)}/save`, z.object({ saved: z.literal(true), updatedAt: z.string() }), undefined,
        { method: "POST", body: { password: password || undefined, draft } });
      setError("Changes saved.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Changes could not be saved."); }
    finally { setBusy(false); }
  }
  return <section className="live-dashboard" data-dashboard-theme={current.theme}><h2>{current.dataset.name}</h2><p>{result.permission === "editor" ? "Editor access" : "Read-only shared view"} · {current.theme} theme · {current.dataset.rows.length} rows</p><div className="live-dashboard-data"><table><thead><tr>{current.dataset.columns.map((column) => <th key={column}>{column}</th>)}</tr></thead><tbody>{current.dataset.rows.slice(0, 100).map((row, index) => <tr key={index}>{row.map((cell, cellIndex) => <td key={cellIndex}>{result.permission === "editor" ? <input aria-label={`${current.dataset.columns[cellIndex]} row ${index + 1}`} className="form-control" value={cell} onChange={(event) => setDraft({ ...current, dataset: { ...current.dataset, rows: current.dataset.rows.map((record, rowIndex) => rowIndex === index ? record.map((value, columnIndex) => columnIndex === cellIndex ? event.target.value : value) : record) } })} /> : cell}</td>)}</tr>)}</tbody></table></div><p>Showing up to 100 rows in this shared preview.</p>{result.permission === "editor" && <button className="primary-action" disabled={busy} onClick={() => void save()}>{busy ? "Saving…" : "Save changes"}</button>}{error && <p role="status">{error}</p>}</section>;
}
