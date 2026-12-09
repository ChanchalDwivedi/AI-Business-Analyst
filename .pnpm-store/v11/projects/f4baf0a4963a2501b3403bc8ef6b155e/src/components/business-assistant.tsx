"use client";

import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { z } from "zod";
import { API_PREFIX } from "@ai-business-analyst/shared";
import { buildBusinessEvidence, type BusinessSource } from "@/lib/business-evidence";
import { requestJson } from "@/lib/api-client";
import { useBrowserReady } from "@/lib/use-browser-ready";
import styles from "./data-workflows.module.css";

type Evidence = ReturnType<typeof buildBusinessEvidence>;
type Turn = { question: string; answer: string; citations: Evidence };
type Recognition = {
  lang: string;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
  start(): void;
  abort(): void;
};
type VoiceBrowser = Window & { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
const answerSchema = z.strictObject({ answer: z.string().min(1).max(2400), evidenceIds: z.array(z.string()).max(40) });

type AssistantSources = {
  sources: BusinessSource[];
  getSources?: () => Promise<BusinessSource[]>;
};

export function BusinessAssistant({
  sourceControls, title = "Business analyst assistant", conversationKey, ...sources
}: AssistantSources & {
  sourceControls?: ReactNode;
  title?: string;
  conversationKey?: string;
}) {
  const headingId = useId();
  return <details className={`dashboard-upload-file dashboard-assistant ${styles.disclosure}`}>
    <summary id={headingId}>{title}</summary>
    <div className={styles.detailsBody} role="region" aria-labelledby={headingId}>
      <p>Ask about your data, KPIs, trends, charts, or business performance. Answers use calculated evidence. Voice recognition uses your browser’s speech service.</p>
      {sourceControls}
      <AssistantConversation key={conversationKey} {...sources} />
    </div>
  </details>;
}

function AssistantConversation({ sources, getSources }: AssistantSources) {
  const [question, setQuestion] = useState("");
  const [history, setHistory] = useState<Turn[]>([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [listening, setListening] = useState(false);
  const ready = useBrowserReady();
  const browser = ready ? window as VoiceBrowser : undefined;
  const voice = { listen: Boolean(browser?.SpeechRecognition || browser?.webkitSpeechRecognition),
    speak: Boolean(browser?.speechSynthesis && typeof SpeechSynthesisUtterance !== "undefined") };
  const recognition = useRef<Recognition | null>(null);
  useEffect(() => {
    return () => {
      if (recognition.current) {
        recognition.current.onend = null;
        recognition.current.onerror = null;
        recognition.current.onresult = null;
        recognition.current.abort();
      }
      window.speechSynthesis?.cancel();
    };
  }, []);

  async function ask(event: FormEvent) {
    event.preventDefault();
    const input = question.trim();
    if (pending || !input) return;
    setError("");
    setPending(true);
    try {
      const available = getSources ? await getSources() : sources;
      if (!available.length) throw new Error("Select at least one dataset first.");
      const evidence = buildBusinessEvidence(available, [input, ...history.slice(-2).map((turn) => turn.question)].join(" "));
      const prior = history.slice(-3).flatMap(({ question, answer }) => [
        { role: "user", text: question }, { role: "assistant", text: answer.slice(0, 1000) },
      ]);
      const response = await requestJson(`${API_PREFIX}/business-assistant`, answerSchema, undefined, {
        method: "POST", timeoutMs: 50000, body: { question: input, evidence, history: prior },
      });
      const citations = evidence.filter(({ id }) => response.evidenceIds.includes(id));
      setHistory((turns) => [...turns, { question: input, answer: response.answer, citations }].slice(-15));
      setQuestion("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The assistant could not answer this question.");
    } finally { setPending(false); }
  }

  function listen() {
    if (listening) {
      recognition.current?.abort();
      setListening(false);
      return;
    }
    const browser = window as VoiceBrowser;
    const Recognizer = browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
    if (!Recognizer) return;
    setError("");
    try {
      const session = new Recognizer();
      recognition.current = session;
      session.lang = navigator.language;
      session.onresult = (event) => {
        const transcript = event.results[0]?.[0]?.transcript;
        if (transcript) setQuestion((previous) => `${previous} ${transcript}`.trim().slice(0, 1000));
      };
      session.onend = () => setListening(false);
      session.onerror = () => {
        setListening(false);
        setError("Voice input is unavailable. Check microphone permissions or type your question.");
      };
      session.start();
      setListening(true);
    } catch {
      setError("Voice input could not start. Type your question instead.");
    }
  }

  return <>
      {history.length > 0 && <ol className={styles.conversation} aria-label="Business conversation">{history.map((turn, index) => <li key={index}>
        <p><strong>You</strong> {turn.question}</p>
        <p><strong>Assistant</strong> {turn.answer}</p>
        {turn.citations.length > 0 && <details><summary>Evidence ({turn.citations.length})</summary>
          <ul>{turn.citations.map(({ id, label, detail }) => <li key={id}><strong>[{id}] {label}</strong> {detail}</li>)}</ul>
        </details>}
        {voice.speak && <button className="dashboard-secondary" type="button" onClick={() => {
          window.speechSynthesis.cancel();
          window.speechSynthesis.speak(new SpeechSynthesisUtterance(turn.answer));
        }}>Read answer aloud</button>}
      </li>)}</ol>}
      <div className={styles.editor} role="group" aria-label="Ask about your data">
        <label className="form-label">Business question<textarea className="form-control" maxLength={1000} rows={2}
          value={question} onChange={(event) => setQuestion(event.target.value)} /></label>
        <div className="dashboard-actions">
          <button type="button" className="primary-action" disabled={pending || listening || !question.trim()}
            onClick={(event) => void ask(event)}>{pending ? "Analyzing evidence…" : "Ask business assistant"}</button>
          {voice.listen && <button type="button" className="dashboard-secondary" disabled={pending} onClick={listen}>
            {listening ? "Stop listening" : "Use microphone"}</button>}
          {voice.speak && <button type="button" className="dashboard-secondary" onClick={() => window.speechSynthesis.cancel()}>Stop speech</button>}
        </div>
        {!voice.listen && <p>Type your question to use the assistant in this browser.</p>}
      </div>
      {error && <p role="alert">{error}</p>}
  </>;
}
