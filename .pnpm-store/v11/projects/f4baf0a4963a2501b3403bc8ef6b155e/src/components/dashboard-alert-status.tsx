"use client";

import { useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { API_PREFIX } from "@ai-business-analyst/shared";
import { requestJson } from "@/lib/api-client";
import { useLocale } from "@/lib/locale";

const status = z.object({ evaluatedAt: z.string(), observedValue: z.number().nullable(), outcome: z.enum(["triggered", "clear", "error"]), message: z.string().nullable() });
const alerts = z.array(z.object({ id: z.string(), metricName: z.string(), direction: z.enum(["above", "below"]), threshold: z.number(), target: z.number().nullable(), enabled: z.boolean(), notifyInApp: z.boolean(), latestEvaluation: status.nullable().optional() }));

export function DashboardAlertStatus({ dashboardId }: { dashboardId: string }) {
  const { t } = useLocale();
  const result = useQuery({
    queryKey: ["analyst", "alerts", "dashboard", dashboardId],
    queryFn: () => requestJson(`${API_PREFIX}/analyst/alerts?dashboardId=${encodeURIComponent(dashboardId)}`, alerts),
    retry: false,
  });
  if (result.isPending || result.isError || !result.data?.some((item) => item.enabled && item.notifyInApp)) return null;
  return <section className="analyst-alert-status" aria-label={t("latestEvaluation")}>
    <h3>{t("latestEvaluation")}</h3>
    {result.data.filter((item) => item.enabled && item.notifyInApp).map((alert) => {
      const latest = alert.latestEvaluation;
      return <p key={alert.id}><strong>{alert.metricName}:</strong> {t(alert.direction)} {t("threshold")} {alert.threshold}{alert.target != null ? ` · ${t("target")} ${alert.target}` : ""} · {latest ? `${t(latest.outcome)} · ${latest.observedValue ?? "—"} · ${new Date(latest.evaluatedAt).toLocaleString()}` : t("notEvaluated")}{latest?.message ? ` · ${latest.message}` : ""}</p>;
    })}
  </section>;
}
