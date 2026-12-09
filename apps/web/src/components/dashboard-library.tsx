"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { DashboardDraft } from "@ai-business-analyst/shared";
import { ContentPanel } from "./page-frame";
import { ActionLink } from "./ui/action-link";
import { dashboardThemes, deleteDraft, readGuestDraft, readSavedDrafts, rememberActiveDraft } from "@/lib/dashboards";
import { useBrowserReady } from "@/lib/use-browser-ready";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { accountDashboardKey, sessionKey, useAccount } from "@/lib/account";
import type { SessionState } from "@ai-business-analyst/shared";
import { deleteAccountDashboard, fetchAccountDashboard, useSavedDashboards } from "@/lib/account-dashboards";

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
  const action = useMutation({
    mutationFn: async ({ id, remove }: { id: string; remove?: boolean }) => {
      if (remove) {
        await deleteAccountDashboard(id);
        await client.invalidateQueries({ queryKey: accountDashboardKey });
      } else if (account) {
        const dashboard = await fetchAccountDashboard(id);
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
    {dashboards.isPending && <p role="status">Loading saved dashboards…</p>}
    {(action.error ?? dashboards.error) && <p className="feedback" data-tone="error" role="alert">{(action.error ?? dashboards.error)?.message}</p>}
    {dashboards.data?.length === 0 && <p>No dashboards saved to your account yet.</p>}
    <ul>{dashboards.data?.map((item) => <li key={item.id}>
      <div><h3>{item.name}</h3><p>{dashboardThemes[item.theme].name} · {item.row_count} rows</p></div>
      <div className="dashboard-actions">
        <button className="dashboard-secondary" type="button" disabled={action.isPending} onClick={() => {
          if (window.confirm(`Delete the saved dashboard for ${item.name}?`)) action.mutate({ id: item.id, remove: true });
        }}>Delete saved dashboard</button>
        <button className="primary-action" type="button" disabled={action.isPending}
          onClick={() => action.mutate({ id: item.id })}>Open saved dashboard</button>
      </div>
    </li>)}</ul>
  </section>;
}
