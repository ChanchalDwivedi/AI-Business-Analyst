"use client";

import { useMemo, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { z } from "zod";
import { API_PREFIX, semanticSchema, type Dataset, type DatasetSemantic } from "@ai-business-analyst/shared";
import { profileDataset } from "@/lib/dataset-profile";
import { requestJson } from "@/lib/api-client";

const domains = ["healthcare", "finance", "hr", "sales", "education", "operations", "unknown"];
const roles = ["measure", "dimension", "time", "identifier"];
const kinds = ["number", "text", "date", "datetime", "time", "boolean", "mixed", "empty"];

export function DatasetProfile({ dataset, onApply }: {
  dataset: Dataset; onApply: (semantic: DatasetSemantic) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  return <details className="dashboard-upload-file" onToggle={(event) => { if (event.currentTarget.open) setExpanded(true); }}>
    <summary>Dataset profile</summary>
    {expanded && <ProfileEditor dataset={dataset} onApply={onApply} />}
  </details>;
}

function ProfileEditor({ dataset, onApply }: {
  dataset: Dataset; onApply: (semantic: DatasetSemantic) => void;
}) {
  const profile = useMemo(() => profileDataset(dataset), [dataset]);
  const baseline = dataset.semantic ?? {
    domain: profile.domain, classification: profile.classification,
    fields: profile.fields.map(({ name, kind, role, semantic, unit }) => ({ name, kind, role, semantic, unit })),
  };
  const [edit, setEdit] = useState<{ source: Dataset; draft: DatasetSemantic }>();
  const [active, setActive] = useState(0);
  const [message, setMessage] = useState("");
  const metadata = edit?.source === dataset ? edit.draft : baseline;
  const fieldIndex = Math.min(active, metadata.fields.length - 1);
  const field = metadata.fields[fieldIndex];
  const explanation = useMutation({
    mutationFn: () => requestJson(`${API_PREFIX}/dataset-profile/explain`, z.object({ explanation: z.string() }),
      undefined, { method: "POST", timeoutMs: 50_000, body: {
        domain: metadata.domain, classification: metadata.classification, relationships: profile.relationships,
        fields: metadata.fields.map((item, index) => ({
          ...item, missing: profile.fields[index].missing, distinct: profile.fields[index].distinct,
        })),
      } }),
  });

  function change(next: DatasetSemantic) {
    setEdit({ source: dataset, draft: next });
    setMessage("");
    explanation.reset();
  }

  function updateField(key: "kind" | "role" | "semantic" | "unit", value: string) {
    change({ ...metadata, fields: metadata.fields.map((item, index) => index === fieldIndex ? { ...item, [key]: value } : item) });
  }

  function options(values: string[], selected: string) {
    return [...new Set([...values, selected])].map((value) => <option key={value} value={value}>{value}</option>);
  }

  return <>
    <p>{dataset.rows.length} rows · {dataset.columns.length} fields. Interpretations are inferred from the dataset and can be corrected.</p>
    <div className="sql-fields">
      <label className="form-label">Domain<select aria-label="Domain" className="form-control" value={metadata.domain}
        onChange={(event) => change({ ...metadata, domain: event.target.value })}>{options(domains, metadata.domain)}</select></label>
      <label className="form-label">Classification<input className="form-control" value={metadata.classification}
        maxLength={120} onChange={(event) => change({ ...metadata, classification: event.target.value })} /></label>
    </div>
    <div className="table-scroll" tabIndex={0} role="region" aria-label="Field profile">
      <table>
        <thead><tr>{["Column", "Type", "Role", "Meaning", "Unit", "Missing", "Distinct"].map((title) =>
          <th key={title} scope="col">{title}</th>)}</tr></thead>
        <tbody>{metadata.fields.map((item, index) => <tr key={item.name}>
          <th scope="row">{item.name}</th><td>{item.kind}</td><td>{item.role}</td><td>{item.semantic}</td><td>{item.unit || "—"}</td>
          <td>{profile.fields[index].missing}</td><td>{profile.fields[index].distinct}</td>
        </tr>)}</tbody>
      </table>
    </div>
    {profile.relationships.length > 0 && <section aria-label="Candidate relationships">
      <h3>Candidate relationships</h3>
      <ul>{profile.relationships.map((value, index) => <li key={index}>{value}</li>)}</ul>
    </section>}
    <fieldset className="sql-fields">
      <legend>Correct field interpretation</legend>
      <label className="form-label">Profile field<select aria-label="Profile field" className="form-control" value={fieldIndex}
        onChange={(event) => setActive(Number(event.target.value))}>{metadata.fields.map((item, index) =>
          <option key={item.name} value={index}>{item.name}</option>)}</select></label>
      <label className="form-label">Data type<select aria-label="Data type" className="form-control" value={field.kind}
        onChange={(event) => updateField("kind", event.target.value)}>{options(kinds, field.kind)}</select></label>
      <label className="form-label">Analytical role<select aria-label="Analytical role" className="form-control" value={field.role}
        onChange={(event) => updateField("role", event.target.value)}>{options(roles, field.role)}</select></label>
      <label className="form-label">Meaning<input className="form-control" value={field.semantic} maxLength={120}
        onChange={(event) => updateField("semantic", event.target.value)} /></label>
      <label className="form-label">Unit<input className="form-control" value={field.unit} maxLength={80}
        onChange={(event) => updateField("unit", event.target.value)} /></label>
    </fieldset>
    <div className="dashboard-actions">
      <button type="button" className="primary-action" onClick={() => {
        const parsed = semanticSchema.safeParse(metadata);
        if (!parsed.success) { setMessage("Check the classification and field interpretations before applying."); return; }
        onApply(parsed.data);
        setMessage("Profile applied. Save the dataset to reuse these interpretations.");
      }}>Apply dataset profile</button>
      <button type="button" className="dashboard-secondary" disabled={explanation.isPending} onClick={() => explanation.mutate()}>
        {explanation.isPending ? "Explaining…" : "Explain structure with local AI"}
      </button>
    </div>
    {message && <p role="status">{message}</p>}
    {explanation.error && <p role="alert">{explanation.error.message}</p>}
    {explanation.data && <p role="status">{explanation.data.explanation}</p>}
  </>;
}
