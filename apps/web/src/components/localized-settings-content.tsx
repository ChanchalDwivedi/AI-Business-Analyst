"use client";

import type { ReactNode } from "react";
import { AccountControls } from "./account-controls";
import { AppearanceControls } from "./appearance-controls";
import { PageFrame } from "./page-frame";
import { useLocale } from "@/lib/locale";

export function LocalizedSettingsContent({ children }: { children?: ReactNode }) {
  const { t } = useLocale();
  return <PageFrame title={t("settingsTitle")}>
    <div className="settings-layout">
      <section className="account-panel" aria-labelledby="appearance-heading">
        <h2 id="appearance-heading">{t("appearanceTitle")}</h2>
        <AppearanceControls />
      </section>
      <AccountControls />
    </div>
    {children}
  </PageFrame>;
}
