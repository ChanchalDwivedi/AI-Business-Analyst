"use client";

import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { z } from "zod";
import { API_PREFIX } from "@ai-business-analyst/shared";
import { buildBusinessEvidence, type BusinessSource } from "@/lib/business-evidence";
import { requestJson } from "@/lib/api-client";
import { useBrowserReady } from "@/lib/use-browser-ready";
import { dashboardChatSummary, dashboardCommitmentReply, dashboardSummaryEvidence, isDashboardCommitmentRequest, isRestrictedDashboardQuestion, privateChatReply, safeChatReply } from "@/lib/dashboard-chat-privacy";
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
  dashboardNumeric?: number[];
};

export function BusinessAssistant({
  sourceControls, title = "Business analyst assistant", conversationKey, ...sources
}: AssistantSources & {
  sourceControls?: ReactNode;
  title?: string;
  conversationKey?: string;
}) {
  const headingId = useId();
  if (sources.dashboardNumeric) return <AssistantConversation key={conversationKey} {...sources} />;
  return <details className={`dashboard-upload-file dashboard-assistant ${styles.disclosure}`}>
    <summary id={headingId}>{title}</summary>
    <div className={styles.detailsBody} role="region" aria-labelledby={headingId}>
      <p>Ask about your data, KPIs, trends, charts, or business performance. Answers use calculated evidence. Voice recognition uses your browser’s speech service.</p>
      {sourceControls}
      <AssistantConversation key={conversationKey} {...sources} />
    </div>
  </details>;
}

function AssistantConversation({ sources, getSources, dashboardNumeric }: AssistantSources) {
  const [question, setQuestion] = useState("");
  const [history, setHistory] = useState<Turn[]>([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [listening, setListening] = useState(false);
  const [speakingTurn, setSpeakingTurn] = useState<Turn | null>(null);
  const ready = useBrowserReady();
  const browser = ready && !dashboardNumeric ? window as VoiceBrowser : undefined;
  const voice = { listen: Boolean(browser?.SpeechRecognition || browser?.webkitSpeechRecognition),
    speak: Boolean(browser?.speechSynthesis && typeof SpeechSynthesisUtterance !== "undefined") };
  const recognition = useRef<Recognition | null>(null);
  const speech = useRef<SpeechSynthesisUtterance | null>(null);
  useEffect(() => {
    return () => {
      if (recognition.current) {
        recognition.current.onend = null;
        recognition.current.onerror = null;
        recognition.current.onresult = null;
        recognition.current.abort();
      }
      if (speech.current) {
        speech.current.onend = null;
        speech.current.onerror = null;
        speech.current = null;
      }
      window.speechSynthesis?.cancel();
    };
  }, []);

  function stopSpeech() {
    if (speech.current) {
      speech.current.onend = null;
      speech.current.onerror = null;
      speech.current = null;
    }
    window.speechSynthesis?.cancel();
    setSpeakingTurn(null);
  }

  function speakAnswer(turn: Turn) {
    stopSpeech();
    const utterance = new SpeechSynthesisUtterance(turn.answer);
    utterance.onend = () => {
      if (speech.current !== utterance) return;
      speech.current = null;
      setSpeakingTurn(null);
    };
    utterance.onerror = () => {
      if (speech.current !== utterance) return;
      speech.current = null;
      setSpeakingTurn(null);
      setError("Speech could not be played. Try again or read the answer on screen.");
    };
    speech.current = utterance;
    setSpeakingTurn(turn);
    window.speechSynthesis.speak(utterance);
  }

  async function ask(event: FormEvent) {
    event.preventDefault();
    const input = question.trim();
    if (pending || !input) return;
    setError("");
    if (dashboardNumeric && isRestrictedDashboardQuestion(input, sources[0]?.dataset.columns ?? [])) {
      setError(isDashboardCommitmentRequest(input) ? dashboardCommitmentReply : privateChatReply);
      return;
    }
    setPending(true);
    try {
      const available = getSources ? await getSources() : sources;
      if (!available.length) throw new Error("Select at least one dataset first.");
      const query = [input, ...history.slice(-2).map((turn) => turn.question)].join(" ");
      const { dataset, rows = dataset.rows } = available[0];
      const summary = dashboardNumeric ? dashboardChatSummary(dataset, rows, dashboardNumeric, query) : undefined;
      const evidence = summary ? dashboardSummaryEvidence(summary) : buildBusinessEvidence(available, query);
      const prior = history.slice(-3).flatMap(({ question, answer }) => [
        { role: "user", text: question }, { role: "assistant", text: answer.slice(0, 1000) },
      ]);
      const endpoint = summary ? `${API_PREFIX}/business-assistant/dashboard` : `${API_PREFIX}/business-assistant`;
      const response = await requestJson(endpoint, answerSchema, undefined, {
        method: "POST", timeoutMs: 50000, body: summary
          ? { question: input, history: history.slice(-3).map((turn) => turn.question), ...summary }
          : { question: input, evidence, history: prior },
      });
      const answer = dashboardNumeric ? safeChatReply(response.answer) : response.answer;
      const citations = answer === response.answer ? evidence.filter(({ id }) => response.evidenceIds.includes(id)) : [];
      setHistory((turns) => [...turns, { question: input, answer, citations }].slice(-15));
      setQuestion("");
    } catch (reason) {
      setError(reason instanceof Error ? (dashboardNumeric ? safeChatReply(reason.message) : reason.message) : "The assistant could not answer this question.");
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
      {dashboardNumeric && !history.length && <p className="dashboard-chat-bubble" data-role="assistant">What would you like to know about this dashboard?</p>}
      {history.length > 0 && <ol className={`${styles.conversation} ${dashboardNumeric ? "dashboard-chat-transcript" : ""}`} aria-label="Business conversation" aria-live="polite">{history.map((turn, index) => <li key={index}>
        <p className="dashboard-chat-bubble" data-role="user"><strong>You</strong> {turn.question}</p>
        <p className="dashboard-chat-bubble" data-role="assistant"><strong>Assistant</strong> {turn.answer}</p>
        {turn.citations.length > 0 && <details><summary>Evidence ({turn.citations.length})</summary>
          <ul>{turn.citations.map(({ id, label, detail }) => <li key={id}><strong>[{id}] {label}</strong> {detail}</li>)}</ul>
        </details>}
        {voice.speak && <button className="dashboard-secondary" type="button" aria-pressed={speakingTurn === turn}
          onClick={() => speakAnswer(turn)}>{speakingTurn === turn ? "Reading answer…" : "Read answer aloud"}</button>}
      </li>)}</ol>}
      <form className={styles.editor} aria-label="Ask about your data" aria-busy={pending} onSubmit={(event) => void ask(event)}>
        <label className="form-label">Business question<textarea className="form-control" maxLength={1000} rows={2}
          placeholder={dashboardNumeric ? "What’s the total revenue?" : undefined}
          value={question} onChange={(event) => setQuestion(event.target.value)} /></label>
        <div className="dashboard-actions">
          <button type="submit" className="primary-action" disabled={pending || listening || !question.trim()}>
            {pending ? "Analyzing evidence…" : "Ask business assistant"}</button>
          {voice.listen && <button type="button" className="dashboard-secondary" disabled={pending} onClick={listen}>
            {listening ? "Stop listening" : "Use microphone"}</button>}
          {speakingTurn && <button type="button" className="dashboard-secondary" onClick={stopSpeech}>Stop speech</button>}
        </div>
        {!dashboardNumeric && !voice.listen && <p>Type your question to use the assistant in this browser.</p>}
      </form>
      {error && <p role="alert">{error}</p>}
  </>;
}
