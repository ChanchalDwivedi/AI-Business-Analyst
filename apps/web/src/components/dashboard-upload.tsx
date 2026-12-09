"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { FileUp } from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { DashboardTheme, Dataset } from "@ai-business-analyst/shared";
import { DashboardThemePicker } from "./dashboard-theme-picker";
import { numericColumns, readDashboardTheme, rememberActiveDraft, rememberDashboardTheme } from "@/lib/dashboards";
import { useBrowserReady } from "@/lib/use-browser-ready";
import { sessionKey, useAccount } from "@/lib/account";
import type { SessionState } from "@ai-business-analyst/shared";
import { fileExtensions, importFile, listDatasets, openDataset, removeDataset, saveDataset, type ImportResult } from "@/lib/imports";

type Entry = {
  id: string;
  name: string;
  file?: File;
  owner?: string;
  datasetIds?: Map<string, string>;
  sheet?: string;
  result?: ImportResult;
  progress?: number;
  error?: string;
};

function DatasetPreview({ dataset }: { dataset: Dataset }) {
  const numeric = new Set(numericColumns(dataset));
  const types = dataset.columns.map((_, index) => {
    if (numeric.has(index)) return "Number";
    const values = dataset.rows.map((row) => row[index].trim()).filter(Boolean);
    if (!values.length) return "Empty";
    if (values.every((value) => /^(true|false)$/i.test(value))) return "Boolean";
    if (values.every((value) => /^\d{4}-\d{2}-\d{2}$/.test(value)
      && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value)) return "Date";
    return "Text";
  });
  return <div className="table-scroll" role="region" aria-label="Dataset preview" tabIndex={0}>
    <table>
      <caption>First {Math.min(10, dataset.rows.length)} of {dataset.rows.length} rows · {dataset.columns.length} columns</caption>
      <thead><tr>{dataset.columns.map((column, index) =>
        <th scope="col" key={column}>{column}<small>{types[index]}</small></th>)}</tr></thead>
      <tbody>{dataset.rows.slice(0, 10).map((row, index) =>
        <tr key={index}>{row.map((cell, column) => <td key={column}>{cell || "—"}</td>)}</tr>)}</tbody>
    </table>
  </div>;
}

export function DashboardUpload() {
  const router = useRouter();
  const ready = useBrowserReady();
  const account = useAccount();
  const email = account.data?.account?.email;
  const queryClient = useQueryClient();
  const datasetKey = ["account", "datasets", email] as const;
  const saved = useQuery({ queryKey: datasetKey, queryFn: ({ signal }) => listDatasets(signal), enabled: Boolean(email), retry: false });
  const [selection, setTheme] = useState<DashboardTheme>();
  const theme = selection ?? (ready ? readDashboardTheme() : "minimal");
  const [entries, setEntries] = useState<Entry[]>([]);
  const [selected, setSelected] = useState("");
  const [busy, setBusy] = useState(false);
  const active = useRef(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const current = entries.find(({ id, owner }) => id === selected && (!owner || owner === email));
  const dataset = current?.result?.dataset;
  const pending = busy || entries.some(({ progress }) => progress !== undefined);

  function update(id: string, changes: Partial<Entry>) {
    setEntries((items) => items.map((item) => item.id === id ? { ...item, ...changes } : item));
  }

  async function readEntry(entry: Entry, sheet?: string) {
    if (!entry.file) return;
    update(entry.id, { progress: 0, error: undefined, sheet });
    try {
      const result = await importFile(entry.file, (progress) => update(entry.id, { progress }), sheet);
      const selectedSheet = sheet ?? result.sheets[0];
      const datasetIds = new Map(entry.datasetIds);
      if (selectedSheet && !datasetIds.has(selectedSheet)) datasetIds.set(selectedSheet, crypto.randomUUID());
      update(entry.id, { result, sheet: selectedSheet, datasetIds });
      return Boolean(result.dataset);
    } catch (reason) {
      update(entry.id, { error: reason instanceof Error ? reason.message : "This file could not be read.", result: entry.result
        ? { ...entry.result, dataset: null } : undefined });
      return false;
    } finally {
      update(entry.id, { progress: undefined });
    }
  }

  async function run(action: () => Promise<void>) {
    if (active.current) return;
    active.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await action();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The request could not be completed.");
    } finally {
      active.current = false;
      setBusy(false);
    }
  }

  function addFiles(files: File[]) {
    if (!files.length) return;
    void run(async () => {
      const remaining = Math.max(0, 5 - entries.length);
      if (files.length > remaining) setError("Up to five files can be staged. Remove a file to add another.");
      const added = files.slice(0, remaining).map((file) => ({
        id: crypto.randomUUID(), name: file.name, file, progress: 0,
      }));
      setEntries((items) => [...items, ...added]);
      let firstValid: string | undefined;
      for (const entry of added) {
        if (await readEntry(entry)) firstValid ??= entry.id;
      }
      if (!current) setSelected(firstValid ?? added[0]?.id ?? "");
    });
  }

  function openSaved(id: string) {
    void run(async () => {
      if (entries.some((entry) => entry.id === id && (!entry.owner || entry.owner === email))) {
        setSelected(id);
        return;
      }
      if (entries.length >= 5) throw new Error("Remove a file before opening another dataset.");
      const data = await openDataset(id);
      if (queryClient.getQueryData<SessionState>(sessionKey)?.account?.email !== email) return;
      const result = { dataset: data, sheets: [], details: "Saved to your account" };
      setEntries((items) => [...items, { id, name: data.name, result, owner: email }]);
      setSelected(id);
    });
  }

  function generate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!dataset || pending) return;
    try {
      rememberDashboardTheme(theme);
      rememberActiveDraft({
        version: 1, id: crypto.randomUUID(), dataset, theme,
        measure: numericColumns(dataset)[0] ?? 0,
      }, email);
      router.push("/workspace");
    } catch {
      setError("Could not open the dashboard. Check that browser storage is available and try a smaller file.");
    }
  }

  return (
    <form className="dashboard-upload" onSubmit={generate}>
      <section className="dashboard-upload-file" onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => { event.preventDefault(); addFiles(Array.from(event.dataTransfer.files)); }}>
        <FileUp size={22} aria-hidden="true" />
        <label className="form-label">
          Select files
          <input type="file" multiple accept={fileExtensions.join(",")} className="form-control" disabled={pending}
            onChange={(event) => {
              addFiles(Array.from(event.currentTarget.files ?? []));
              event.currentTarget.value = "";
            }} aria-describedby="dashboard-file-help" />
        </label>
        <p id="dashboard-file-help">Drop files here or browse. CSV and TSV up to 1 MiB, Excel and PDF up to 8 MiB each.</p>
        {entries.length > 0 && <ul className="import-file-list" aria-label="Selected files">
          {entries.filter(({ owner }) => !owner || owner === email).map((entry) => <li key={entry.id}>
            <div>
              <button type="button" className="dashboard-secondary" aria-pressed={selected === entry.id}
                onClick={() => setSelected(entry.id)} disabled={pending}>{entry.name}</button>
              {entry.progress !== undefined && <label>{entry.progress < 100 ? "Reading or uploading" : "Processing"}
                <progress max={100} value={entry.progress < 100 ? entry.progress : undefined} /></label>}
              {entry.error && <p role="alert">{entry.error}</p>}
              {entry.result && <p>{entry.result.dataset ? `${entry.result.dataset.rows.length} rows · ${entry.result.dataset.columns.length} columns` : entry.result.details}</p>}
            </div>
            <button className="dashboard-secondary" type="button" aria-label={`Remove ${entry.name}`} disabled={pending} onClick={() => {
              const remaining = entries.filter(({ id }) => id !== entry.id);
              setEntries(remaining);
              if (selected === entry.id) setSelected(remaining[0]?.id ?? "");
            }}>Remove</button>
          </li>)}
        </ul>}
      </section>
      {current?.result && <section className="dashboard-upload-file" aria-label="Import preview">
        <h2>Preview · {current.name}</h2>
        {current.result.sheets.length > 0 && <label className="form-label">Worksheet
          <select className="form-control" value={current.sheet ?? ""} disabled={pending}
            onChange={(event) => { const sheet = event.target.value; void run(async () => { await readEntry(current, sheet); }); }}>
            {current.result.sheets.map((sheet) => <option key={sheet}>{sheet}</option>)}
          </select>
        </label>}
        {dataset && <>
          <p>{current.result.details}</p>
          <DatasetPreview dataset={dataset} />
          <div className="dashboard-actions">
            {email ? <button type="button" className="dashboard-secondary" disabled={pending} onClick={() => void run(async () => {
              const id = current.sheet ? current.datasetIds?.get(current.sheet) ?? current.id : current.id;
              await saveDataset(id, dataset, email);
              await queryClient.invalidateQueries({ queryKey: datasetKey });
              setNotice("Dataset saved to your account.");
            })}>Save dataset</button> : <Link href="/settings">Sign in to save datasets</Link>}
          </div>
        </>}
      </section>}
      {email && <section className="dashboard-upload-file" aria-label="Saved datasets">
        <h2>Saved datasets</h2>
        {saved.isPending && <p role="status">Loading datasets…</p>}
        {saved.error && <p role="alert">{saved.error.message}</p>}
        {saved.data?.length === 0 && <p>No saved datasets yet.</p>}
        <ul className="import-file-list">
          {saved.data?.map((item) => <li key={item.id}>
            <div><strong>{item.name}</strong><p>{item.row_count} rows</p></div>
            <div className="dashboard-actions">
              <button type="button" className="dashboard-secondary" disabled={pending} onClick={() => openSaved(item.id)}>Open</button>
              <button type="button" className="dashboard-secondary" disabled={pending}
                onClick={() => { if (window.confirm(`Delete ${item.name} from your account?`)) void run(async () => {
                  await removeDataset(item.id);
                  await queryClient.invalidateQueries({ queryKey: datasetKey });
                }); }}>Delete</button>
            </div>
          </li>)}
        </ul>
      </section>}
      <DashboardThemePicker value={theme} onChange={setTheme} />
      {error && <p className="feedback" data-tone="error" role="alert">{error}</p>}
      {notice && <p className="feedback" data-tone="success" role="status">{notice}</p>}
      <div className="dashboard-upload-actions">
        <button className="primary-action" type="submit" disabled={!dataset || pending || account.isPending}>Generate dashboard</button>
      </div>
    </form>
  );
}
