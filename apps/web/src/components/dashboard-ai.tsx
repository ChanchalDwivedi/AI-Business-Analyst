"use client";

import { useState, type FormEvent } from "react";
import { useMutation } from "@tanstack/react-query";
import {
  API_PREFIX, dashboardAiProposalSchema, type DashboardChartSpec,
} from "@ai-business-analyst/shared";
import { requestJson } from "@/lib/api-client";
import { isRestrictedDashboardQuestion, privateChatReply, safeChatReply } from "@/lib/dashboard-chat-privacy";

export function DashboardAi({ columns, numeric, charts, onApply }: {
  columns: string[];
  numeric: number[];
  charts: DashboardChartSpec[];
  onApply: (charts: DashboardChartSpec[]) => void;
}) {
  const [prompt, setPrompt] = useState("");
  const [applied, setApplied] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [applyError, setApplyError] = useState("");
  const chartSignature = JSON.stringify(charts);
  const assistant = useMutation({
    mutationFn: async (input: string) => {
      const proposal = await requestJson(`${API_PREFIX}/dashboard-ai`, dashboardAiProposalSchema, undefined, {
        method: "POST", timeoutMs: 50_000,
        body: { prompt: input, charts, columns: numeric.map((index) => ({ index, name: columns[index] })) },
      });
      if (proposal.charts.some(({ measure }) => !numeric.includes(measure))) {
        throw new Error("The chart assistant proposed a measure outside this dataset.");
      }
      return { ...proposal, message: safeChatReply(proposal.message), prompt: input, chartSignature };
    },
  });
  const proposal = assistant.data;
  const stale = proposal && proposal.chartSignature !== chartSignature;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!prompt.trim() || assistant.isPending || !numeric.length) return;
    setApplied(false);
    setApplyError("");
    const restricted = isRestrictedDashboardQuestion(prompt, columns);
    setBlocked(restricted);
    if (restricted) {
      assistant.reset();
      return;
    }
    assistant.mutate(prompt.trim(), { onSuccess: () => setPrompt("") });
  }

  return <div className="dashboard-assistant dashboard-chat-tool">
      <p className="dashboard-chat-bubble" data-role="assistant">Which charts should I add, remove, or rearrange?</p>
      {!numeric.length && <p>Add a dataset with a numeric column to use the assistant.</p>}
      <form onSubmit={submit}>
        <label className="form-label">
          Message
          <textarea className="form-control" value={prompt} maxLength={1000} rows={2}
            onChange={(event) => setPrompt(event.target.value)}
            placeholder="Add a bar chart for Amount" disabled={assistant.isPending || !numeric.length} />
        </label>
        <button className="dashboard-secondary" type="submit" disabled={assistant.isPending || !prompt.trim() || !numeric.length}>
          {assistant.isPending ? "Generating suggestion…" : "Send message"}
        </button>
      </form>
      {blocked && <p role="alert">{privateChatReply}</p>}
      {applyError && <p role="alert">{applyError}</p>}
      {assistant.error && <p className="feedback" data-tone="error" role="alert">{safeChatReply(assistant.error.message)}</p>}
      {proposal && <div className="dashboard-ai-reply">
        <p className="dashboard-chat-bubble" data-role="user"><strong>You</strong> {proposal.prompt}</p>
        <p className="dashboard-chat-bubble" data-role="assistant" role="status"><strong>Assistant</strong> {proposal.message}</p>
        {!applied && proposal.message !== privateChatReply && (stale ? <p>The charts changed. Send a new message to update the suggestion.</p> : <>
          {proposal.charts.length > 0 && <ol>{proposal.charts.map(({ kind, measure }, index) =>
            <li key={index}>{kind === "line" ? "Line" : "Bar"} · {columns[measure]}</li>)}</ol>}
          <div className="dashboard-actions">
            <button className="primary-action" type="button" onClick={() => {
              try {
                onApply(proposal.charts);
                setApplyError("");
                setApplied(true);
              } catch (reason) {
                setApplyError(reason instanceof Error ? safeChatReply(reason.message) : "The suggested charts could not be applied.");
              }
            }}>Apply chart changes</button>
            <button className="dashboard-secondary" type="button" onClick={() => assistant.reset()}>Dismiss suggestion</button>
          </div>
        </>)}
        {applied && <p role="status">Chart changes applied.</p>}
      </div>}
  </div>;
}
