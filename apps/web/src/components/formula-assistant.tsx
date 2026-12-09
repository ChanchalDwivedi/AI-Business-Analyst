"use client";

import { useState } from "react";
import { z } from "zod";
import { API_PREFIX } from "@ai-business-analyst/shared";
import { requestJson } from "@/lib/api-client";
import { useLocale } from "@/lib/locale";

const suggestionSchema = z.object({ suggestion: z.string().min(1), explanation: z.string().min(1) });

export function FormulaAssistant({ columns, onUse }: { columns: string[]; onUse: (formula: string) => void }) {
  const { t } = useLocale();
  const [prompt, setPrompt] = useState("");
  const [answer, setAnswer] = useState<z.infer<typeof suggestionSchema>>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function suggest(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setError(""); setAnswer(undefined);
    try {
      const result = await requestJson(`${API_PREFIX}/analyst/assist`, suggestionSchema, undefined, {
        method: "POST", body: { kind: "formula", prompt, columns }, timeoutMs: 30_000,
      });
      setAnswer(result);
    } catch (reason) { setError(reason instanceof Error ? reason.message : t("errorGeneric")); }
    finally { setBusy(false); }
  }
  return <details className="formula-assistant">
    <summary>{t("assistTitle")}</summary>
    <p>{t("formulaHelp")}</p>
    <form onSubmit={(event) => void suggest(event)}>
      <label className="form-label">{t("assistPrompt")}<textarea className="form-control" rows={2} maxLength={500} required value={prompt} onChange={(event) => setPrompt(event.target.value)} /></label>
      <button className="dashboard-secondary" disabled={busy || !prompt.trim()}>{busy ? t("thinking") : t("getSuggestion")}</button>
    </form>
    {error && <p role="alert">{error}</p>}
    {answer && <div className="formula-assistant-answer"><p><strong>{t("explanation")}:</strong> {answer.explanation}</p><code>{answer.suggestion}</code>
      <button className="dashboard-secondary" type="button" onClick={() => onUse(answer.suggestion)}>{t("useSuggestion")}</button></div>}
  </details>;
}
