"use client";

import { Moon, Sun } from "lucide-react";
import { useWebsiteTheme } from "@/lib/account";
import { useLocale } from "@/lib/locale";

export function ThemeSwitcher() {
  const { t } = useLocale();
  const { appearance, setAppearance, error, pending } = useWebsiteTheme();
  const dark = appearance === "dark";
  const label = dark ? t("switchToLightMode") : t("switchToDarkMode");
  const Icon = dark ? Moon : Sun;

  return (
    <div className="theme-switcher">
    <button
      type="button"
      className="icon-button"
      aria-label={t("darkModeLabel")}
      aria-pressed={dark}
      disabled={pending}
      title={label}
      onClick={() => setAppearance(dark ? "light" : "dark")}
    >
      <Icon size={19} aria-hidden="true" />
    </button>
    {error && <span className="theme-switcher-error" role="alert">{t("themeSaveError")}</span>}
    </div>
  );
}
