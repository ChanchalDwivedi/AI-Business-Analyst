"use client";

import { clientId } from "@/lib/client-id";
import Link from "next/link";
import { useRef, useState, type FormEvent, type MouseEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { sqlEngineSchema, type Dataset, type SqlConnection, type SqlSelection, type SqlTable } from "@ai-business-analyst/shared";
import { DatasetPreview } from "./dataset-preview";
import { useAccount } from "@/lib/account";
import styles from "./data-workflows.module.css";
import {
  deleteConnection, discoverTables, executeSqlQuery, fetchQueryHistory, importTable, listConnections, listSources,
  previewTable, refreshSource, saveConnection, testConnection,
} from "@/lib/external-sql";

export function ExternalSqlConnections() {
  const session = useAccount();
  const email = session.data?.account?.email;
  return <details className={`dashboard-upload-file external-sql ${styles.disclosure}`}>
    <summary id="external-sql-title">External SQL databases</summary>
    <div className={styles.detailsBody} role="region" aria-labelledby="external-sql-title">
      {email ? <AccountConnections key={email} email={email} /> : session.isPending
        ? <p role="status">Checking account…</p>
        : <Link href="/settings" className="underline underline-offset-4">Sign in to connect an external database</Link>}
    </div>
  </details>;
}

function AccountConnections({ email }: { email: string }) {
  const client = useQueryClient();
  const connectionKey = ["account", "external-connections", email] as const;
  const sourceKey = ["account", "external-sources", email] as const;
  const connections = useQuery({ queryKey: connectionKey, queryFn: ({ signal }) => listConnections(signal), retry: false });
  const sources = useQuery({ queryKey: sourceKey, queryFn: ({ signal }) => listSources(signal), retry: false });
  const [connectionId, setConnectionId] = useState("");
  const queryKey = ["account", "sql-query-history", email, connectionId] as const;
  const queryHistory = useQuery({ queryKey, queryFn: ({ signal }) => fetchQueryHistory(email, connectionId, signal), enabled: Boolean(connectionId), retry: false });
  const [editing, setEditing] = useState<SqlConnection>();
  const [engine, setEngine] = useState<SqlConnection["engine"]>("postgresql");
  const [catalog, setCatalog] = useState<SqlTable[]>();
  const [tableIndex, setTableIndex] = useState(-1);
  const [columns, setColumns] = useState<string[]>([]);
  const [limit, setLimit] = useState(1000);
  const [preview, setPreview] = useState<Dataset>();
  const [queryText, setQueryText] = useState("");
  const [queryLimit, setQueryLimit] = useState(1000);
  const [queryResult, setQueryResult] = useState<Dataset>();
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState<{ text: string; error?: boolean }>();
  const operation = useRef(false);
  const form = useRef<HTMLFormElement>(null);
  const connectionEditor = useRef<HTMLDetailsElement>(null);
  const table = catalog?.[tableIndex];
  const selection: SqlSelection | null = table && columns.length && Number.isInteger(limit) && limit >= 1 && limit <= 3000
    ? { schema_name: table.schema_name, table: table.name, columns, limit }
    : null;

  async function run(label: string, action: () => Promise<void>) {
    if (operation.current) return;
    operation.current = true;
    setBusy(label);
    setMessage(undefined);
    try {
      await action();
    } catch (error) {
      setMessage({ error: true, text: error instanceof Error ? error.message : "The request could not be completed." });
    } finally {
      operation.current = false;
      setBusy("");
    }
  }

  function chooseConnection(id: string) {
    setConnectionId(id);
    setCatalog(undefined);
    setTableIndex(-1);
    setColumns([]);
    setPreview(undefined);
    setQueryResult(undefined);
  }

  function chooseTable(index: number, tables = catalog) {
    setTableIndex(index);
    setColumns(tables?.[index]?.columns.slice(0, 30) ?? []);
    setPreview(undefined);
  }

  function edit(connection?: SqlConnection) {
    setEditing(connection);
    setEngine(connection?.engine ?? "postgresql");
    if (connection && connectionEditor.current) {
      connectionEditor.current.open = true;
      connectionEditor.current.querySelector("summary")?.focus();
    }
  }

  function submit(event: FormEvent<HTMLFormElement> | MouseEvent<HTMLButtonElement>, testing = false) {
    event.preventDefault();
    const element = form.current;
    if (!element?.reportValidity()) return;
    const fields = new FormData(element);
    const read = (key: string) => String(fields.get(key) ?? "");
    const input = {
      name: read("name").trim(), engine: sqlEngineSchema.parse(read("engine")), host: read("host").trim(),
      port: Number(read("port")), database: read("database"), username: read("username"), password: read("password"),
    };
    void run(testing ? "Testing connection…" : "Saving connection…", async () => {
      if (testing) {
        await testConnection(email, input);
        setMessage({ text: "Connection succeeded." });
        return;
      }
      const saved = await saveConnection(email, editing?.id ?? clientId(), input);
      chooseConnection(saved.id);
      edit();
      element.reset();
      await client.invalidateQueries({ queryKey: connectionKey });
      setMessage({ text: "Connection saved." });
    });
  }

  async function reloadDatasets() {
    await Promise.all([
      client.invalidateQueries({ queryKey: ["account", "datasets", email] }),
      client.invalidateQueries({ queryKey: sourceKey }),
    ]);
  }

  return <>
    <details ref={connectionEditor} className="formula-assistant">
      <summary>{editing ? `Edit ${editing.name}` : "Add connection"}</summary>
      <form key={editing?.id ?? "new"} ref={form} className="sql-connection-form" onSubmit={(event) => submit(event)}>
      <p>Use a read-only database account and a server destination approved by your administrator.</p>
      <fieldset className="sql-fields w-full" disabled={Boolean(busy)}>
        <label className="form-label">Connection name<input className="form-control" name="name" required maxLength={80} defaultValue={editing?.name} /></label>
        <label className="form-label">Database type<select name="engine" className="form-control" value={engine}
          onChange={(event) => setEngine(sqlEngineSchema.parse(event.target.value))}>
          <option value="postgresql">PostgreSQL</option><option value="mysql">MySQL 8</option>
        </select></label>
        <label className="form-label">Host<input className="form-control" name="host" required maxLength={253} defaultValue={editing?.host} /></label>
        <label className="form-label">Port<input className="form-control" type="number" name="port" required min={1} max={65535}
          key={engine} defaultValue={editing?.engine === engine ? editing.port : engine === "postgresql" ? 5432 : 3306} /></label>
        <label className="form-label">Database<input className="form-control" name="database" required maxLength={128} defaultValue={editing?.database} /></label>
        <label className="form-label">Database username<input className="form-control" name="username" required maxLength={128} defaultValue={editing?.username} /></label>
        <label className="form-label">Database password<input className="form-control" name="password" type="password"
          autoComplete="off" required maxLength={512} /></label>
      </fieldset>
      <div className="dashboard-actions">
        <button className="dashboard-secondary" type="button" disabled={Boolean(busy)} onClick={(event) => submit(event, true)}>Test connection</button>
        <button className="primary-action" type="submit" disabled={Boolean(busy)}>Save connection</button>
        {editing && <button className="dashboard-secondary" type="button" disabled={Boolean(busy)} onClick={() => edit()}>Cancel edit</button>}
      </div>
      </form>
    </details>

    <section className="sql-catalog" aria-label="Browse database">
      <label className="form-label">Saved connection<select className="form-control" value={connectionId} disabled={Boolean(busy)}
        onChange={(event) => chooseConnection(event.target.value)}>
        <option value="">Select a connection</option>
        {connections.data?.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
      </select></label>
      <div className="dashboard-actions">
        <button type="button" className="primary-action" disabled={Boolean(busy) || !connectionId}
          onClick={() => void run("Discovering tables and views…", async () => {
            const tables = await discoverTables(email, connectionId);
            setCatalog(tables);
            chooseTable(tables.length ? 0 : -1, tables);
          })}>Discover tables and views</button>
        <button type="button" className="dashboard-secondary" disabled={Boolean(busy) || !connectionId}
          onClick={() => edit(connections.data?.find(({ id }) => id === connectionId))}>Edit connection</button>
        <button type="button" className="dashboard-secondary" disabled={Boolean(busy) || !connectionId}
          onClick={() => {
            if (window.confirm("Delete this connection? Saved dataset snapshots will stay in your account.")) {
              void run("Deleting connection…", async () => {
                await deleteConnection(email, connectionId);
                if (editing?.id === connectionId) edit();
                chooseConnection("");
                await Promise.all([client.invalidateQueries({ queryKey: connectionKey }), reloadDatasets()]);
                setMessage({ text: "Connection deleted." });
              });
            }
          }}>Delete connection</button>
      </div>
      {catalog?.length === 0 && <p>No accessible tables or views were found.</p>}
      {catalog && catalog.length > 0 && <>
        <label className="form-label">Table or view<select className="form-control" value={tableIndex} disabled={Boolean(busy)}
          onChange={(event) => chooseTable(Number(event.target.value))}>
          {catalog.map(({ schema_name, name, kind }, index) =>
            <option key={index} value={index}>{schema_name}.{name} · {kind}</option>)}
        </select></label>
        <fieldset className="sql-columns" disabled={Boolean(busy)}>
          <legend>Columns to import (up to 30)</legend>
          {table?.columns.map((column) => <label key={column}>
            <input type="checkbox" checked={columns.includes(column)}
              disabled={!columns.includes(column) && columns.length >= 30}
              onChange={(event) => {
                const selected = event.target.checked ? [...columns, column] : columns.filter((value) => value !== column);
                setColumns(table.columns.filter((value) => selected.includes(value)));
                setPreview(undefined);
              }} /> {column}
          </label>)}
        </fieldset>
        <label className="form-label">Maximum rows<input className="form-control" type="number" min={1} max={3000} value={limit || ""}
          disabled={Boolean(busy)} onChange={(event) => { setLimit(Number(event.target.value)); setPreview(undefined); }} /></label>
        <div className="dashboard-actions">
          <button type="button" className="dashboard-secondary" disabled={Boolean(busy) || !selection}
            onClick={() => selection && void run("Reading preview…", async () => {
              setPreview(undefined);
              setPreview(await previewTable(email, connectionId, selection));
            })}>Preview selection</button>
          <button type="button" className="primary-action" disabled={Boolean(busy) || !selection || !preview?.rows.length}
            onClick={() => selection && void run("Importing rows…", async () => {
              const dataset = await importTable(email, connectionId, selection);
              await reloadDatasets();
              setMessage({ text: `Imported ${dataset.row_count} rows. Open the snapshot under Saved datasets.` });
            })}>Import selection</button>
        </div>
        {preview && (preview.rows.length ? <DatasetPreview dataset={preview} /> : <p>This table has no rows available to import.</p>)}
      </>}
    </section>

    {Boolean(sources.data?.length) && <section className="sql-catalog" aria-label="Imported SQL datasets">
      <h3>Imported SQL datasets</h3>
      <ul className="import-file-list">
        {sources.data?.map(({ id, name }) => <li key={id}>
          <span>{name}</span>
          <button className="dashboard-secondary" type="button" disabled={Boolean(busy)}
            onClick={() => void run("Refreshing dataset…", async () => {
              const updated = await refreshSource(email, id);
              await reloadDatasets();
              setMessage({ text: `Refreshed ${updated.name} with ${updated.row_count} rows.` });
            })}>Refresh dataset</button>
        </li>)}
      </ul>
    </section>}
    <section className="sql-catalog" aria-label="SQL query editor">
      <h3>SQL query editor</h3>
      <p>Run one read-only SELECT query on the selected connection. Use a database login with read-only access.</p>
      <label className="form-label">Query<textarea className="form-control" rows={8} maxLength={4000} spellCheck={false}
        value={queryText} onChange={(event) => setQueryText(event.target.value)} placeholder="SELECT column_name FROM schema_name.table_name" /></label>
      <label className="form-label">Maximum result rows<input className="form-control" type="number" min={1} max={3000}
        value={queryLimit} onChange={(event) => setQueryLimit(Number(event.target.value))} /></label>
      <button className="primary-action" type="button" disabled={Boolean(busy) || !connectionId || !queryText.trim() || queryLimit < 1 || queryLimit > 3000}
        onClick={() => void run("Running query…", async () => {
          const result = await executeSqlQuery(email, connectionId, queryText, queryLimit);
          setQueryResult(result);
          await client.invalidateQueries({ queryKey });
          setMessage({ text: `Query returned ${result.rows.length} rows.` });
        })}>Run query</button>
      {queryResult && <DatasetPreview dataset={queryResult} />}
      <details>
        <summary>Query history{queryHistory.data ? ` (${queryHistory.data.length})` : ""}</summary>
        {queryHistory.isPending && <p role="status">Loading query history…</p>}
        {queryHistory.error && <p role="alert">{queryHistory.error.message}</p>}
        {queryHistory.data?.length ? <ul className="import-file-list">{queryHistory.data.map((entry) => <li key={entry.id}>
          <button className="dashboard-secondary" type="button" onClick={() => setQueryText(entry.query)}>
            {new Date(entry.createdAt).toLocaleString()} · {entry.query.slice(0, 120)}
          </button>
        </li>)}</ul> : !queryHistory.isPending && <p>No successful queries yet.</p>}
      </details>
    </section>
    {busy && <p role="status">{busy}</p>}
    {(connections.error ?? sources.error) && <p role="alert">{(connections.error ?? sources.error)?.message}</p>}
    {message && <p className="feedback" data-tone={message.error ? "error" : "success"} role={message.error ? "alert" : "status"}>{message.text}</p>}
  </>;
}
