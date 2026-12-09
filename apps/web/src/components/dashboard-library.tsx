"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import type { DashboardDraft } from "@ai-business-analyst/shared";
import { ContentPanel } from "./page-frame";
import { ActionLink } from "./ui/action-link";
import { dashboardThemes, deleteDraft, readGuestDraft, readSavedDrafts, rememberActiveDraft } from "@/lib/dashboards";
import { useBrowserReady } from "@/lib/use-browser-ready";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { accountDashboardKey, sessionKey, useAccount } from "@/lib/account";
import type { SessionState } from "@ai-business-analyst/shared";
import { createDashboardShare, deleteAccountDashboard, fetchAccountDashboard, fetchDashboardVersions, getShareAccessHistory, listDashboardShares, restoreDashboardVersion, revokeDashboardShare, saveAccountDashboard, useSavedDashboards } from "@/lib/account-dashboards";

export function DashboardLibrary() {
  if (!useBrowserReady()) return null;
  return <><AccountDashboardLibrary /><LocalDashboardLibrary /></>;
}

function LocalDashboardLibrary() {
  const router = useRouter();
  const [drafts, setDrafts] = useState(readSavedDrafts);
  const [error, setError] = useState("");
  const account = useAccount().data?.account;
  const temporary = readGuestDraft();

  function open(draft: DashboardDraft) {
    try {
      const available = readSavedDrafts();
      const snapshot = available.find(({ id }) => id === draft.id);
      if (!snapshot) {
        setDrafts(available);
        setError("This earlier draft has expired.");
        return;
      }
      rememberActiveDraft(snapshot, account?.email, true);
      deleteDraft(draft.id);
      router.push("/workspace");
    } catch {
      setError("The draft could not be opened in this browser.");
    }
  }

  function remove(draft: DashboardDraft) {
    if (!window.confirm(`Delete the local draft for ${draft.dataset.name}?`)) return;
    try {
      deleteDraft(draft.id);
      setDrafts(readSavedDrafts());
      setError("");
    } catch {
      setError("The draft could not be deleted.");
    }
  }

  if (!drafts.length) {
    if (temporary) return <ContentPanel title="Temporary guest dashboard">
      <ActionLink href="/workspace">Resume guest dashboard</ActionLink>
    </ContentPanel>;
    if (account) return null;
    return <ContentPanel title="No saved dashboards yet">
      {error && <p className="feedback" data-tone="error" role="alert">{error}</p>}
      <ActionLink href="/workspace">Open workspace</ActionLink>
    </ContentPanel>;
  }
  return (
    <section className="dashboard-draft-list" aria-label="Earlier browser drafts">
      {temporary && <ActionLink href="/workspace">Resume guest dashboard</ActionLink>}
      <p>Earlier browser drafts expire 24 hours after your first visit with this update. Opening an earlier draft moves it into the current tab.</p>
      {error && <p className="feedback" data-tone="error" role="alert">{error}</p>}
      <ul>
        {drafts.map((item) => <li key={item.id}>
          <div><h2>{item.dataset.name}</h2><p>{dashboardThemes[item.theme].name} · {item.dataset.rows.length} rows</p></div>
          <div className="dashboard-actions">
            <button className="dashboard-secondary" type="button" onClick={() => remove(item)}>Delete draft</button>
            <button className="primary-action" type="button" onClick={() => open(item)}>Open draft</button>
          </div>
        </li>)}
      </ul>
    </section>
  );
}

function AccountDashboardLibrary() {
  const router = useRouter();
  const client = useQueryClient();
  const account = useAccount().data?.account;
  const dashboards = useSavedDashboards();
  const [search, setSearch] = useState("");
  const [themeFilter, setThemeFilter] = useState("all");
  const [sort, setSort] = useState("name");
  const [historyFor, setHistoryFor] = useState("");
  const [versions, setVersions] = useState<Awaited<ReturnType<typeof fetchDashboardVersions>>>([]);
  const [sharesFor, setSharesFor] = useState("");
  const [shares, setShares] = useState<Awaited<ReturnType<typeof listDashboardShares>>>([]);
  const [accessHistory, setAccessHistory] = useState<Awaited<ReturnType<typeof getShareAccessHistory>>>([]);
  const [newShareUrl, setNewShareUrl] = useState("");
  const filtered = useMemo(() => (dashboards.data ?? []).filter((item) =>
    item.name.toLocaleLowerCase().includes(search.toLocaleLowerCase()) && (themeFilter === "all" || item.theme === themeFilter))
    .sort((a, b) => sort === "rows" ? b.row_count - a.row_count : sort === "theme" ? a.theme.localeCompare(b.theme) : a.name.localeCompare(b.name)),
  [dashboards.data, search, themeFilter, sort]);
  const action = useMutation({
    mutationFn: async ({ id, remove, duplicate, restore }: { id: string; remove?: boolean; duplicate?: boolean; restore?: number }) => {
      if (remove) {
        await deleteAccountDashboard(id);
        await client.invalidateQueries({ queryKey: accountDashboardKey });
      } else if (restore !== undefined && account) {
        const restored = await restoreDashboardVersion(id, restore);
        await saveAccountDashboard(restored, account.email);
        await client.invalidateQueries({ queryKey: accountDashboardKey });
      } else if (account) {
        const dashboard = await fetchAccountDashboard(id);
        if (duplicate) {
          const copy = { ...dashboard, id: crypto.randomUUID(), dataset: { ...dashboard.dataset, name: `${dashboard.dataset.name} (copy)` } };
          await saveAccountDashboard(copy, account.email);
          await client.invalidateQueries({ queryKey: accountDashboardKey });
          return;
        }
        if (client.getQueryData<SessionState>(sessionKey)?.account?.email === account.email) {
          rememberActiveDraft(dashboard, account.email);
          router.push("/workspace");
        }
      }
    },
  });

  if (!account) return null;
  return <section className="dashboard-draft-list account-dashboard-list" aria-label="Saved to account">
    <h2>Saved to account</h2>
    <div className="dashboard-actions">
      <label className="form-label">Search dashboards<input className="form-control" type="search" value={search} onChange={(event) => setSearch(event.target.value)} /></label>
      <label className="form-label">Theme<select className="form-control" value={themeFilter} onChange={(event) => setThemeFilter(event.target.value)}><option value="all">All themes</option>{Object.keys(dashboardThemes).map((theme) => <option key={theme} value={theme}>{dashboardThemes[theme as keyof typeof dashboardThemes].name}</option>)}</select></label>
      <label className="form-label">Sort by<select className="form-control" value={sort} onChange={(event) => setSort(event.target.value)}><option value="name">Name</option><option value="rows">Row count</option><option value="theme">Theme</option></select></label>
    </div>
    {dashboards.isPending && <p role="status">Loading saved dashboards…</p>}
    {(action.error ?? dashboards.error) && <p className="feedback" data-tone="error" role="alert">{(action.error ?? dashboards.error)?.message}</p>}
    {dashboards.data?.length === 0 && <p>No dashboards saved to your account yet.</p>}
    {dashboards.data?.length && filtered.length === 0 && <p>No dashboards match these filters.</p>}
    <ul>{filtered.map((item) => <li key={item.id}>
      <div><h3>{item.name}</h3><p>{dashboardThemes[item.theme].name} · {item.row_count} rows{item.updated_at ? ` · Updated ${new Date(item.updated_at).toLocaleString()}` : ""}</p></div>
      <div className="dashboard-actions">
        <button className="dashboard-secondary" type="button" disabled={action.isPending} onClick={() => {
          if (window.confirm(`Delete the saved dashboard for ${item.name}?`)) action.mutate({ id: item.id, remove: true });
        }}>Delete saved dashboard</button>
        <button className="primary-action" type="button" disabled={action.isPending}
          onClick={() => action.mutate({ id: item.id })}>Open saved dashboard</button>
        <button className="dashboard-secondary" type="button" disabled={action.isPending} onClick={() => action.mutate({ id: item.id, duplicate: true })}>Duplicate</button>
        <button className="dashboard-secondary" type="button" disabled={action.isPending} onClick={async () => {
          const name = window.prompt("Dashboard name", item.name)?.trim(); if (!name || !account) return;
          const draft = await fetchAccountDashboard(item.id); await saveAccountDashboard({ ...draft, dataset: { ...draft.dataset, name } }, account.email); await client.invalidateQueries({ queryKey: accountDashboardKey });
        }}>Rename</button>
        <button className="dashboard-secondary" type="button" disabled={action.isPending} onClick={async () => {
          const result = await fetchDashboardVersions(item.id); setVersions(result); setHistoryFor(historyFor === item.id ? "" : item.id);
        }}>Version history</button>
        <button className="dashboard-secondary" type="button" onClick={async () => {
          try {
            const visibility = window.confirm("Create a public link? Choose Cancel for private.") ? "public" : "private";
            const permission = visibility === "public" ? "viewer" : (window.confirm("Grant Editor access? Choose Cancel for Viewer.") ? "editor" : "viewer");
            const accessMode = visibility === "public" ? "link" : (window.confirm("Restrict to one invited email? Choose Cancel for any signed-in user with the link.") ? "invite" : "link");
            const inviteEmail = accessMode === "invite" ? window.prompt("Invitee email")?.trim() : undefined;
            if (accessMode === "invite" && !inviteEmail) return;
            const password = window.prompt("Optional share password (leave empty for none)") || undefined;
            const expiry = window.prompt("Expiry in hours (blank means no expiry)");
            const expiresInHours = expiry ? Number(expiry) : undefined;
            if (expiry && (expiresInHours === undefined || !Number.isInteger(expiresInHours) || expiresInHours < 1 || expiresInHours > 8760)) throw new Error("Expiry must be 1 to 8760 hours.");
            const link = await createDashboardShare(item.id, { visibility, permission, accessMode, inviteEmail, password, expiresInHours });
            const url = new URL(link.url, window.location.origin).toString(); setNewShareUrl(url);
            await navigator.clipboard.writeText(url);
            setShares(await listDashboardShares(item.id)); setSharesFor(item.id);
          } catch { window.alert("Could not create or copy the share link."); }
        }}>Create share link</button>
        <button className="dashboard-secondary" type="button" onClick={async () => { setShares(await listDashboardShares(item.id)); setSharesFor(sharesFor === item.id ? "" : item.id); }}>Manage shares</button>
      </div>
      {historyFor === item.id && <details open><summary>Saved versions</summary>{versions.length ? versions.map(({ version, createdAt }) => <p key={version}>Version {version} · {new Date(createdAt).toLocaleString()} <button className="dashboard-secondary" type="button" onClick={() => action.mutate({ id: item.id, restore: version })}>Restore</button></p>) : <p>No earlier versions are available yet.</p>}</details>}
      {sharesFor === item.id && <details open><summary>Share links</summary>{newShareUrl && <p>New link copied: <a href={newShareUrl}>{newShareUrl}</a> (copy it now; it is not stored in recoverable form)</p>}{shares.map((share) => <div key={share.id}><p>{share.visibility} · {share.permission} · {share.revoked_at ? "revoked" : share.expires_at ? `expires ${new Date(share.expires_at).toLocaleString()}` : "no expiry"}</p><button className="dashboard-secondary" type="button" onClick={async () => { setAccessHistory(await getShareAccessHistory(share.id)); }}>Access history</button>{!share.revoked_at && <button className="dashboard-secondary" type="button" onClick={async () => { await revokeDashboardShare(share.id); setShares(await listDashboardShares(item.id)); }}>Revoke link</button>}</div>)}{accessHistory.map((entry, index) => <p key={`${entry.accessedAt}-${index}`}>{new Date(entry.accessedAt).toLocaleString()} · {entry.outcome}</p>)}</details>}
    </li>)}</ul>
  </section>;
}
