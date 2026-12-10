"use client";

import { clientId } from "@/lib/client-id";
import { useRouter } from "next/navigation";
import { ChevronDown } from "lucide-react";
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
import { useLocale } from "@/lib/locale";

export function DashboardLibrary() {
  if (!useBrowserReady()) return null;
  return <><AccountDashboardLibrary /><LocalDashboardLibrary /></>;
}

function LocalDashboardLibrary() {
  const router = useRouter();
  const [drafts, setDrafts] = useState(readSavedDrafts);
  const [error, setError] = useState("");
  const account = useAccount().data?.account;
  const { t } = useLocale();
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
    if (temporary) return <ContentPanel title={t("temporaryDashboard")}>
      <ActionLink href="/workspace">{t("resumeGuest")}</ActionLink>
    </ContentPanel>;
    if (account) return null;
    return <ContentPanel title={t("noSavedDashboards") }>
      {error && <p className="feedback" data-tone="error" role="alert">{error}</p>}
      <ActionLink href="/workspace">{t("openWorkspace")}</ActionLink>
    </ContentPanel>;
  }
  return (
    <section className="dashboard-draft-list" aria-labelledby="browser-drafts-heading">
      <h2 id="browser-drafts-heading">{t("earlierBrowserDrafts")}</h2>
      {temporary && <ActionLink href="/workspace">{t("resumeGuest")}</ActionLink>}
      <p>{t("draftExpiry")}</p>
      {error && <p className="feedback" data-tone="error" role="alert">{error}</p>}
      <ul>
        {drafts.map((item) => <li key={item.id}>
          <div><h3>{item.dataset.name}</h3><p>{dashboardThemes[item.theme].name} · {item.dataset.rows.length} rows</p></div>
          <div className="dashboard-actions">
            <button className="primary-action" type="button" onClick={() => open(item)}>{t("openDraft")}</button>
            <button className="dashboard-secondary" type="button" onClick={() => remove(item)}>{t("deleteDraft")}</button>
          </div>
        </li>)}
      </ul>
    </section>
  );
}

function AccountDashboardLibrary() {
  const router = useRouter();
  const client = useQueryClient();
  const session = useAccount();
  const account = session.data?.account;
  const { t, locale } = useLocale();
  const dashboards = useSavedDashboards();
  const [search, setSearch] = useState("");
  const [themeFilter, setThemeFilter] = useState("all");
  const [sort, setSort] = useState("name");
  const [historyFor, setHistoryFor] = useState("");
  const [versions, setVersions] = useState<Awaited<ReturnType<typeof fetchDashboardVersions>>>([]);
  const [sharesFor, setSharesFor] = useState("");
  const [shares, setShares] = useState<Awaited<ReturnType<typeof listDashboardShares>>>([]);
  const [accessHistory, setAccessHistory] = useState<Awaited<ReturnType<typeof getShareAccessHistory>>>([]);
  const [accessHistoryFor, setAccessHistoryFor] = useState("");
  const [newShare, setNewShare] = useState<{ dashboardId: string; url: string }>();
  const [auxiliaryBusy, setAuxiliaryBusy] = useState(false);
  const [auxiliaryError, setAuxiliaryError] = useState("");
  const formatDate = (value: string) => new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
  async function runAuxiliary(action: () => Promise<void>) {
    setAuxiliaryError("");
    setAuxiliaryBusy(true);
    try {
      await action();
    } catch (reason) {
      setAuxiliaryError(reason instanceof Error ? reason.message : t("errorGeneric"));
    } finally {
      setAuxiliaryBusy(false);
    }
  }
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
        await restoreDashboardVersion(id, restore);
        await client.invalidateQueries({ queryKey: accountDashboardKey });
      } else if (account) {
        const dashboard = await fetchAccountDashboard(id);
        if (duplicate) {
          const copy = { ...dashboard, id: clientId(), dataset: { ...dashboard.dataset, name: `${dashboard.dataset.name} (copy)` } };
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

  if (session.isPending) return <p role="status">{t("checkingSession")}</p>;
  if (session.isError) return <ContentPanel title={t("savedToAccountHeading")}>
    <p className="feedback" data-tone="error" role="alert">{session.error.message}</p>
    <ActionLink href="/settings">{t("goSettings")}</ActionLink>
  </ContentPanel>;
  if (!account) return <ContentPanel title={t("savedToAccountHeading")}>
    <p>{t("signInSyncHelp")}</p>
    <ActionLink href="/settings">{t("goSettings")}</ActionLink>
  </ContentPanel>;
  return <section className="dashboard-draft-list account-dashboard-list" aria-labelledby="account-dashboards-heading">
    <h2 id="account-dashboards-heading">{t("savedToAccountHeading")}</h2>
    <div className="dashboard-library-filters">
      <label className="form-label">{t("searchDashboards")}<input className="form-control" type="search" value={search} onChange={(event) => setSearch(event.target.value)} /></label>
      <label className="form-label">{t("theme")}<select className="form-control" value={themeFilter} onChange={(event) => setThemeFilter(event.target.value)}><option value="all">{t("allThemes")}</option>{Object.keys(dashboardThemes).map((theme) => <option key={theme} value={theme}>{dashboardThemes[theme as keyof typeof dashboardThemes].name}</option>)}</select></label>
      <label className="form-label">{t("sortBy")}<select className="form-control" value={sort} onChange={(event) => setSort(event.target.value)}><option value="name">{t("name")}</option><option value="rows">{t("rowCount")}</option><option value="theme">{t("theme")}</option></select></label>
    </div>
    {dashboards.isPending && <p role="status">Loading saved dashboards…</p>}
    {(auxiliaryError || action.error || dashboards.error) && <p className="feedback" data-tone="error" role="alert">{auxiliaryError || action.error?.message || dashboards.error?.message}</p>}
    {dashboards.data?.length === 0 && <p>{t("noSavedAccountDashboards")}</p>}
    {Boolean(dashboards.data?.length) && filtered.length === 0 && <p role="status">{t("noDashboardMatches")}</p>}
    <ul>{filtered.map((item) => <li key={item.id}>
      <div><h3>{item.name}</h3><p>{dashboardThemes[item.theme].name} · {item.row_count} rows{item.updated_at ? ` · Updated ${formatDate(item.updated_at)}` : ""}</p></div>
      <div className="dashboard-library-primary">
          <button className="primary-action" type="button" disabled={action.isPending || auxiliaryBusy}
          onClick={() => action.mutate({ id: item.id })}>{t("openSavedDashboard")}</button>
        <details className="dashboard-library-more">
          <summary className="dashboard-secondary">{t("moreActions")} <ChevronDown size={16} aria-hidden="true" /></summary>
          <div className="dashboard-actions">
            <button className="dashboard-secondary" type="button" disabled={action.isPending || auxiliaryBusy} onClick={() => action.mutate({ id: item.id, duplicate: true })}>{t("duplicate")}</button>
            <button className="dashboard-secondary" type="button" disabled={action.isPending || auxiliaryBusy} onClick={() => void runAuxiliary(async () => {
              const name = window.prompt(t("dashboardName"), item.name)?.trim(); if (!name) return;
              const draft = await fetchAccountDashboard(item.id); await saveAccountDashboard({ ...draft, dataset: { ...draft.dataset, name } }, account.email); await client.invalidateQueries({ queryKey: accountDashboardKey });
            })}>{t("rename")}</button>
            <button className="dashboard-secondary" type="button" disabled={action.isPending || auxiliaryBusy} onClick={() => void runAuxiliary(async () => {
              const result = await fetchDashboardVersions(item.id); setVersions(result); setHistoryFor(historyFor === item.id ? "" : item.id);
            })}>{t("versionHistory")}</button>
            <button className="dashboard-secondary" type="button" disabled={action.isPending || auxiliaryBusy} onClick={() => void runAuxiliary(async () => {
              try {
                const visibility = window.confirm(t("shareLinkCreatePrompt")) ? "public" : "private";
                const permission = visibility === "public" ? "viewer" : (window.confirm(t("editorPrompt")) ? "editor" : "viewer");
                const accessMode = visibility === "public" ? "link" : (window.confirm(t("invitedEmailPrompt")) ? "invite" : "link");
                const inviteEmail = accessMode === "invite" ? window.prompt(t("inviteEmail"))?.trim() : undefined;
                if (accessMode === "invite" && !inviteEmail) return;
                const password = window.prompt(t("sharePasswordPrompt")) || undefined;
                const expiry = window.prompt(t("expiryHoursPrompt"));
                const expiresInHours = expiry ? Number(expiry) : undefined;
                if (expiry && (expiresInHours === undefined || !Number.isInteger(expiresInHours) || expiresInHours < 1 || expiresInHours > 8760)) throw new Error("Expiry must be 1 to 8760 hours.");
                const link = await createDashboardShare(item.id, { visibility, permission, accessMode, inviteEmail, password, expiresInHours });
                const url = new URL(link.url, window.location.origin).toString();
                setNewShare({ dashboardId: item.id, url });
                setSharesFor(item.id);
                setShares(await listDashboardShares(item.id));
                await navigator.clipboard.writeText(url);
              } catch (reason) {
                throw new Error(reason instanceof Error ? reason.message : t("shareCopyError"));
              }
            })}>{t("createShareLink")}</button>
            <button className="dashboard-secondary" type="button" disabled={action.isPending || auxiliaryBusy} onClick={() => void runAuxiliary(async () => {
              const nextOpen = sharesFor === item.id ? "" : item.id;
              if (nextOpen) setShares(await listDashboardShares(item.id));
              setSharesFor(nextOpen);
            })}>{t("manageShares")}</button>
            <button className="dashboard-secondary" type="button" disabled={action.isPending || auxiliaryBusy} onClick={() => {
              if (window.confirm(`${t("deleteSavedDashboard")}: ${item.name}?`)) action.mutate({ id: item.id, remove: true });
            }}>{t("deleteSavedDashboard")}</button>
          </div>
        </details>
      </div>
      {historyFor === item.id && <details className="dashboard-library-details" open><summary>{t("savedVersions")}</summary>{versions.length ? versions.map(({ version, createdAt }) => <p key={version}>{t("versionHistory")} {version} · {formatDate(createdAt)} <button className="dashboard-secondary" type="button" disabled={action.isPending || auxiliaryBusy} onClick={() => { if (window.confirm(`${t("restore")} ${version}?`)) action.mutate({ id: item.id, restore: version }); }}>{t("restore")}</button></p>) : <p>{t("noEarlierVersions")}</p>}</details>}
      {sharesFor === item.id && <details className="dashboard-library-details" open>
        <summary>{t("shareLinks")}</summary>
        {newShare?.dashboardId === item.id && <p>{t("newLinkCopied")}: <a href={newShare.url}>{newShare.url}</a> ({t("copyLinkNow")})</p>}
        {shares.map((share) => <div key={share.id}>
          <p>{t(share.visibility as "public" | "private")} · {share.permission} · {share.access_mode === "invite" ? `${t("invited")}: ${share.invite_email}` : t("anyoneWithLink")} · {share.revoked_at ? t("revoked") : share.expires_at ? `${t("expires")} ${formatDate(share.expires_at)}` : t("noExpiry")}</p>
          <button className="dashboard-secondary" type="button" disabled={auxiliaryBusy} onClick={() => void runAuxiliary(async () => {
            setAccessHistoryFor(share.id);
            setAccessHistory([]);
            setAccessHistory(await getShareAccessHistory(share.id));
          })}>{t("accessHistory")}</button>
          {!share.revoked_at && <button className="dashboard-secondary" type="button" disabled={auxiliaryBusy} onClick={() => {
            if (window.confirm(`${t("revokeLink")}?`)) void runAuxiliary(async () => {
              await revokeDashboardShare(share.id);
              setShares(await listDashboardShares(item.id));
            });
          }}>{t("revokeLink")}</button>}
          {accessHistoryFor === share.id && (auxiliaryBusy
            ? <p role="status">{t("loadingAccessHistory")}</p>
            : accessHistory.length ? accessHistory.map((entry, index) => <p key={`${entry.accessedAt}-${index}`}>{formatDate(entry.accessedAt)} · {entry.outcome}</p>)
              : <p>{t("noShareAccess")}</p>)}
        </div>)}
      </details>}
    </li>)}</ul>
  </section>;
}
