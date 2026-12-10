"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { AccountControls } from "./account-controls";
import { PageFrame } from "./page-frame";
import { useLocale } from "@/lib/locale";

export function LocalizedSettingsContent({ children }: { children?: ReactNode }) {
  const { t } = useLocale();
  return <PageFrame title={t("settingsTitle")}>
    <div className="settings-layout">
      <AccountControls />
    </div>
    <nav className="settings-security-links" aria-label="Account security and policies">
      <h2>Security and policies</h2>
      <Link href="/account-security">Account security guide</Link>
      <Link href="/privacy">Privacy policy</Link>
      <Link href="/terms">Terms of service</Link>
      <Link href="/security">Security contact</Link>
    </nav>
    {children}
  </PageFrame>;
}
