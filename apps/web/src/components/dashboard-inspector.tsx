"use client";

import { useId, useRef, useState, type ReactNode } from "react";
import { X } from "lucide-react";

export function DashboardInspector({ panel, title, label = title, shortLabel, icon, children }: {
  panel: "chat" | "layout"; title: string; label?: string; shortLabel?: string; icon: ReactNode; children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();

  return <>
    <button className={panel === "chat" ? "primary-action dashboard-chat-trigger" : "dashboard-secondary"}
      aria-label={title} aria-haspopup="dialog" aria-controls={id} type="button" onClick={() => dialog.current?.showModal()}>
      {icon}<span className={shortLabel ? "dashboard-toolbar-label" : undefined}>{label}</span>
      {shortLabel && <span className="dashboard-toolbar-short" aria-hidden="true">{shortLabel}</span>}
    </button>
    <dialog ref={dialog} id={id} className="dashboard-inspector" data-panel={panel} aria-labelledby={`${id}-title`}>
      <header className="dashboard-inspector-header">
        <div>{icon}<h2 id={`${id}-title`}>{title}</h2></div>
        <button type="button" className="icon-button" aria-label={`Close ${title.toLowerCase()}`} onClick={() => dialog.current?.close()}>
          <X size={20} aria-hidden="true" />
        </button>
      </header>
      <div className="dashboard-inspector-body">{children}</div>
    </dialog>
  </>;
}

export function DashboardChatModes({ questions, edits, charts, analytics }: {
  questions: ReactNode; edits?: ReactNode; charts?: ReactNode; analytics: ReactNode;
}) {
  const [selected, select] = useState("questions");
  const id = useId();
  const modes = [
    { key: "questions", label: "Ask about data", content: questions },
    { key: "edits", label: "Dashboard edits", content: edits },
    { key: "charts", label: "AI chart assistant", content: charts },
    { key: "analytics", label: "Advanced analytics", content: analytics },
  ].filter(({ content }) => content != null);
  const active = modes.some(({ key }) => key === selected) ? selected : "questions";
  return <div className="dashboard-chat-panel">
    <p className="dashboard-chat-note">Ask about dashboard summaries or propose a change. Keep personal details and credentials out of messages.</p>
    <div className="dashboard-chat-modes" role="group" aria-label="Chat tools">
      {modes.map(({ key, label }) => <button className="dashboard-secondary" key={key} type="button" aria-pressed={key === active}
        aria-controls={`${id}-${key}`} onClick={() => select(key)}>{label}</button>)}
    </div>
    {modes.map(({ key, label, content }) => <section key={key} id={`${id}-${key}`} aria-label={label} hidden={key !== active}>
      {content}
    </section>)}
  </div>;
}
