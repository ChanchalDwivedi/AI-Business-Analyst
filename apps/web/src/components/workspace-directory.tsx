"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { workspaceRoleSchema, type SessionState, type Workspace } from "@ai-business-analyst/shared";
import { sessionKey, useAccount } from "@/lib/account";
import { dashboardThemes, rememberWorkspaceDashboard } from "@/lib/dashboards";
import { useLocale } from "@/lib/locale";
import {
  changeWorkspaceMember, createWorkspace, deleteWorkspaceDashboard, renameWorkspace,
  useWorkspaceDashboards, useWorkspaceMembers, useWorkspaces, workspaceKey,
} from "@/lib/workspaces";

function formText(event: FormEvent<HTMLFormElement>, name: string) {
  return String(new FormData(event.currentTarget).get(name) ?? "").trim();
}

export function WorkspaceDirectory() {
  const { t } = useLocale();
  const account = useAccount();
  const workspaces = useWorkspaces();
  const client = useQueryClient();
  const [selection, setSelection] = useState("");
  const create = useMutation({
    mutationFn: createWorkspace,
    onSuccess: async (workspace) => {
      setSelection(workspace.id);
      await client.invalidateQueries({ queryKey: workspaceKey });
    },
  });

  const email = account.data?.account?.email;
  if (account.isPending) return <p role="status">{t("checkingSession")}</p>;
  if (account.isError) return <p className="feedback" data-tone="error" role="alert">{account.error.message}</p>;
  if (!email) return <div className="workspace-card workspace-sign-in">
    <p>{t("signInWorkspaces")}</p>
    <Link className="primary-action" href="/settings">{t("goSettings")}</Link>
  </div>;

  const list = workspaces.data ?? [];
  const active = list.find((workspace) => workspace.id === selection) ?? list[0];

  return <div className="workspace-directory">
    <section className="workspace-card" aria-labelledby="workspace-list-heading">
      <h2 id="workspace-list-heading">{t("yourWorkspaces")}</h2>
      {workspaces.isLoading && <p role="status">{t("loadingWorkspaces")}</p>}
      {workspaces.data?.length === 0 && <p>{t("noWorkspaces")}</p>}
      {list.length > 0 && <ul className="workspace-list">
        {list.map((workspace) => <li key={workspace.id}>
          <button className="workspace-select" type="button" aria-pressed={workspace.id === active?.id} onClick={() => setSelection(workspace.id)}>
            <span>{workspace.name}</span><span className="workspace-role">{t(`role${workspace.role[0].toUpperCase()}${workspace.role.slice(1)}` as "roleAdmin" | "roleEditor" | "roleViewer")}</span>
          </button>
        </li>)}
      </ul>}
      <form className="workspace-inline-form workspace-create" onSubmit={(event) => {
        event.preventDefault();
        const name = formText(event, "name");
        const form = event.currentTarget;
        if (name) create.mutate(name, { onSuccess: () => form.reset() });
      }}>
        <label className="form-label">{t("newWorkspaceName")}<input className="form-control" name="name" maxLength={80} required /></label>
        <button className="primary-action" type="submit" disabled={create.isPending}>{t("createWorkspace")}</button>
      </form>
      {(create.error ?? workspaces.error) && <p className="feedback" data-tone="error" role="alert">{(create.error ?? workspaces.error)?.message}</p>}
    </section>
    {active && <WorkspaceDetails key={active.id} workspace={active} email={email} />}
  </div>;
}

function WorkspaceDetails({ workspace, email }: {workspace: Workspace; email: string}) {
  const { t } = useLocale();
  const { id, name, role } = workspace;
  const canAdmin = role === "admin";
  const client = useQueryClient();
  const router = useRouter();
  const members = useWorkspaceMembers(id, email);
  const dashboards = useWorkspaceDashboards(id, email);
  const change = useMutation({
    mutationFn: (operation: () => Promise<unknown>) => operation(),
    onSuccess: () => client.invalidateQueries({ queryKey: workspaceKey }),
  });

  function open(dashboardId: string) {
    if (client.getQueryData<SessionState>(sessionKey)?.account?.email !== email) return;
    rememberWorkspaceDashboard(email, id, dashboardId);
    router.push("/workspace");
  }

  return <div className="workspace-details">
    <section className="workspace-card">
      <div className="workspace-card-heading"><h2>{name}</h2><span className="workspace-role">{t(`role${role[0].toUpperCase()}${role.slice(1)}` as "roleAdmin" | "roleEditor" | "roleViewer")}</span></div>
      {canAdmin && <form key={name} className="workspace-inline-form" onSubmit={(event) => {
        event.preventDefault();
        const nextName = formText(event, "name");
        if (nextName) change.mutate(() => renameWorkspace(id, nextName));
      }}>
        <label className="form-label">{t("workspaceName")}<input className="form-control" name="name" defaultValue={name} maxLength={80} required /></label>
        <button className="dashboard-secondary" type="submit" disabled={change.isPending}>{t("renameWorkspace")}</button>
      </form>}
      {change.error && <p role="alert" className="feedback" data-tone="error">{change.error.message}</p>}
    </section>

    <section className="workspace-card" aria-labelledby="workspace-members-heading">
      <h3 id="workspace-members-heading">{t("members")}</h3>
      {members.isLoading && <p role="status">{t("loadingMembers")}</p>}
      {members.error && <p role="alert">{members.error.message}</p>}
      {canAdmin && <form className="workspace-inline-form" onSubmit={(event) => {
        event.preventDefault();
        const target = formText(event, "email");
        const newRole = workspaceRoleSchema.parse(formText(event, "role"));
        const form = event.currentTarget;
        change.mutate(() => changeWorkspaceMember(id, target, newRole), { onSuccess: () => form.reset() });
      }}>
        <label className="form-label">{t("memberEmail")}<input className="form-control" type="email" name="email" autoComplete="email" maxLength={254} required /></label>
        <div className="workspace-role-field">
          <label className="form-label" htmlFor="new-workspace-role">{t("memberRole")}</label>
          <select id="new-workspace-role" className="form-control" name="role" defaultValue="viewer">
            {workspaceRoleSchema.options.map((value) => <option key={value} value={value}>{t(`role${value[0].toUpperCase()}${value.slice(1)}` as "roleAdmin" | "roleEditor" | "roleViewer")}</option>)}
          </select>
        </div>
        <button className="primary-action" type="submit" disabled={change.isPending}>{t("addMember")}</button>
      </form>}
      <ul className="workspace-list">
        {members.data?.map((member) => <li className="workspace-entry" key={member.email}>
          <div><strong>{member.email}</strong><p>{t(`role${member.role[0].toUpperCase()}${member.role.slice(1)}` as "roleAdmin" | "roleEditor" | "roleViewer")}</p></div>
          {canAdmin && <div className="dashboard-actions">
            <select className="workspace-member-role form-control" aria-label={`Role for ${member.email}`}
              value={member.role} disabled={change.isPending}
              onChange={(event) => {
                const value = workspaceRoleSchema.parse(event.target.value);
                change.mutate(() => changeWorkspaceMember(id, member.email, value));
              }}>
              {workspaceRoleSchema.options.map((value) => <option key={value} value={value}>{t(`role${value[0].toUpperCase()}${value.slice(1)}` as "roleAdmin" | "roleEditor" | "roleViewer")}</option>)}
            </select>
            <button type="button" className="dashboard-secondary" disabled={change.isPending} onClick={() => {
              if (window.confirm(`Remove ${member.email} from ${name}?`)) change.mutate(() => changeWorkspaceMember(id, member.email));
            }}>{t("removeMember")}</button>
          </div>}
        </li>)}
      </ul>
    </section>

    <section className="workspace-card" aria-labelledby="workspace-dashboards-heading">
      <h3 id="workspace-dashboards-heading">{t("sharedDashboards")}</h3>
      {dashboards.isLoading && <p role="status">{t("loadingDashboards")}</p>}
      {dashboards.error && <p role="alert">{dashboards.error.message}</p>}
      {dashboards.data?.length === 0 && <p>{t("noSharedDashboards")}</p>}
      <ul className="workspace-list">
        {dashboards.data?.map((dashboard) => <li className="workspace-entry" key={dashboard.id}>
          <div><strong>{dashboard.name}</strong><p>{dashboardThemes[dashboard.theme].name} · {dashboard.row_count} rows</p></div>
          <div className="dashboard-actions">
            {canAdmin && <button type="button" className="dashboard-secondary" disabled={change.isPending} onClick={() => {
              if (window.confirm(`Delete the shared dashboard ${dashboard.name}?`)) change.mutate(() => deleteWorkspaceDashboard(id, dashboard.id));
            }}>{t("deleteSharedDashboard")}</button>}
            <button type="button" className="primary-action" onClick={() => open(dashboard.id)}>{t("openSharedDashboard")}</button>
          </div>
        </li>)}
      </ul>
    </section>
  </div>;
}
