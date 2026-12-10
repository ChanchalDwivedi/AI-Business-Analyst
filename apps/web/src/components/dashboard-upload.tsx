"use client";

import { clientId } from "@/lib/client-id";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import Link from "next/link";
import { ChartNoAxesCombined, FileUp, FolderOpen } from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { DashboardTheme, Dataset, DatasetSemantic } from "@ai-business-analyst/shared";
import { DashboardThemePicker } from "./dashboard-theme-picker";
import { DatasetPreview } from "./dataset-preview";
import { DataQualityReview } from "./data-quality-review";
import { DatasetIntegration } from "./dataset-integration";
import { DatasetProfile } from "./dataset-profile";
import { ExternalSqlConnections } from "./external-sql-connections";
import { BusinessAssistant } from "./business-assistant";
import { DashboardGenerationPreview, type DashboardPlan } from "./dashboard-generation-preview";
import { numericColumns, readDashboardTheme, rememberActiveDraft, rememberDashboardTheme } from "@/lib/dashboards";
import { useBrowserReady } from "@/lib/use-browser-ready";
import { sessionKey, useAccount } from "@/lib/account";
import type { SessionState } from "@ai-business-analyst/shared";
import { fileExtensions, importFile, listDatasets, openDataset, removeDataset, saveDataset, type ImportResult } from "@/lib/imports";
import { useLocale } from "@/lib/locale";
import styles from "./data-workflows.module.css";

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

export function DashboardUpload() {
  const { t } = useLocale();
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
  const [questionSources, setQuestionSources] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const active = useRef(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const current = entries.find(({ id, owner }) => id === selected && (!owner || owner === email));
  const dataset = current?.result?.dataset;
  const [approved, setApproved] = useState<{ original: Dataset; selected: Dataset }>();
  const [integrated, setIntegrated] = useState<{ dataset: Dataset; email?: string }>();
  const unified = integrated && integrated.email === email ? integrated.dataset : undefined;
  const seeded = useRef(new Set<string>());
  const saveId = current?.sheet ? current.datasetIds?.get(current.sheet) ?? current.id : current?.id;
  const savedId = current?.owner || saved.data?.some(({ id }) => id === saveId) ? saveId : undefined;
  const analysisDataset = unified ?? (approved && approved.original === dataset ? approved.selected : dataset);
  const [profile, setProfile] = useState<{ source: Dataset; semantic: DatasetSemantic; email?: string }>();
  const dashboardDataset = profile && profile.source === analysisDataset && profile.email === email
    ? { ...analysisDataset, semantic: profile.semantic } : analysisDataset;
  const integrationInputs = new Map((saved.data ?? []).map(({ id, name }) => [id, { id, name, saved: true }]));
  const stagedInputs = entries.flatMap((entry) => {
    const data = entry.result?.dataset;
    if (!data || (entry.owner && entry.owner !== email)) return [];
    const id = entry.sheet ? entry.datasetIds?.get(entry.sheet) ?? entry.id : entry.id;
    return [{ id, name: data.name, dataset: data, saved: integrationInputs.has(id) }];
  });
  const pending = busy || entries.some(({ progress }) => progress !== undefined);
  const inputs = [...stagedInputs, ...[...integrationInputs.values()].filter(({ id }) => !stagedInputs.some((item) => item.id === id))];
  const comparisonInputs = inputs.filter(({ id }) => id !== saveId);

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
      if (selectedSheet && !datasetIds.has(selectedSheet)) datasetIds.set(selectedSheet, clientId());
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
        id: clientId(), name: file.name, file, progress: 0,
      }));
      setEntries((items) => [...items, ...added]);
      let firstValid: string | undefined;
      for (const entry of added) {
        if (await readEntry(entry)) firstValid ??= entry.id;
      }
      if (!dataset && firstValid) setSelected(firstValid);
      else if (!current && added.length) setSelected(added[0].id);
    });
  }

  function openSaved(id: string) {
    void run(async () => {
      if (entries.length >= 5 && !entries.some((entry) => entry.id === id)) {
        throw new Error("Remove a file before opening another dataset.");
      }
      const data = await openDataset(id);
      if (queryClient.getQueryData<SessionState>(sessionKey)?.account?.email !== email) return;
      const result = { dataset: data, sheets: [], details: "Saved to your account" };
      setEntries((items) => [...items.filter((item) => item.id !== id), { id, name: data.name, result, owner: email }]);
      setSelected(id);
    });
  }

  function generate(plan?: DashboardPlan) {
    if (!dashboardDataset || pending || account.isPending) return;
    setError("");
    try {
      rememberDashboardTheme(plan?.theme ?? theme);
      rememberActiveDraft({
        version: 1, id: clientId(), dataset: dashboardDataset, theme: plan?.theme ?? theme,
        ...(plan ? {
          metrics: { kpis: plan.kpis, columns: [] },
          view: { filter: "", sort: "source", sortColumn: 0, layout: "grid", charts: plan.charts },
        } : {}),
        measure: numericColumns(dashboardDataset).find((index) => dashboardDataset.semantic?.fields[index]?.role === "measure")
          ?? numericColumns(dashboardDataset)[0] ?? 0,
      }, email);
      router.push("/workspace");
    } catch {
      setError(t("dashboardStorageError"));
    }
  }

  return (
    <div className={styles.workflow}>
      <section className={`dashboard-upload-file ${styles.uploadPanel}`} onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => { event.preventDefault(); addFiles(Array.from(event.dataTransfer.files)); }}>
        <h2 className="flex items-center gap-2"><FileUp size={22} aria-hidden="true" className="shrink-0" />{t("selectFiles")}</h2>
        <label className={styles.filePicker}>
          <span className={styles.browseFiles} aria-hidden="true"><FolderOpen size={17} />{t("browseFiles")}</span>
          <input type="file" multiple accept={fileExtensions.join(",")} aria-label={t("selectFiles")} disabled={pending}
            onChange={(event) => {
              addFiles(Array.from(event.currentTarget.files ?? []));
              event.currentTarget.value = "";
            }} aria-describedby="dashboard-file-help" />
        </label>
        <p id="dashboard-file-help">{t("dropFiles")} {t("fileLimits")}</p>
        <div className={styles.actionBar}>
          <div>
            <h3>{t("dashboardSource")}</h3>
            <p id="dashboard-source-status" role="status">
              {pending ? t("processing") : dashboardDataset
                ? `${dashboardDataset.name} · ${dashboardDataset.rows.length} ${t("rows")}`
                : t("dashboardSourceEmpty")}
            </p>
            {unified && <button type="button" className="dashboard-secondary mt-2" disabled={pending}
              onClick={() => setIntegrated(undefined)}>{t("useSelectedFile")}</button>}
          </div>
          <button className="primary-action" type="button" aria-describedby="dashboard-source-status"
            disabled={!dashboardDataset || pending || account.isPending} onClick={() => generate()}>
            <ChartNoAxesCombined size={18} aria-hidden="true" />{t("generateDashboard")}
          </button>
        </div>
        {error && <p className="feedback" data-tone="error" role="alert">{error}</p>}
        {notice && <p className="feedback" data-tone="success" role="status">{notice}</p>}
        {entries.length > 0 && <ul className="import-file-list" aria-label={t("selectedFiles")}>
          {entries.filter(({ owner }) => !owner || owner === email).map((entry) => <li className={styles.fileRow} key={entry.id}>
            <div>
              <button type="button" className="dashboard-secondary" aria-pressed={selected === entry.id}
                onClick={() => { if (entry.id !== selected) setApproved(undefined); setSelected(entry.id); }} disabled={pending}>{entry.name}</button>
              {entry.progress !== undefined && <label>{entry.progress < 100 ? t("readingUploading") : t("processing")}
                <progress max={100} value={entry.progress < 100 ? entry.progress : undefined} /></label>}
              {entry.error && <p role="alert">{entry.error}</p>}
              {entry.result && <p>{entry.result.dataset ? `${entry.result.dataset.rows.length} rows · ${entry.result.dataset.columns.length} columns` : entry.result.details}</p>}
            </div>
            <button className="dashboard-secondary" type="button" aria-label={`${t("remove")} ${entry.name}`} disabled={pending} onClick={() => {
              const remaining = entries.filter(({ id }) => id !== entry.id);
              setEntries(remaining);
              if (selected === entry.id) {
                const visible = remaining.filter(({ owner }) => !owner || owner === email);
                setSelected(visible.find(({ result }) => result?.dataset)?.id ?? visible[0]?.id ?? "");
              }
            }}>{t("remove")}</button>
          </li>)}
        </ul>}
      </section>
      <div className={styles.sourceOptions}>
        {email && <details className={`dashboard-upload-file ${styles.disclosure}`}>
          <summary>{t("savedDatasets")}{saved.data?.length ? ` (${saved.data.length})` : ""}</summary>
          <div className={styles.detailsBody}>
            {saved.isPending && <p role="status">{t("loadingDatasets")}</p>}
            {saved.error && <p role="alert">{saved.error.message}</p>}
            {saved.data?.length === 0 && <p>{t("noSavedDatasets")}</p>}
            {Boolean(saved.data?.length) && <ul className="import-file-list">
              {saved.data?.map((item) => <li className={styles.fileRow} key={item.id}>
                <div><strong>{item.name}</strong><p>{item.row_count} {t("rows")}</p></div>
                <div className="dashboard-actions">
                  <button type="button" className="dashboard-secondary" disabled={pending} onClick={() => openSaved(item.id)}>{t("open")}</button>
                  <button type="button" className="dashboard-secondary" disabled={pending}
                    onClick={() => { if (window.confirm(`Delete ${item.name} from your account?`)) void run(async () => {
                      await removeDataset(item.id);
                      await queryClient.invalidateQueries({ queryKey: datasetKey });
                    }); }}>{t("delete")}</button>
                </div>
              </li>)}
            </ul>}
          </div>
        </details>}
        <ExternalSqlConnections />
      </div>
      {current?.result && <section className="dashboard-upload-file" aria-label={t("preview")}>
        <h2>{t("preview")}</h2>
        <p><strong>{current.name}</strong>{current.result.details && ` · ${current.result.details}`}</p>
        {current.result.sheets.length > 0 && <label className="form-label">{t("worksheet")}
          <select className="form-control" value={current.sheet ?? ""} disabled={pending}
            onChange={(event) => { const sheet = event.target.value; void run(async () => { await readEntry(current, sheet); }); }}>
            {current.result.sheets.map((sheet) => <option key={sheet}>{sheet}</option>)}
          </select>
        </label>}
        {dataset && <>
          <DatasetPreview dataset={dataset} />
          <DataQualityReview key={`${email ?? "guest"}-${saveId}-${current.sheet ?? ""}`} original={dataset} savedId={savedId} email={email}
            onSelect={(selected) => setApproved({ original: dataset, selected })}
            onSave={email && saveId ? async (cleaned, label) => {
              const key = `${email}:${saveId}`;
              if (!savedId && !seeded.current.has(key)) {
                await saveDataset(saveId, dataset, email, "Original");
                seeded.current.add(key);
              }
              await saveDataset(saveId, cleaned, email, label);
              await queryClient.invalidateQueries({ queryKey: datasetKey });
            } : undefined} />
          {approved?.original === dataset && <p role="status">{t("approvedVersion")}</p>}
          <div className="dashboard-actions">
            {email ? approved?.original !== dataset && <button type="button" className="dashboard-secondary" disabled={pending} onClick={() => void run(async () => {
              const id = current.sheet ? current.datasetIds?.get(current.sheet) ?? current.id : current.id;
              await saveDataset(id, profile?.source === dataset && profile.email === email ? { ...dataset, semantic: profile.semantic } : dataset, email);
              await queryClient.invalidateQueries({ queryKey: datasetKey });
              setNotice(t("savedToAccount"));
            })}>{t("saveDataset")}</button> : <Link href="/settings">{t("signInSaveDatasets")}</Link>}
          </div>
        </>}
      </section>}
      <details className={`dashboard-upload-file ${styles.disclosure}`}>
        <summary>{t("dashboardThemes")}</summary>
        <div className={styles.detailsBody}><DashboardThemePicker value={theme} onChange={setTheme} hideLegend /></div>
      </details>
      {dashboardDataset && <DashboardGenerationPreview dataset={dashboardDataset} theme={theme} onGenerate={generate}
        disabled={pending || account.isPending} />}
      <DatasetIntegration key={email ?? "guest"} email={email}
        inputs={inputs}
        onUse={(dataset) => setIntegrated({ dataset, email })}
        onSaved={async () => { await queryClient.invalidateQueries({ queryKey: datasetKey }); }} />
      {analysisDataset && <DatasetProfile key={`${email ?? "guest"}-${saveId}-${unified ? "unified" : approved?.selected === analysisDataset ? "cleaned" : "original"}`}
        dataset={analysisDataset} onApply={(semantic) => setProfile({ source: analysisDataset, semantic, email })} />}
      {email && saveId && dataset && analysisDataset && !unified && profile?.source === analysisDataset && profile.email === email &&
        <button className="dashboard-secondary" type="button" disabled={pending} onClick={() => void run(async () => {
          if (analysisDataset !== dataset && !savedId) await saveDataset(saveId, dataset, email, "Original");
          await saveDataset(saveId, { ...analysisDataset, semantic: profile.semantic }, email, "Dataset profile updated");
          await queryClient.invalidateQueries({ queryKey: datasetKey });
          setNotice(t("datasetProfileSaved"));
        })}>{t("saveDatasetProfile")}</button>}
      {analysisDataset && <BusinessAssistant key={`${email ?? "guest"}-${saveId}`}
        conversationKey={questionSources.join("-")}
        title={comparisonInputs.length > 0 ? t("compareDatasets") : undefined}
        sourceControls={comparisonInputs.length > 0 && <fieldset className="sql-columns"><legend>{t("additionalDatasets")}</legend>
          {comparisonInputs.map(({ id, name }) => <label key={id}>
              <input type="checkbox" checked={questionSources.includes(id)}
                disabled={!questionSources.includes(id) && questionSources.length >= 2} onChange={(event) =>
                  setQuestionSources(event.target.checked ? [...questionSources, id] : questionSources.filter((value) => value !== id))} /> {name}
            </label>)}
        </fieldset>}
          sources={[{ dataset: analysisDataset }]} getSources={async () => {
            const extra = await Promise.all(questionSources.filter((id) => id !== saveId).map(async (id) => {
              const staged = stagedInputs.find((item) => item.id === id);
              if (staged) return { dataset: staged.dataset };
              if (email && integrationInputs.has(id)) return { dataset: await openDataset(id) };
              throw new Error("One selected dataset is unavailable. Update the assistant source selection.");
            }));
            if (email !== queryClient.getQueryData<SessionState>(sessionKey)?.account?.email) throw new Error("The active account changed.");
            return [{ dataset: analysisDataset }, ...extra];
          }} />}
    </div>
  );
}
