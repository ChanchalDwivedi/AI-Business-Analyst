"use client";

import { useQuery } from "@tanstack/react-query";
import { API_PREFIX, dashboardDraftSchema, savedDashboardSchema, type DashboardDraft } from "@ai-business-analyst/shared";
import { z } from "zod";
import { accountDashboardKey, useAccount } from "./account";
import { requestJson } from "./api-client";
import type { ExportPage } from "./dashboard-export";

const endpoint = `${API_PREFIX}/dashboards` as const;

export function useSavedDashboards() {
  const email = useAccount().data?.account?.email;
  return useQuery({
    queryKey: [...accountDashboardKey, email],
    queryFn: ({ signal }) => requestJson(endpoint, z.array(savedDashboardSchema), signal),
    enabled: Boolean(email),
    retry: false,
  });
}

export function fetchAccountDashboard(id: string) {
  return requestJson(`${endpoint}/${id}`, dashboardDraftSchema);
}

export function saveAccountDashboard(draft: DashboardDraft, email: string) {
  return requestJson(`${endpoint}/${draft.id}`, savedDashboardSchema, undefined, {
    method: "PUT", body: draft, headers: { "X-Analyst-Account": encodeURIComponent(email) },
  });
}

export function deleteAccountDashboard(id: string) {
  return requestJson(`${endpoint}/${id}`, z.undefined(), undefined, { method: "DELETE" });
}

export const dashboardVersionsSchema = z.array(z.object({ version: z.number().int(), createdAt: z.string() }));
export function fetchDashboardVersions(id: string) {
  return requestJson(`${endpoint}/${id}/versions`, dashboardVersionsSchema);
}
export function restoreDashboardVersion(id: string, version: number) {
  return requestJson(`${endpoint}/${id}/versions/${version}/restore`, dashboardDraftSchema, undefined, { method: "POST" });
}
export function createDashboardShare(id: string, body: { visibility: "private" | "public"; accessMode?: "link" | "invite"; inviteEmail?: string; permission: "viewer" | "editor"; password?: string; expiresInHours?: number }) {
  return requestJson(`${endpoint}/${id}/shares`, z.object({ id: z.string(), token: z.string(), url: z.string(), visibility: z.string(), permission: z.string(), expiresAt: z.string().nullable() }), undefined, { method: "POST", body });
}
export const dashboardShareListSchema = z.array(z.object({ id: z.string(), visibility: z.string(), permission: z.string(), access_mode: z.enum(["link", "invite"]), invite_email: z.string().nullable(), expires_at: z.string().nullable(), revoked_at: z.string().nullable(), created_at: z.string() }));
export function listDashboardShares(id: string) { return requestJson(`${endpoint}/${id}/shares`, dashboardShareListSchema); }
export function revokeDashboardShare(id: string) { return requestJson(`${endpoint}/shares/${id}`, z.undefined(), undefined, { method: "DELETE" }); }
export const shareAccessHistorySchema = z.array(z.object({ accessedAt: z.string(), outcome: z.string() }));
export function getShareAccessHistory(id: string) { return requestJson(`${endpoint}/shares/${id}/access-history`, shareAccessHistorySchema); }

export async function exportAccountDashboard(pages: ExportPage[], format: "pdf" | "html") {
  let body: Blob | FormData = pages[0].image;
  const headers: Record<string, string> = { "X-Analyst-Write": "1" };
  if (pages.length === 1) headers["Content-Type"] = "image/png";
  else {
    body = new FormData();
    pages.forEach(({ image, title }, index) => {
      (body as FormData).append("pages", image, `page-${index + 1}.png`);
      (body as FormData).append("titles", title);
    });
  }
  const response = await fetch(`${endpoint}/export/${format}`, {
    method: "POST",
    headers,
    body,
    signal: AbortSignal.timeout(50_000),
  });
  if (!response.ok) {
    if (response.status === 401) throw new Error("Sign in again to export this dashboard.");
    if (response.status === 413 || response.status === 422) throw new Error("The snapshot is too large to export. Try a narrower view or filter the data.");
    throw new Error("The dashboard could not be exported.");
  }
  return response.blob();
}
