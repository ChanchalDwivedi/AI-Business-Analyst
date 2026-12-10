"use client";

import type { ReactNode } from "react";
import { useLocale } from "@/lib/locale";
import { PageFrame } from "./page-frame";

type Page = "workspace" | "upload" | "library" | "reports" | "workspaces" | "settings";

export function LocalizedPageFrame({ page, children }: { page: Page; children: ReactNode }) {
  const { t } = useLocale();
  const titleKey = ({ workspace: "dashboardWorkspaceTitle", upload: "dataUploadTitle", library: "libraryTitle", reports: "reportsTitle", workspaces: "workspacesTitle", settings: "settingsTitle" } as const)[page];
  const descriptions = { upload: "dataUploadDescription", reports: "reportsDescription", workspaces: "workspacesDescription" } as const;
  const descriptionKey = page in descriptions ? descriptions[page as keyof typeof descriptions] : undefined;
  return <PageFrame title={t(titleKey)} description={descriptionKey ? t(descriptionKey) : undefined}>{children}</PageFrame>;
}
