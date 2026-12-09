import type { ReactNode } from "react";

export function PageFrame({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <div className="page-frame">
      <div className="page-intro">
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {children}
    </div>
  );
}

export function ContentPanel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="content-panel" aria-label={title}>
      <div className="panel-content">
        <h2>{title}</h2>
        {children}
      </div>
    </section>
  );
}
