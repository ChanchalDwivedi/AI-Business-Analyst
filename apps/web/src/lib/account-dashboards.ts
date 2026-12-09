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
