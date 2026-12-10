"use client";

import { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { API_PREFIX, dashboardThemeSchema, type DashboardTheme, type Dataset } from "@ai-business-analyst/shared";
import { z } from "zod";
import { buildDashboardPlan, chartData } from "@/lib/dashboard-generation";
import { profileDataset } from "@/lib/dataset-profile";
import { dashboardThemes } from "@/lib/dashboards";
import { requestJson } from "@/lib/api-client";
import styles from "./data-workflows.module.css";

export type DashboardPlan = ReturnType<typeof buildDashboardPlan>;
const PreviewChart = dynamic(() => import("./dashboard-charts").then((module) => module.DashboardChart), { ssr: false });

export function DashboardGenerationPreview({ dataset, theme, onGenerate, disabled }: {
  dataset: Dataset; theme: DashboardTheme; onGenerate: (plan: DashboardPlan) => void; disabled: boolean;
}) {
  const [plan, setPlan] = useState<{ source: Dataset; preferredTheme: DashboardTheme; plan: DashboardPlan }>();
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [useAi, setUseAi] = useState(false);
  const result = plan?.source === dataset && plan.preferredTheme === theme ? plan.plan : undefined;
  const sample = result?.charts[0];
  const sampleData = useMemo(() => sample ? chartData(sample, dataset, dataset.rows) : undefined, [dataset, sample]);

  async function prepare() {
    setError("");
    setPlan(undefined);
    setBusy("Profiling fields and arranging the dashboard…");
    try {
      await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
      let generated = buildDashboardPlan(dataset, theme);
      if (useAi) {
        setBusy("Waiting for a theme suggestion from local AI…");
        try {
          const domain = dataset.semantic?.domain ?? profileDataset(dataset).domain;
          const suggestion = await requestJson(`${API_PREFIX}/dashboard-generation/theme`,
            z.object({ theme: dashboardThemeSchema }), undefined, { method: "POST", timeoutMs: 50_000,
              body: { domain, fields: dataset.columns } });
          generated = { ...generated, theme: suggestion.theme };
        } catch (reason) {
          setError(reason instanceof Error ? `${reason.message} You can still use the suggested layout.` : "Local AI is unavailable.");
        }
      }
      setPlan({ source: dataset, preferredTheme: theme, plan: generated });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The dashboard preview could not be prepared.");
    } finally { setBusy(""); }
  }

  return <details className={`dashboard-upload-file ${styles.disclosure}`}>
    <summary>Automatic dashboard</summary>
    <div className={styles.detailsBody}>
    <label className="analyst-checkbox"><input type="checkbox" checked={useAi} disabled={Boolean(busy)}
      onChange={(event) => { setUseAi(event.target.checked); setPlan(undefined); setError(""); }} /> Ask local AI to choose a theme</label>
    <div className="dashboard-actions">
      <button type="button" className="dashboard-secondary" disabled={disabled || Boolean(busy)}
        onClick={() => void prepare()}>Preview automatic dashboard</button>
    </div>
    {busy && <p role="status">{busy}</p>}
    {error && <p role="alert">{error}</p>}
    {result && <section className="sql-catalog" aria-label="Dashboard generation preview">
      <h3>{dashboardThemes[result.theme].name} · {result.kpis.length} KPIs · {result.charts.length} charts</h3>
      <label className="form-label">Preview theme<select aria-label="Preview theme" className="form-control" value={result.theme}
        onChange={(event) => {
          const next = dashboardThemeSchema.parse(event.target.value);
          setPlan({ source: dataset, preferredTheme: theme, plan: { ...result, theme: next } });
        }}>{Object.entries(dashboardThemes).map(([value, item]) => <option key={value} value={value}>{item.name}</option>)}</select></label>
      <ul>{result.kpis.map(({ name }) => <li key={name}>{name}</li>)}</ul>
      {sample && sampleData && <div className="live-dashboard live-dashboard-content" data-dashboard-theme={result.theme}
        aria-label="Sample chart preview">
        <h4>{sample.title ?? dataset.columns[sample.measure]}</h4>
        <PreviewChart type={sample.kind} chartTitle={sample.title ?? dataset.columns[sample.measure]}
          {...sampleData} colors={dashboardThemes[result.theme].colors}
          ink={result.theme === "dark" ? "#c8d1ec" : "#414d65"} rule={result.theme === "dark" ? "#334164" : "#b9c4d8"} />
      </div>}
      {[...new Set(result.charts.map(({ page }) => page || "Overview"))].map((page) => <section key={page}>
        <h4>{page}</h4>
        <ul>{result.charts.filter((chart) => (chart.page || "Overview") === page).map((chart, index) => <li key={index}>
          <strong>{chart.title ?? dataset.columns[chart.measure]}</strong> · {chart.kind}
          {chart.description && <p>{chart.description}</p>}
        </li>)}</ul>
      </section>)}
      <button type="button" className="primary-action" disabled={disabled} onClick={() => onGenerate(result)}>Generate from preview</button>
    </section>}
    </div>
  </details>;
}
