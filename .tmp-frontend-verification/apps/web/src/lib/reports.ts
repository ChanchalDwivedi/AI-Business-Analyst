import { z } from "zod";
import { API_PREFIX } from "@ai-business-analyst/shared";
import { requestJson } from "@/lib/api-client";

export const reportTypeSchema = z.enum(["executive", "performance", "kpi", "trend", "anomaly", "forecast", "custom"]);
export const reportRequestSchema = z.object({
  type: reportTypeSchema, title: z.string().trim().min(1).max(160).optional(), workspaceId: z.string().uuid().optional(),
  sourceDatasetIds: z.array(z.string().uuid()).min(1).max(5).optional(),
  evidence: z.array(z.object({ id: z.string(), label: z.string(), detail: z.string() })).min(1).max(24),
  limitations: z.array(z.string()).max(12).default([]), sectionIds: z.array(z.string()).max(24).optional(),
  commentary: z.object({ insights: z.array(z.object({ text: z.string(), evidenceIds: z.array(z.string()) })), recommendations: z.array(z.object({ text: z.string(), evidenceIds: z.array(z.string()) })) }).optional(),
});
export type ReportRequest = z.input<typeof reportRequestSchema>;
export const reportChartSchema = z.object({ id: z.string(), title: z.string(), kind: z.enum(["bar", "line"]), labels: z.array(z.string()), values: z.array(z.number()) });
export const reportTableSchema = z.object({ id: z.string(), title: z.string(), columns: z.array(z.string()), rows: z.array(z.array(z.union([z.string(), z.number(), z.null()]))) });
export const reportDocumentSchema = z.object({ title: z.string(), reportType: reportTypeSchema, createdAt: z.string(), sections: z.array(z.object({ title: z.string(), body: z.string(), items: z.array(z.string()) })), evidence: z.array(z.object({ id: z.string(), label: z.string(), detail: z.string() })), charts: z.array(reportChartSchema).default([]), tables: z.array(reportTableSchema).default([]) });
export const reportListSchema = z.object({ reports: z.array(z.object({ id: z.string(), title: z.string(), reportType: reportTypeSchema, status: z.string(), createdAt: z.string(), completedAt: z.string().nullable(), result: reportDocumentSchema.nullable(), failure: z.string().nullable() })) });
export const scheduleListSchema = z.object({ schedules: z.array(z.object({ id: z.string(), title: z.string(), reportType: reportTypeSchema, recipients: z.array(z.string()), frequency: z.enum(["daily", "weekly", "monthly"]), nextRunAt: z.string(), enabled: z.boolean(), lastStatus: z.string().nullable(), lastError: z.string().nullable(), lastRunAt: z.string().nullable() })) });

export async function previewReport(request: ReportRequest) {
  return requestJson(`${API_PREFIX}/reports/preview`, reportDocumentSchema, undefined, { method: "POST", body: request, timeoutMs: 30_000 });
}
export async function createReport(request: ReportRequest) {
  return requestJson(`${API_PREFIX}/reports`, z.object({ id: z.string(), status: z.string(), report: reportDocumentSchema }), undefined, { method: "POST", body: request, timeoutMs: 30_000 });
}
export async function loadReports() { return requestJson(`${API_PREFIX}/reports`, reportListSchema); }
export async function loadSchedules() { return requestJson(`${API_PREFIX}/reports/schedules/list`, scheduleListSchema); }
export async function createSchedule(request: ReportRequest & { recipients: string[]; frequency: "daily" | "weekly" | "monthly" }) {
  return requestJson(`${API_PREFIX}/reports/schedules`, z.object({ id: z.string(), status: z.string(), nextRunAt: z.string() }), undefined, { method: "POST", body: request });
}
export async function deleteSchedule(id: string) {
  const response = await fetch(`${API_PREFIX}/reports/schedules/${encodeURIComponent(id)}`, { method: "DELETE", headers: { "X-Analyst-Write": "1" }, credentials: "same-origin" });
  if (!response.ok) throw new Error("Could not remove the report schedule.");
}
