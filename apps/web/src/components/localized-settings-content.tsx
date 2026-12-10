"use client";

import type { ReactNode } from "react";
import { AccountControls } from "./account-controls";
import { PageFrame } from "./page-frame";
import { useLocale } from "@/lib/locale";

export function LocalizedSettingsContent({ children }: { children?: ReactNode }) {
  const { t } = useLocale();
  return <PageFrame title={t("settingsTitle")}>
    <div className="settings-layout">
      <AccountControls />
    </div>
    {children}
  </PageFrame>;
}
