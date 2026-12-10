"use client";

import { clientId } from "@/lib/client-id";
import dynamic from "next/dynamic";
import Link from "next/link";
import { ChartNoAxesColumnIncreasing, ChevronDown, Download, FilePlus2, LayoutGrid, MessageCircle, PanelsTopLeft, PanelLeftClose, PanelLeftOpen, Save, SlidersHorizontal, Table2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState, useId } from "react";
import type { DashboardChartSpec, DashboardDraft, DashboardTheme, DashboardView } from "@ai-business-analyst/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ContentPanel } from "./page-frame";
import { ActionLink } from "./ui/action-link";
import { activeDraftExpiry, dashboardThemes, numericColumns, numericValue, readActiveDraft, readWorkspaceDashboard, rememberActiveDraft } from "@/lib/dashboards";
import { useBrowserReady } from "@/lib/use-browser-ready";
import { accountDashboardKey, useAccount } from "@/lib/account";
import { exportAccountDashboard, saveAccountDashboard } from "@/lib/account-dashboards";
import { openWorkspaceDashboard, saveWorkspaceDashboard, useWorkspaces, workspaceKey } from "@/lib/workspaces";
import type { Workspace } from "@ai-business-analyst/shared";
import { AccountControls } from "./account-controls";
import { DashboardInspector, DashboardChatModes } from "./dashboard-inspector";
import { isPrivateField } from "@/lib/dashboard-chat-privacy";
import { DashboardAi } from "./dashboard-ai";
import { DashboardChat } from "./dashboard-chat";
import { flushSync } from "react-dom";
import { stackDashboardImages, type ExportPage } from "@/lib/dashboard-export";
import { BusinessAssistant } from "./business-assistant";
import type { DashboardChatProposal } from "@ai-business-analyst/shared";
import { MetricEditor, type MetricSettings } from "./metric-editor";
import { AdvancedAnalytics } from "./advanced-analytics";
import { chartData } from "@/lib/dashboard-generation";
import { filterRows } from "@/lib/dashboard-filters";
import { DashboardFiltersEditor } from "./dashboard-filters";
import { ChartExploration, type ChartSelection } from "./chart-exploration";
import { DashboardLayoutEditor } from "./dashboard-layout-editor";
import { dashboardDraftSchema } from "@ai-business-analyst/shared";
import type { DashboardFilters, FilterRule } from "@ai-business-analyst/shared";
import { calculateMetric, materializeColumns } from "@/lib/metrics";
import { DashboardAlertStatus } from "./dashboard-alert-status";

const Chart = dynamic(() => import("./dashboard-charts").then((module) => module.DashboardChart), { ssr: false });
const formatter = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });
const sections = ["Overview", "Charts", "Data"] as const;
const sectionIcons = { Overview: LayoutGrid, Charts: ChartNoAxesColumnIncreasing, Data: Table2 };
const hasExpired = (expiry: number) => Date.now() >= expiry;
const assistantCompatible = (chart: DashboardChartSpec) =>
  (chart.kind === "line" || chart.kind === "bar") && Object.keys(chart).every((key) => key === "kind" || key === "measure");
const defaultView: DashboardView = { filter: "", sort: "source", sortColumn: 0, layout: "grid" };
const emptyMetrics: MetricSettings = { kpis: [], columns: [] };
const emptyFilters: DashboardFilters = { global: [], charts: {} };
type LayoutSnapshot = Pick<DashboardView, "charts" | "pages" | "kpiCards" | "layout"> & {
  chartFilters: DashboardFilters["charts"];
  globalFilters?: FilterRule[];
};
const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
type RestrictedAction = "save" | "pdf" | "html";

export function DashboardWorkspace() {
  const account = useAccount().data?.account;
  const ready = useBrowserReady();
  const [expiredDraft, expireDraft] = useState<string>();
  const shared = ready ? readWorkspaceDashboard(account?.email) : null;
  const draft = ready && !shared ? readActiveDraft(account?.email) : null;
  if (shared) return <SharedDashboard key={shared.dashboardId} {...shared} />;
  if (expiredDraft && (!draft || draft.id === expiredDraft)) {
    return <ContentPanel title="Temporary dashboard expired"><ActionLink href="/data-upload">Upload a dataset</ActionLink></ContentPanel>;
  }
  if (!draft) {
    return <ContentPanel title="Start with a dataset"><ActionLink href="/data-upload">Go to data upload</ActionLink></ContentPanel>;
  }
  return <ActiveDashboard key={draft.id} initialDraft={draft} onExpire={expireDraft} />;
}

function SharedDashboard({ workspaceId, dashboardId, email }: {workspaceId: string; dashboardId: string; email: string}) {
  const workspaces = useWorkspaces();
  const workspace = workspaces.data?.find((item) => item.id === workspaceId);
  const snapshot = useQuery({
    queryKey: [...workspaceKey, email, workspaceId, "dashboard", dashboardId],
    queryFn: ({ signal }) => openWorkspaceDashboard(workspaceId, dashboardId, signal),
    retry: false,
    enabled: Boolean(workspace),
  });
  if (workspaces.isPending || (workspace && snapshot.isPending)) return <p role="status">Loading shared dashboard…</p>;
  if (workspaces.isError || snapshot.isError || !workspace || !snapshot.data) return <ContentPanel title="Shared dashboard unavailable">
    <ActionLink href="/workspaces">Open Workspaces</ActionLink>
  </ContentPanel>;
  return <ActiveDashboard key={snapshot.data.id} initialDraft={snapshot.data} workspace={workspace} />;
}

function ActiveDashboard({ initialDraft, workspace, onExpire }: {
  initialDraft: DashboardDraft; workspace?: Workspace; onExpire?: (id: string) => void;
}) {
  const [draft, setDraft] = useState(initialDraft);
  const latestDraft = useRef(initialDraft);
  const [expiry, setExpiry] = useState(() => workspace ? null : activeDraftExpiry(initialDraft.id));
  const [restrictedAction, setRestrictedAction] = useState<RestrictedAction | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [selectedPage, selectPage] = useState("");
  const [exploration, setExploration] = useState<{ id: string; selection: ChartSelection }>();
  const [undo, setUndo] = useState<LayoutSnapshot[]>([]);
  const [redo, setRedo] = useState<LayoutSnapshot[]>([]);
  const [exporting, setExporting] = useState(false);
  const [exportStatus, setExportStatus] = useState("");
  const [exportScope, setExportScope] = useState<"current" | "selected" | "all">("current");
  const [exportSelection, setExportSelection] = useState<string[]>([]);
  const pendingExport = useRef<string[]>([]);
  const exportBusy = useRef(false);
  const [saving, setSaving] = useState(false);
  const [workspaceTarget, setWorkspaceTarget] = useState("");
  const [message, setMessage] = useState<{tone: "success" | "error"; text: string}>();
  const exportSurface = useRef<HTMLElement>(null);
  const authDialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  const queryClient = useQueryClient();
  const account = useAccount().data?.account;
  const workspaces = useWorkspaces();
  const writeableSpaces = workspaces.data?.filter((item) => item.role !== "viewer") ?? [];
  const canEdit = !workspace || workspace.role !== "viewer";
  const { dataset: original, measure, theme, view = defaultView } = draft;
  const metrics = draft.metrics ?? emptyMetrics;
  const dataset = useMemo(() => {
    try { return materializeColumns(original, metrics.columns); }
    catch { return original; }
  }, [original, metrics.columns]);
  const { filter, sort, sortColumn, layout, charts: customCharts } = view ?? defaultView;
  const filters = view?.filters ?? emptyFilters;
  const current = dashboardThemes[theme];
  const kpiCard = (name: string) => view?.kpiCards?.find((card) => card.name === name);
  const numeric = useMemo(() => numericColumns(dataset), [dataset]);
  const rows = useMemo(() => {
    const term = filter.trim().toLowerCase();
    const matches = filterRows(dataset.rows.filter((row) => row.some((value) => value.toLowerCase().includes(term))), filters.global);
    if (sort === "source") return matches;
    const direction = sort === "ascending" ? 1 : -1;
    return matches.sort((left, right) => {
      const a = left[sortColumn];
      const b = right[sortColumn];
      if (numeric.includes(sortColumn)) {
        const first = numericValue(a);
        const second = numericValue(b);
        if (first === undefined) return second === undefined ? 0 : 1;
        if (second === undefined) return -1;
        return direction * (first - second);
      }
      return direction * collator.compare(a, b);
    });
  }, [dataset, filter, filters.global, numeric, sort, sortColumn]);
  const dashboardRows = useMemo(() => filters.cross ? filterRows(rows, [filters.cross]) : rows, [rows, filters.cross]);
  const chartSpecs = useMemo<DashboardChartSpec[]>(() => customCharts ?? (numeric.includes(measure) ? [
    { kind: "line", measure }, { kind: "bar", measure },
  ] : []), [customCharts, measure, numeric]);
  const pages = useMemo(() => view?.pages ?? [...new Set(chartSpecs.map(({ page }) => page)
    .filter((page): page is string => Boolean(page) && page?.toLowerCase() !== "overview"))], [chartSpecs, view?.pages]);
  const page = pages.includes(selectedPage) ? selectedPage : "";
  const renderableCharts = useMemo(() => chartSpecs.flatMap((spec, index) => {
    const chartPage = spec.page && pages.includes(spec.page) ? spec.page : "";
    if (chartPage !== page) return [];
    const sourceRows = filterRows(dashboardRows, filters.charts[String(index)] ?? []);
    const data = chartData(spec, dataset, sourceRows);
    return [{ ...spec, index, ...data, sourceRows }];
  }), [chartSpecs, dashboardRows, dataset, filters.charts, page, pages]);
  const chatNumeric = useMemo(() => numeric.filter((index) => !isPrivateField(dataset.columns[index])), [numeric, dataset.columns]);
  const editableAssistantCharts = useMemo(() => chartSpecs
    .filter((chart) => assistantCompatible(chart) && chatNumeric.includes(chart.measure))
    .slice(0, 6), [chartSpecs, chatNumeric]);
  const summary = useMemo(() => {
    const values = numeric.includes(measure) ? dashboardRows.flatMap((row) => numericValue(row[measure]) ?? []) : [];
    const total = values.reduce((sum, value) => sum + value, 0);
    return {
      total: values.length && Number.isFinite(total) ? formatter.format(total) : "—",
      average: values.length && Number.isFinite(total) ? formatter.format(total / values.length) : "—",
    };
  }, [dashboardRows, measure, numeric]);
  const metricValues = useMemo(() => metrics.kpis.map((metric) => {
    try { return calculateMetric(dataset, dashboardRows, metric); }
    catch { return null; }
  }), [dataset, dashboardRows, metrics.kpis]);

  useEffect(() => {
    if (restrictedAction && !authDialog.current?.open) authDialog.current?.showModal();
  }, [restrictedAction]);

  useEffect(() => {
    if (expiry === null) return;
    function expireIfDue() {
      if (expiry !== null && Date.now() >= expiry) {
        readActiveDraft();
        onExpire?.(initialDraft.id);
      }
    }
    const timer = window.setTimeout(expireIfDue, Math.max(0, expiry - Date.now()));
    document.addEventListener("visibilitychange", expireIfDue);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", expireIfDue);
    };
  }, [expiry, initialDraft.id, onExpire]);

  function update(next: DashboardDraft) {
    if (expiry !== null && hasExpired(expiry)) return;
    latestDraft.current = next;
    setDraft(next);
    if (!workspace) {
      try { rememberActiveDraft(next, account?.email, expiry !== null); } catch {
        setMessage({ tone: "error", text: "Browser storage is unavailable. Keep this page open to retain your changes." });
      }
    }
  }

  function updateView(changes: Partial<DashboardView>) {
    if ("filter" in changes || "filters" in changes || "charts" in changes) setExploration(undefined);
    if ("filters" in changes && changes.filters?.global !== filters.global) {
      setUndo([]);
      setRedo([]);
    }
    update({ ...draft, view: { ...(view ?? defaultView), ...changes } });
  }

  function updateChartFilters(index: number, rules: FilterRule[]) {
    setUndo([]);
    setRedo([]);
    updateView({ filters: { ...filters, charts: { ...filters.charts, [index]: rules } } });
  }

  function snapshot(): LayoutSnapshot {
    return { charts: customCharts, pages: view?.pages, kpiCards: view?.kpiCards, layout, chartFilters: filters.charts, globalFilters: filters.global };
  }

  function applyLayout(next: LayoutSnapshot) {
    const { chartFilters, globalFilters, ...changes } = next;
    const nextView = { ...(view ?? defaultView), ...changes, filters: { ...filters, charts: chartFilters, global: globalFilters ?? filters.global } };
    if (!dashboardDraftSchema.safeParse({ ...draft, view: nextView }).success) {
      setMessage({ tone: "error", text: "That layout no longer fits the available fields. Review the chart and filter settings." });
      return false;
    }
    setExploration(undefined);
    update({ ...latestDraft.current, view: nextView });
    return true;
  }

  function editLayout(change: {
    charts: DashboardChartSpec[]; pages: string[]; kpiCards: NonNullable<DashboardView["kpiCards"]>; origins: number[];
  }) {
    const { origins, ...next } = change;
    const chartFilters = Object.fromEntries(origins.flatMap((origin, index) => {
      const rules = filters.charts[String(origin)];
      return rules?.length ? [[String(index), rules]] : [];
    }));
    if (!applyLayout({ ...next, layout, chartFilters })) return;
    setUndo([...undo.slice(-29), snapshot()]);
    setRedo([]);
  }

  const kpiNames = [...new Set(["Rows", "Columns", "Total", "Average", ...metrics.kpis.map(({ name }) => name)])];

  function applyChat(proposal: DashboardChatProposal) {
    const items = chartSpecs.map((chart, index) => ({ chart, rules: filters.charts[String(index)] ?? [] }));
    const cards = new Map((view?.kpiCards ?? []).map((card) => [card.name, card]));
    const global = [...filters.global];
    let nextLayout = layout;
    for (const operation of proposal.operations) {
      switch (operation.kind) {
        case "add":
        case "edit": {
          const previous = operation.kind === "edit" ? items[operation.index] : undefined;
          if (operation.kind === "edit" && !previous) throw new Error("The chart selected for editing is unavailable.");
          const chart = { ...previous?.chart, ...operation.chart };
          if (chart.page && !pages.includes(chart.page)) throw new Error("The requested page is unavailable.");
          if (!dataset.columns[chart.measure] || (chart.x != null && !dataset.columns[chart.x])) throw new Error("The chart uses an unavailable field.");
          if (["map", "scatter"].includes(chart.kind) && (chart.x == null || !numeric.includes(chart.x) || !numeric.includes(chart.measure))) {
            throw new Error("Scatter charts and maps require two numeric fields.");
          }
          if (previous) previous.chart = chart;
          else items.push({ chart, rules: [] });
          break;
        }
        case "remove":
          if (!items[operation.index]) throw new Error("The chart selected for removal is unavailable.");
          items.splice(operation.index, 1);
          break;
        case "kpi":
          if (!kpiNames.includes(operation.name)) throw new Error("The requested KPI card is unavailable.");
          cards.set(operation.name, { ...cards.get(operation.name), name: operation.name,
            ...(operation.label !== undefined ? { label: operation.label } : {}),
            ...(operation.hidden !== undefined ? { hidden: operation.hidden } : {}) });
          break;
        case "filter": {
          const values = new Set(dataset.rows.map((row) => row[operation.column]));
          if (!operation.values.every((value) => values.has(value))) throw new Error("A proposed filter value is absent from this field. Ask for a value that exists in the dataset.");
          global.push({ column: operation.column, values: operation.values });
          break;
        }
        case "layout": nextLayout = operation.layout; break;
      }
    }
    const chartFilters = Object.fromEntries(items.flatMap(({ rules }, index) => rules.length ? [[String(index), rules]] : []));
    if (!applyLayout({ charts: items.map(({ chart }) => chart), pages, kpiCards: [...cards.values()],
      layout: nextLayout, chartFilters, globalFilters: global })) throw new Error("The proposal exceeds dashboard limits or contains invalid settings.");
    setUndo([...undo.slice(-29), snapshot()]);
    setRedo([]);
  }

  function applyAssistantCharts(charts: DashboardChartSpec[]) {
    const preserved = chartSpecs.filter((chart) => !editableAssistantCharts.includes(chart));
    if (preserved.length + charts.length > 12) throw new Error("The dashboard can hold up to 12 charts.");
    const chartFilters = Object.fromEntries(preserved.flatMap((chart, index) => {
      const rules = filters.charts[String(chartSpecs.indexOf(chart))];
      return rules?.length ? [[String(index), rules]] : [];
    }));
    if (!applyLayout({ ...snapshot(), charts: [...preserved, ...charts], chartFilters })) {
      throw new Error("The suggested charts could not be applied.");
    }
    setUndo([...undo.slice(-29), snapshot()]);
    setRedo([]);
  }

  function resetLayout() {
    const reset = { charts: initialDraft.view?.charts, pages: initialDraft.view?.pages,
      kpiCards: initialDraft.view?.kpiCards, layout: initialDraft.view?.layout ?? "grid" };
    const chartFilters = Object.fromEntries((reset.charts ?? []).flatMap((item, index) => {
      const match = chartSpecs.findIndex((chart) => JSON.stringify(chart) === JSON.stringify(item));
      const rules = filters.charts[String(match)];
      return rules?.length ? [[String(index), rules]] : [];
    }));
    if (applyLayout({ ...reset, chartFilters })) {
      setUndo([...undo.slice(-29), snapshot()]);
      setRedo([]);
    }
  }

  function moveHistory(direction: "undo" | "redo") {
    const stack = direction === "undo" ? undo : redo;
    const next = stack.at(-1);
    if (!next || !applyLayout(next)) return;
    if (direction === "undo") {
      setRedo([...redo, snapshot()]);
      setUndo(undo.slice(0, -1));
    } else {
      setUndo([...undo, snapshot()]);
      setRedo(redo.slice(0, -1));
    }
  }

  async function duplicateLayout() {
    if (saving) return;
    const copy = { ...draft, id: clientId() };
    setSaving(true);
    try {
      if (workspace) {
        await saveWorkspaceDashboard(workspace.id, copy);
        await queryClient.invalidateQueries({ queryKey: [...workspaceKey, account?.email, workspace.id] });
      } else if (account) {
        await saveAccountDashboard(copy, account.email);
        await queryClient.invalidateQueries({ queryKey: accountDashboardKey });
      } else {
        setMessage({ tone: "error", text: "Sign in to keep a separate dashboard layout copy." });
        return;
      }
      setMessage({ tone: "success", text: "Dashboard layout duplicated as a separate dashboard." });
    } catch (error) {
      setMessage({ tone: "error", text: error instanceof Error ? error.message : "The layout could not be duplicated." });
    } finally {
      setSaving(false);
    }
  }

  function updateMetrics(next: MetricSettings) {
    const count = original.columns.length + next.columns.length;
    if (measure >= count || sortColumn >= count || customCharts?.some((chart) => chart.measure >= count || (chart.x != null && chart.x >= count))
      || [...filters.global, ...Object.values(filters.charts).flat(), ...(filters.cross ? [filters.cross] : [])].some((rule) => rule.column >= count)) {
      throw new Error("Change any charts, the KPI measure, or sort column that uses this calculated column first.");
    }
    update({ ...draft, metrics: next });
  }

  async function save(target?: string) {
    if (!account && !workspace) {
      setRestrictedAction("save");
      return;
    }
    setSaving(true);
    try {
      if (workspace || target) {
        const destination = workspace?.id ?? target!;
        await saveWorkspaceDashboard(destination, workspace ? draft : { ...draft, id: clientId() });
        await queryClient.invalidateQueries({ queryKey: [...workspaceKey, account?.email, destination] });
        setMessage({ tone: "success", text: workspace ? "Shared dashboard updated." : "Dashboard copy saved to the workspace." });
      } else if (account) {
        await saveAccountDashboard(draft, account.email);
        setExpiry(null);
        try { rememberActiveDraft(draft, account.email); } catch { /* The account copy is saved. */ }
        await queryClient.invalidateQueries({ queryKey: accountDashboardKey });
        setMessage({ tone: "success", text: "Dashboard saved to your account." });
      }
    } catch (error) {
      setMessage({ tone: "error", text: error instanceof Error ? error.message : "Could not save this dashboard." });
    } finally {
      setSaving(false);
    }
  }

  async function download(format: "png" | "pdf" | "html", authenticated = Boolean(account), requested?: string[]) {
    const available = ["", ...pages];
    const selected = requested ?? (exportScope === "all" ? available
      : exportScope === "selected" ? available.filter((item) => exportSelection.includes(item)) : [page]);
    if (exportBusy.current) return;
    if (!selected.length) {
      setMessage({ tone: "error", text: "Select at least one page to export." });
      return;
    }
    if (format !== "png" && !authenticated) {
      pendingExport.current = selected;
      setRestrictedAction(format);
      return;
    }
    if (!exportSurface.current) return;
    exportBusy.current = true;
    setExporting(true);
    setMessage(undefined);
    setExportStatus("Preparing export…");
    try {
      const { toBlob } = await import("html-to-image");
      const captures: ExportPage[] = [];
      for (const [index, item] of selected.entries()) {
        const title = item || "Overview";
        setExportStatus(`Capturing page ${index + 1} of ${selected.length} · ${title}…`);
        flushSync(() => { selectPage(item); setExploration(undefined); });
        const surface = exportSurface.current;
        if (!surface) throw new Error("The dashboard closed before the export finished.");
        const expected = Number(surface.dataset.exportCharts ?? 0);
        const deadline = Date.now() + 6000;
        while (surface.querySelectorAll(".dashboard-chart canvas").length < expected) {
          if (Date.now() >= deadline || surface.querySelector(".dashboard-chart-shell [role=alert]")) {
            throw new Error(`Charts on ${title} did not finish loading. Retry the chart or choose another page.`);
          }
          await new Promise<void>((resolve) => window.setTimeout(resolve, 75));
        }
        await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
        const ratio = Math.min(selected.length > 1 ? 1 : 1.5, Math.sqrt(2_700_000 / Math.max(1, surface.scrollHeight * surface.scrollWidth)));
        const image = await toBlob(surface, { pixelRatio: ratio, skipFonts: true, filter: (node) =>
          !(node instanceof HTMLElement && node.hasAttribute("data-export-ignore")) });
        if (!image) throw new Error(`Image rendering failed for ${title}.`);
        captures.push({ title, image });
      }
      setExportStatus(`Creating ${format.toUpperCase()} download…`);
      const file = format === "png" ? await stackDashboardImages(captures) : await exportAccountDashboard(captures, format);
      const url = URL.createObjectURL(file);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${dataset.name.replace(/\.csv$/i, "")}-${theme}${selected.length > 1 ? "-pages" : ""}.${format}`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setMessage({ tone: "success", text: `Dashboard ${format.toUpperCase()} ready.` });
    } catch (error) {
      setMessage({ tone: "error", text: error instanceof Error ? error.message : "The dashboard could not be exported." });
    } finally {
      selectPage(page);
      exportBusy.current = false;
      setExporting(false);
      setExportStatus("");
    }
  }

  async function downloadChartPng(surface: HTMLElement, title: string) {
    if (exportBusy.current) return;
    exportBusy.current = true;
    setExporting(true);
    setMessage(undefined);
    setExportStatus(`Creating PNG for ${title}…`);
    try {
      const { toBlob } = await import("html-to-image");
      const image = await toBlob(surface, { pixelRatio: 2, skipFonts: true });
      if (!image) throw new Error("Image rendering failed for this chart.");
      const url = URL.createObjectURL(image);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${dataset.name.replace(/\.csv$/i, "")}-${title.replace(/[^\p{L}\p{N}-]+/gu, "-")}.png`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setMessage({ tone: "success", text: `Chart image ready for ${title}.` });
    } catch (error) {
      setMessage({ tone: "error", text: error instanceof Error ? error.message : "The chart image could not be created." });
    } finally {
      exportBusy.current = false;
      setExporting(false);
      setExportStatus("");
    }
  }

  const paletteInk = theme === "dark" ? "#c8d1ec" : "#414d65";
  const paletteRule = theme === "dark" ? "#334164" : "#b9c4d8";
  const componentId = (section: string) => `${id}-${section}`;

  return (
    <div className="dashboard-workspace">
      <div className="live-dashboard-toolbar" role="group" aria-label="Dashboard actions">
        <div className="dashboard-toolbar-links" role="group" aria-label="Dataset and settings">
          <Link href="/data-upload"><FilePlus2 size={16} aria-hidden="true" /><span>New dataset</span></Link>
          <a href={`#${componentId("Tools")}`} aria-label="Dashboard tools">
            <SlidersHorizontal size={16} aria-hidden="true" /><span className="dashboard-toolbar-label">Dashboard tools</span>
            <span className="dashboard-toolbar-short" aria-hidden="true">Tools</span>
          </a>
        </div>
        <div className="dashboard-toolbar-actions" role="group" aria-label="Layout, export, and save" data-can-edit={canEdit}>
          {canEdit && <DashboardInspector panel="layout" title="Dashboard layout editor" label="Layout editor" shortLabel="Layout"
            icon={<PanelsTopLeft size={17} aria-hidden="true" />}>
            <DashboardLayoutEditor charts={chartSpecs} columns={dataset.columns} pages={pages}
              kpis={kpiNames} kpiCards={view?.kpiCards ?? []} onChange={editLayout} onDuplicate={() => void duplicateLayout()}
              onUndo={() => moveHistory("undo")} onRedo={() => moveHistory("redo")}
              canUndo={undo.length > 0} canRedo={redo.length > 0} onReset={resetLayout} />
          </DashboardInspector>}
          <details className="dashboard-export">
            <summary className="dashboard-secondary" aria-label="Export dashboard">
              <Download size={17} aria-hidden="true" /><span>Export<span className="sr-only"> dashboard</span></span><ChevronDown size={15} aria-hidden="true" />
            </summary>
            <div className="dashboard-export-options">
              {pages.length > 0 && <fieldset className="dashboard-export-scope" disabled={exporting}>
                <legend>Export pages</legend>
                <label className="form-label">Page scope<select aria-label="Export page scope" className="form-control" value={exportScope}
                  onChange={(event) => {
                    const value = event.target.value;
                    setExportScope(value === "all" || value === "selected" ? value : "current");
                  }}>
                  <option value="current">Current page</option><option value="selected">Selected pages</option><option value="all">All pages</option>
                </select></label>
                {exportScope === "selected" && <div className="sql-columns">{["", ...pages].map((item) => <label key={item}>
                  <input type="checkbox" checked={exportSelection.includes(item)} onChange={(event) => setExportSelection(event.target.checked
                    ? [...exportSelection, item] : exportSelection.filter((value) => value !== item))} /> {item || "Overview"}
                </label>)}</div>}
              </fieldset>}
              <div className="dashboard-actions">
                <button className="dashboard-secondary" type="button" onClick={() => void download("pdf")} disabled={exporting}>Download PDF</button>
                <button className="dashboard-secondary" type="button" onClick={() => void download("html")} disabled={exporting}>Download HTML</button>
                <button className="dashboard-secondary" type="button" onClick={() => void download("png")} disabled={exporting}>Download PNG</button>
              </div>
            </div>
          </details>
          {canEdit && <button className="dashboard-secondary" type="button" onClick={() => void save()} disabled={saving}
            aria-label={workspace ? "Update shared dashboard" : "Save to account"}>
            <Save size={17} aria-hidden="true" /><span>{workspace ? "Update" : "Save"}</span>
          </button>}
        </div>
      </div>
      {exportStatus && <p role="status">{exportStatus}</p>}
      {restrictedAction && <dialog className="dashboard-auth-dialog" ref={authDialog} aria-label="Sign in to continue"
        onCancel={(event) => { if (authBusy) event.preventDefault(); }}
        onClose={() => setRestrictedAction(null)}>
        <p>{restrictedAction === "save" ? "Sign in to save this dashboard." : `Sign in to download ${restrictedAction.toUpperCase()}. This dashboard will also be saved to your account.`}</p>
        <AccountControls onBusyChange={setAuthBusy} onAuthenticated={({ transferred, transferFailed }) => {
          authDialog.current?.close();
          if (transferred) {
            setExpiry(null);
            setMessage({ tone: "success", text: "Dashboard saved to your account." });
          } else if (transferFailed) {
            setMessage({ tone: "error", text: "You’re signed in. Use Save to account to retry transferring this dashboard." });
          }
          if (restrictedAction !== "save" && !transferFailed) void download(restrictedAction, true, pendingExport.current);
        }} />
        <button className="dashboard-secondary" type="button" disabled={authBusy}
          onClick={() => authDialog.current?.close()}>Cancel</button>
      </dialog>}
      {workspace && <p>Shared in <Link className="underline" href="/workspaces">{workspace.name}</Link>{!canEdit && " · View only"}</p>}
      {message && <p className="feedback" data-tone={message.tone} role={message.tone === "error" ? "alert" : "status"}>{message.text}</p>}
      <div className="live-dashboard" data-dashboard-theme={theme} data-rail-collapsed={collapsed}>
        <aside className="live-dashboard-rail">
          <button type="button" className="live-rail-toggle" aria-expanded={!collapsed}
            aria-controls={componentId("Links")} aria-label={collapsed ? "Expand sections" : "Collapse sections"} onClick={() => setCollapsed(!collapsed)}>
            {collapsed ? <PanelLeftOpen size={19} aria-hidden="true" /> : <PanelLeftClose size={19} aria-hidden="true" />}
            {!collapsed && <span aria-hidden="true">Sections</span>}
          </button>
          <nav id={componentId("Links")} aria-label="Dashboard sections" hidden={collapsed}>
            {sections.filter((section) => section === "Overview"
              || (section === "Charts" ? !pages.length || page || renderableCharts.length > 0 : !page))
              .map((section) => {
                const Icon = sectionIcons[section];
                return <a key={section} href={`#${componentId(section)}`}><Icon size={16} aria-hidden="true" />{section}</a>;
              })}
          </nav>
        </aside>
        <article className="live-dashboard-content" ref={exportSurface} inert={exporting}
          data-export-charts={renderableCharts.filter(({ values }) => values.length).length} aria-label="Generated dashboard">
          <header className="live-dashboard-header" id={componentId("Overview")}>
            <div><p>{current.name}</p><h2>{dataset.name.replace(/\.csv$/i, "")}</h2></div>
            {!account && <p className="dashboard-guest-note" data-export-ignore>Guest dashboard · Expires 24 hours after generation</p>}
          </header>
          {pages.length > 0 && <nav className="dashboard-actions live-dashboard-pages" aria-label="Dashboard pages" data-export-ignore>
            {["", ...pages].map((item) => <button type="button" key={item || "all"} className="dashboard-secondary"
              aria-pressed={item === page} onClick={() => { selectPage(item); setExploration(undefined); }}>{item || "Overview"}</button>)}
          </nav>}
          {pages.length > 0 && <h3>{page || "Overview"}</h3>}
          <dl className="live-dashboard-kpis">
            {[
              ["Rows", "Rows", formatter.format(dashboardRows.length)], ["Columns", "Columns", formatter.format(dataset.columns.length)],
              ["Total", numeric.includes(measure) ? `Total · ${dataset.columns[measure]}` : "Total", summary.total],
              ["Average", numeric.includes(measure) ? `Average · ${dataset.columns[measure]}` : "Average", summary.average],
            ].filter(([key]) => !kpiCard(key)?.hidden).map(([key, label, value]) =>
              <div className="live-dashboard-panel" key={key}><dt>{kpiCard(key)?.label ?? label}</dt><dd>{value}</dd></div>)}
          </dl>
          {metrics.kpis.length > 0 && <dl className="live-dashboard-kpis" aria-label="Custom KPIs">
            {metrics.kpis.map((metric, index) => !kpiCard(metric.name)?.hidden && <div className="live-dashboard-panel metric-result" key={metric.name}>
              <dt>{kpiCard(metric.name)?.label ?? metric.name}</dt>
              <dd>{metricValues[index] === null ? "—" : formatter.format(metricValues[index]) + (metric.comparison === "growth" ? "%" : "")}</dd>
              <dd className="metric-details"><details open={exporting || undefined}>
                <summary>Metric details</summary>
                {metric.description && <p>{metric.description}</p>}
                <p><code>{metric.formula}</code></p>
                {metric.period && <p>Latest {metric.period} versus the previous {metric.period} · {metric.comparison}</p>}
              </details></dd>
            </div>)}
          </dl>}
          <div className="dashboard-filter-bar">
            <label>Filter records<input type="search" value={filter} maxLength={200}
              onChange={(event) => updateView({ filter: event.target.value })} placeholder="Search dataset" /></label>
            <DashboardFiltersEditor columns={dataset.columns} rows={dataset.rows} rules={filters.global} scope="Dashboard"
              onChange={(global) => updateView({ filters: { ...filters, global } })} />
          </div>
          {(filter || filters.cross || filters.global.length > 0 || Object.values(filters.charts).some((rules) => rules.length)) && <div className="dashboard-actions">
            {filters.cross && <button type="button" className="dashboard-secondary"
              onClick={() => updateView({ filters: { ...filters, cross: null } })}>Clear cross-filter · {dataset.columns[filters.cross.column]}</button>}
            <button type="button" className="dashboard-secondary"
              onClick={() => { setUndo([]); setRedo([]); updateView({ filter: "", filters: null }); }}>Reset all filters</button>
          </div>}
          {(!pages.length || page || renderableCharts.length > 0) && <section id={componentId("Charts")} className="live-dashboard-charts">
            <div className="live-dashboard-section-title">
              <h3>Charts</h3>
              <div className="dashboard-sort-controls">
                {numeric.length > 0 && !page && <label><span id={`${id}-measure-label`}>Measure</span><select aria-labelledby={`${id}-measure-label`} value={measure} disabled={!canEdit} onChange={(event) =>
                  update({ ...draft, measure: Number(event.target.value) })}>
                  {numeric.map((index) => <option key={index} value={index}>{dataset.columns[index]}</option>)}
                </select></label>}
                {canEdit && <label>Chart layout<select value={layout}
                  onChange={(event) => updateView({ layout: event.target.value === "stack" ? "stack" : "grid" })}>
                  <option value="grid">Two columns</option><option value="stack">Stacked</option>
                </select></label>}
              </div>
            </div>
            {renderableCharts.length ? <>
              <p className="live-dashboard-chart-note">{page ? `${page} · Calculated from the filtered records` : "Up to 24 numeric values per chart in the displayed row order."}</p>
              <div className="live-dashboard-chart-grid" key={page} data-chart-layout={layout}>
                {renderableCharts.map(({ kind, measure: chartMeasure, x, title, description, index, values, labels, xValues, pointRows, sourceRows, width, height, xLabel, yLabel, legend }) => {
                  const chartTitle = title ?? `${kind[0].toUpperCase()}${kind.slice(1)} · ${dataset.columns[chartMeasure]}`;
                  function explore(point: number) {
                    const members = pointRows[point];
                    if (!members?.length) return;
                    setExploration({ id: clientId(), selection: {
                      label: `${chartTitle} · ${labels[point]}`, rows: members.map((row) => sourceRows[row]), column: x ?? chartMeasure,
                    } });
                  }
                  return <section className="live-dashboard-panel dashboard-chart-card" key={index} data-chart-width={width ?? 1}>
                    <h4>{chartTitle}</h4>
                    {description && <p>{description}</p>}
                    <DashboardFiltersEditor columns={dataset.columns} rows={dashboardRows} rules={filters.charts[String(index)] ?? []}
                      scope={chartTitle} onChange={(rules) => updateChartFilters(index, rules)} />
                    {values.length ? <>
                      <div className="dashboard-chart-size" data-chart-image aria-label={`${chartTitle} chart`} style={height ? { height } : undefined}>
                        <Chart type={kind} values={values} labels={labels} xValues={xValues} colors={current.colors} ink={paletteInk} rule={paletteRule}
                          chartTitle={chartTitle}
                          accessibleDescription={`${chartTitle}, ${kind} chart with ${values.length} data points. Select a point below to inspect matching rows.`}
                          xLabel={xLabel ?? undefined} yLabel={yLabel ?? undefined} legend={legend ?? undefined} onPoint={explore} />
                      </div>
                      <div className="dashboard-chart-actions" data-export-ignore>
                        <label className="form-label">Explore data point<select aria-label={`Explore data point for ${chartTitle}`}
                          value="" onChange={(event) => { if (event.target.value !== "") explore(Number(event.target.value)); }}>
                          <option value="">Choose a point</option>
                          {labels.map((label, point) => <option key={point} value={point} disabled={!pointRows[point]?.length}>{label}</option>)}
                        </select></label>
                        <button className="dashboard-secondary" type="button" disabled={exporting}
                          aria-label={`Download ${chartTitle} as PNG`} onClick={(event) => {
                            const chart = event.currentTarget.closest(".dashboard-chart-card")?.querySelector<HTMLElement>("[data-chart-image]");
                            if (chart) void downloadChartPng(chart, chartTitle);
                          }}>Download chart PNG</button>
                      </div>
                    </> : <p role="status">No matching data for this chart.</p>}
                  </section>;
                })}
              </div>
            </> : <p>No charts on this page.</p>}
          </section>}
          {exploration && <ChartExploration key={exploration.id} dataset={dataset} selection={exploration.selection}
            onDismiss={() => setExploration(undefined)} onCrossFilter={(cross) => updateView({ filters: { ...filters, cross } })} />}
          {!page && <section id={componentId("Data")} className="live-dashboard-panel live-dashboard-data">
            <div className="live-dashboard-section-title">
              <h3>Data</h3>
              <div className="dashboard-sort-controls">
                <label>Sort column<select value={sortColumn}
                  onChange={(event) => updateView({ sortColumn: Number(event.target.value), sort: sort === "source" ? "ascending" : sort })}>
                  {dataset.columns.map((column, index) => <option value={index} key={column}>{column}</option>)}
                </select></label>
                <label>Sort order<select value={sort} onChange={(event) => {
                  const value = event.target.value;
                  updateView({ sort: value === "ascending" || value === "descending" ? value : "source" });
                }}>
                  <option value="source">Original order</option><option value="ascending">Ascending</option><option value="descending">Descending</option>
                </select></label>
              </div>
            </div>
            <div className="table-scroll" tabIndex={0} role="region" aria-label="Dataset rows">
              <table>
                <caption>Showing {Math.min(dashboardRows.length, 20)} of {dashboardRows.length} matching rows</caption>
                <thead><tr>{dataset.columns.map((column) => <th scope="col" key={column}>{column}</th>)}</tr></thead>
                <tbody>{dashboardRows.slice(0, 20).map((row, index) => <tr key={index}>{row.map((value, cell) => <td key={cell}>{value}</td>)}</tr>)}</tbody>
              </table>
            </div>
          </section>}
        </article>
      </div>
      <section className="dashboard-tools" id={componentId("Tools")} aria-labelledby={componentId("ToolsHeading")}>
        <div className="analyst-section-heading">
          <h2 id={componentId("ToolsHeading")}>Dashboard tools</h2>
          <a className="dashboard-secondary" href={`#${componentId("Overview")}`}>Back to dashboard</a>
        </div>
        <label className="form-label">
          <span id={`${id}-theme-label`}>Dashboard theme</span>
          <select aria-labelledby={`${id}-theme-label`} className="form-control" value={theme} disabled={!canEdit} onChange={(event) =>
            update({ ...draft, theme: event.target.value as DashboardTheme })}>
            {Object.entries(dashboardThemes).map(([value, item]) => <option key={value} value={value}>{item.name}</option>)}
          </select>
        </label>
        {account && !workspace && <DashboardAlertStatus dashboardId={draft.id} />}
        {!workspace && writeableSpaces.length > 0 && <div className="workspace-save-panel">
          <label className="form-label">Share in a workspace
            <select className="form-control" value={workspaceTarget} onChange={(event) => setWorkspaceTarget(event.target.value)}>
              <option value="">Choose a workspace</option>
              {writeableSpaces.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </label>
          <button type="button" className="dashboard-secondary" disabled={saving || !workspaceTarget}
            onClick={() => void save(workspaceTarget)}>Save shared copy</button>
        </div>}
        {canEdit && <MetricEditor original={original} dataset={dataset} settings={metrics} onChange={updateMetrics} />}
      </section>
      <DashboardInspector panel="chat" title="Dashboard chatbot" label="Chat" icon={<MessageCircle size={19} aria-hidden="true" />}>
        <DashboardChatModes
          questions={<BusinessAssistant sources={[{ dataset, rows: dashboardRows }]} dashboardNumeric={chatNumeric} />}
          edits={canEdit ? <DashboardChat context={{ columns: dataset.columns, numeric, charts: chartSpecs, kpis: kpiNames, pages, layout }}
            revision={JSON.stringify([dataset.columns, chartSpecs, kpiNames, pages, layout, view?.kpiCards, filters])}
            history={draft.chatHistory ?? []} onHistory={(chatHistory) => update({ ...latestDraft.current, chatHistory })}
            onApply={applyChat} onUndo={() => moveHistory("undo")} onRedo={() => moveHistory("redo")}
            canUndo={undo.length > 0} canRedo={redo.length > 0} /> : undefined}
          charts={canEdit ? <DashboardAi columns={dataset.columns} numeric={chatNumeric}
            charts={editableAssistantCharts.map(({ kind, measure }) => ({ kind, measure }))}
            onApply={applyAssistantCharts} /> : undefined}
          analytics={<AdvancedAnalytics dataset={dataset} rows={dashboardRows} numeric={numeric} measure={measure} filter={filter}
            history={draft.analysisHistory ?? []} onSave={canEdit ? (analysisHistory) => update({ ...latestDraft.current, analysisHistory }) : undefined} />} />
      </DashboardInspector>
    </div>
  );
}
