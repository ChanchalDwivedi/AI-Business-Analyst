"use client";

import { HEALTH_ENDPOINTS, healthResponseSchema } from "@ai-business-analyst/shared";
import { useQuery } from "@tanstack/react-query";
import { RotateCw } from "lucide-react";
import { requestJson } from "@/lib/api-client";
import { useLocale } from "@/lib/locale";

export function ServiceStatus() {
  const { t } = useLocale();
  const status = useQuery({
    queryKey: ["health", "ready"],
    queryFn: ({ signal }) => requestJson(HEALTH_ENDPOINTS.ready, healthResponseSchema, signal),
    retry: false,
    staleTime: 15_000,
    refetchInterval: 30_000,
  });
  const label = status.isFetching ? t("checkingService") : status.isError ? t("serviceUnavailable") : t("serviceLive");
  const state = status.isFetching ? "pending" : status.isError ? "offline" : "online";

  return (
    <div className="service-status">
      <span className="status-label" data-state={state} role="status" title={label}>
        <span className="status-dot" aria-hidden="true" />{label}
      </span>
      {state === "offline" && (
        <button className="icon-button" type="button" aria-label={t("checkServiceAgain")} disabled={status.isFetching} onClick={() => void status.refetch()}>
          <RotateCw size={15} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
