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
  const [feedback, setFeedback] = useState<{ text: string; error?: boolean }>();
  const [busy, setBusy] = useState(false);
  async function open(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setFeedback(undefined);
    try {
      const data = await requestJson(`${API_PREFIX}/dashboards/shared/${encodeURIComponent(token)}/access`, accessSchema, undefined, { method: "POST", body: { password: password || undefined } });
      setResult(data); setDraft(data.draft);
    } catch (reason) {
      setFeedback({ text: reason instanceof Error ? reason.message : "This share link is unavailable.", error: true });
    }
    finally { setBusy(false); }
  }
  if (!result) return (
    <form onSubmit={open} className="content-panel shared-dashboard-access" aria-busy={busy}>
      <p>This link may require an account or password.</p>
      <label className="form-label">Share password
        <input className="form-control" name="share-password" autoComplete="off" type="password"
          disabled={busy} value={password} onChange={(event) => setPassword(event.target.value)} />
      </label>
      {feedback && <p className="feedback" data-tone="error" role="alert">{feedback.text}</p>}
      <button type="submit" className="primary-action" disabled={busy}>
        {busy ? "Opening…" : "Open shared dashboard"}
      </button>
    </form>
  );
  const current = draft ?? result.draft;
  async function save() {
    if (!draft || !result || result.permission !== "editor") return;
    setBusy(true);
    setFeedback(undefined);
    try {
      await requestJson(`${API_PREFIX}/dashboards/shared/${encodeURIComponent(token)}/save`, z.object({ saved: z.literal(true), updatedAt: z.string() }), undefined,
        { method: "POST", body: { password: password || undefined, draft } });
      setFeedback({ text: "Changes saved." });
    } catch (reason) {
      setFeedback({ text: reason instanceof Error ? reason.message : "Changes could not be saved.", error: true });
    }
    finally { setBusy(false); }
  }
  const editable = result.permission === "editor";
  const { dataset } = current;

  function editCell(rowIndex: number, columnIndex: number, value: string) {
    const rows = dataset.rows.slice();
    rows[rowIndex] = rows[rowIndex].slice();
    rows[rowIndex][columnIndex] = value;
    setDraft({ ...current, dataset: { ...dataset, rows } });
  }

  return (
    <section className="live-dashboard shared-dashboard" data-dashboard-theme={current.theme} aria-busy={busy}>
      <div className="live-dashboard-content">
        <header className="live-dashboard-header">
          <div>
            <h2>{dataset.name}</h2>
            <p>{editable ? "Editor access" : "Read-only shared view"} · {current.theme} theme · {dataset.rows.length} rows</p>
          </div>
          {editable && <button type="button" className="primary-action" disabled={busy} onClick={() => void save()}>
            {busy ? "Saving…" : "Save changes"}
          </button>}
        </header>
        {feedback && <p className="feedback" data-tone={feedback.error ? "error" : "success"}
          role={feedback.error ? "alert" : "status"}>{feedback.text}</p>}
        <div className="live-dashboard-data">
          <div className="table-scroll" tabIndex={0} role="region" aria-label="Shared dataset rows">
            <table>
              <caption>Showing {Math.min(100, dataset.rows.length)} of {dataset.rows.length} rows</caption>
              <thead><tr>{dataset.columns.map((column) => <th key={column} scope="col">{column}</th>)}</tr></thead>
              <tbody>{dataset.rows.slice(0, 100).map((row, index) => (
                <tr key={index}>{row.map((cell, cellIndex) => (
                  <td key={cellIndex}>{editable ? (
                    <input aria-label={`${dataset.columns[cellIndex]} row ${index + 1}`} className="form-control" disabled={busy}
                      value={cell} onChange={(event) => editCell(index, cellIndex, event.target.value)} />
                  ) : cell}</td>
                ))}</tr>
              ))}</tbody>
            </table>
          </div>
        </div>
      </div>
    </section>
  );
}
