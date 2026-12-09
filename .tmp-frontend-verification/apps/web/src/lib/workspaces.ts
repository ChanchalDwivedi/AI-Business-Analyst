"use client";

import { useQuery } from "@tanstack/react-query";
import {
  API_PREFIX, dashboardDraftSchema, savedDashboardSchema, workspaceMemberSchema, workspaceSchema,
  type DashboardDraft, type WorkspaceRole,
} from "@ai-business-analyst/shared";
import { z } from "zod";
import { useAccount } from "./account";
import { requestJson } from "./api-client";

const endpoint = `${API_PREFIX}/workspaces` as const;
export const workspaceKey = ["workspaces"] as const;
export const roleLabels: Record<WorkspaceRole, string> = { admin: "Admin", editor: "Editor", viewer: "Viewer" };

export function useWorkspaces() {
  const email = useAccount().data?.account?.email;
  return useQuery({
    queryKey: [...workspaceKey, email],
    queryFn: ({ signal }) => requestJson(endpoint, z.array(workspaceSchema), signal),
    enabled: Boolean(email),
    retry: false,
  });
}

export function useWorkspaceMembers(workspaceId: string, email: string) {
  return useQuery({
    queryKey: [...workspaceKey, email, workspaceId, "members"],
    queryFn: ({ signal }) => requestJson(`${endpoint}/${workspaceId}/members`, z.array(workspaceMemberSchema), signal),
    retry: false,
  });
}

export function useWorkspaceDashboards(workspaceId: string, email: string) {
  return useQuery({
    queryKey: [...workspaceKey, email, workspaceId, "dashboards"],
    queryFn: ({ signal }) => requestJson(`${endpoint}/${workspaceId}/dashboards`, z.array(savedDashboardSchema), signal),
    retry: false,
  });
}

export function createWorkspace(name: string) {
  return requestJson(endpoint, workspaceSchema, undefined, { method: "POST", body: { name } });
}

export function renameWorkspace(id: string, name: string) {
  return requestJson(`${endpoint}/${id}`, workspaceSchema, undefined, { method: "PUT", body: { name } });
}

export function changeWorkspaceMember(id: string, email: string, role?: WorkspaceRole) {
  return requestJson(`${endpoint}/${id}/members`, z.undefined(), undefined, {
    method: role ? "PUT" : "DELETE", body: role ? { email, role } : { email },
  });
}

export function openWorkspaceDashboard(workspaceId: string, dashboardId: string, signal?: AbortSignal) {
  return requestJson(`${endpoint}/${workspaceId}/dashboards/${dashboardId}`, dashboardDraftSchema, signal);
}

export function saveWorkspaceDashboard(workspaceId: string, draft: DashboardDraft) {
  return requestJson(`${endpoint}/${workspaceId}/dashboards/${draft.id}`, savedDashboardSchema, undefined, {
    method: "PUT", body: draft,
  });
}

export function deleteWorkspaceDashboard(workspaceId: string, dashboardId: string) {
  return requestJson(`${endpoint}/${workspaceId}/dashboards/${dashboardId}`, z.undefined(), undefined, { method: "DELETE" });
}
