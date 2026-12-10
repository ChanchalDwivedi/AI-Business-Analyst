"use client";

import { useState, type FormEvent } from "react";
import { useMutation } from "@tanstack/react-query";
import { API_PREFIX, dashboardChatProposalSchema, type ChatMessage, type DashboardChartSpec, type DashboardChatProposal } from "@ai-business-analyst/shared";
import { requestJson } from "@/lib/api-client";
import { isPrivateChatText, isPrivateField, isRestrictedDashboardQuestion, privateChatReply, safeChatReply } from "@/lib/dashboard-chat-privacy";

type Context = {
  columns: string[]; numeric: number[]; charts: DashboardChartSpec[]; kpis: string[];
  pages: string[]; layout: "grid" | "stack";
};

export function DashboardChat({ context, revision, history, onHistory, onApply, onUndo, onRedo, canUndo, canRedo }: {
  context: Context; revision: string; history: ChatMessage[]; onHistory: (messages: ChatMessage[]) => void;
  onApply: (proposal: DashboardChatProposal) => void; onUndo: () => void; onRedo: () => void;
  canUndo: boolean; canRedo: boolean;
}) {
  const [prompt, setPrompt] = useState("");
  const [decision, setDecision] = useState("");
  const [error, setError] = useState("");
  const safeHistory = history.filter(({ role, text }) => !isPrivateChatText(text) && (role === "user" || safeChatReply(text) === text));
  const assistant = useMutation({
    mutationFn: async (text: string) => {
      const privateIndexes = new Set(context.columns.flatMap((name, index) => isPrivateField(name) ? [index] : []));
      const privateLabel = (name: string | null | undefined) => Boolean(name && (isPrivateField(name) || safeChatReply(name) !== name));
      const proposal = await requestJson(`${API_PREFIX}/dashboard-chat`, dashboardChatProposalSchema, undefined, {
        method: "POST", timeoutMs: 50000, body: {
          ...context,
          columns: context.columns.map((name, index) => privateIndexes.has(index) ? `Restricted field ${index + 1}` : name),
          numeric: context.numeric.filter((index) => !privateIndexes.has(index)),
          charts: context.charts.map((chart) => ({
            ...chart, description: undefined,
            title: privateLabel(chart.title) ? undefined : chart.title,
            page: privateLabel(chart.page) ? undefined : chart.page,
          })),
          kpis: context.kpis.filter((name) => !privateLabel(name)),
          pages: context.pages.filter((name) => !privateLabel(name)),
          prompt: text, history: safeHistory.slice(-8),
        },
      });
      const explicitlyRequested = (value: string | null | undefined) =>
        value == null || text.toLowerCase().includes(value.toLowerCase());
      const operations = proposal.operations.map((operation) => {
        if ((operation.kind === "add" || operation.kind === "edit") && !explicitlyRequested(operation.chart.title)) {
          return { ...operation, chart: { ...operation.chart, title: undefined } };
        }
        return operation;
      });
      const unsafe = operations.some((operation) => {
        switch (operation.kind) {
          case "add":
          case "edit": {
            const { chart } = operation;
            return privateIndexes.has(chart.measure) || (chart.x != null && privateIndexes.has(chart.x))
              || [chart.title, chart.page].some(privateLabel);
          }
          case "kpi": return [operation.name, operation.label].some(privateLabel) || !explicitlyRequested(operation.label);
          case "filter": return privateIndexes.has(operation.column)
            || operation.values.some((value) => isPrivateChatText(value) || !text.toLowerCase().includes(value.toLowerCase()));
          default: return false;
        }
      });
      const message = operations.length
        ? "Here are the dashboard edits for you to review."
        : "No dashboard edits were proposed. Try naming the chart or KPI and the change you want.";
      return { revision, proposal: unsafe ? { message: privateChatReply, operations: [] } : { message, operations } };
    },
    onSuccess: ({ proposal }, text) => {
      onHistory([...safeHistory, { role: "user", text }, { role: "assistant", text: proposal.message }].slice(-30) as ChatMessage[]);
      setPrompt("");
    },
  });
  const result = assistant.data;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!prompt.trim() || assistant.isPending) return;
    setDecision("");
    setError("");
    if (isRestrictedDashboardQuestion(prompt, context.columns)) {
      assistant.reset();
      setError(privateChatReply);
      return;
    }
    assistant.mutate(prompt.trim());
  }

  function describe(operation: DashboardChatProposal["operations"][number]) {
    switch (operation.kind) {
      case "add":
      case "edit": {
        const { chart } = operation;
        return `${operation.kind === "add" ? "Add chart" : `Edit chart ${operation.index + 1}`} · ${chart.title ?? chart.kind} · ${chart.kind} using ${context.columns[chart.measure]}${chart.x != null ? ` by ${context.columns[chart.x]}` : ""}${chart.page != null ? ` on ${chart.page}` : ""}`;
      }
      case "remove": return `Remove chart ${operation.index + 1}`;
      case "kpi": return `KPI ${operation.name}${operation.label != null ? ` → ${operation.label}` : operation.label === null ? " → default label" : ""}${operation.hidden === undefined ? "" : operation.hidden ? " · hide" : " · show"}`;
      case "filter": return `Filter ${context.columns[operation.column]} · ${operation.values.join(", ")}`;
      case "layout": return `Arrange charts in ${operation.layout === "grid" ? "a grid" : "one column"}`;
    }
  }

  return <div className="dashboard-assistant dashboard-chat-tool">
      {safeHistory.length === 0 && <p className="dashboard-chat-bubble" data-role="assistant">What would you like to change? I can suggest chart, KPI, filter, or layout edits for you to review.</p>}
      {safeHistory.length > 0 && <ol className="dashboard-chat-transcript" aria-label="Chat history" aria-live="polite">{safeHistory.map(({ role, text }, index) =>
        <li className="dashboard-chat-bubble" data-role={role} key={index}><strong>{role === "user" ? "You" : "Assistant"}</strong> {text}</li>)}</ol>}
      <form onSubmit={submit}>
        <label className="form-label">Dashboard message<textarea className="form-control" rows={2} maxLength={1000}
          value={prompt} placeholder="Rename the first chart to Monthly sales" disabled={assistant.isPending}
          onChange={(event) => setPrompt(event.target.value)} /></label>
        <button type="submit" className="primary-action" disabled={assistant.isPending || !prompt.trim()}>
          {assistant.isPending ? "Preparing proposal…" : "Send dashboard message"}</button>
      </form>
      {assistant.error && <p role="alert">{safeChatReply(assistant.error.message)}</p>}
      {error && <p role="alert">{error}</p>}
      {decision && <p role="status">{decision}</p>}
      {result && !decision && result.proposal.operations.length > 0 && <section aria-label="Proposed dashboard changes">
        <h3>Proposed changes</h3>
        <ol>{result.proposal.operations.map((operation, index) => <li key={index}>{describe(operation)}</li>)}</ol>
        {result.revision !== revision && <p>The dashboard changed after this request. Send a new message to refresh the proposal.</p>}
        <div className="dashboard-actions">
          <button className="primary-action" type="button" disabled={result.revision !== revision} onClick={() => {
            setError("");
            try { onApply(result.proposal); setDecision("Dashboard changes applied."); }
            catch (reason) { setError(reason instanceof Error ? reason.message : "The changes could not be applied."); }
          }}>Apply dashboard changes</button>
          <button className="dashboard-secondary" type="button" onClick={() => setDecision("Dashboard changes rejected.")}>Reject proposal</button>
        </div>
      </section>}
      <div className="dashboard-actions">
        <button type="button" className="dashboard-secondary" disabled={!canUndo} onClick={onUndo}>Undo dashboard edit</button>
        <button type="button" className="dashboard-secondary" disabled={!canRedo} onClick={onRedo}>Redo dashboard edit</button>
      </div>
  </div>;
}
