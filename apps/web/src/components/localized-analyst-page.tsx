"use client";

import { AnalystTools } from "./analyst-tools";
import { useLocale } from "@/lib/locale";
import { PageFrame } from "./page-frame";

export function LocalizedAnalystPage() {
  const { t } = useLocale();
  return <PageFrame title={t("toolsTitle")} description={t("toolsDescription")}><AnalystTools /></PageFrame>;
}
