"use client";

import type { ReactNode } from "react";
import { AppearanceControls } from "./appearance-controls";
import { AccountControls } from "./account-controls";
import { ContentPanel, PageFrame } from "./page-frame";
import { useLocale } from "@/lib/locale";

export function LocalizedSettingsContent({ children }: { children?: ReactNode }) {
  const { t } = useLocale();
  return <PageFrame title={t("settingsTitle")}>
    <div className="settings-layout">
      <AccountControls />
      <ContentPanel title={t("appearanceTitle")}><AppearanceControls /></ContentPanel>
    </div>
    {children}
  </PageFrame>;
}
