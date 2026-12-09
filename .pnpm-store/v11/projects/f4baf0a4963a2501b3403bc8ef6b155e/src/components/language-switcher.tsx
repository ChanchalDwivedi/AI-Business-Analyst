"use client";

import { useLocale } from "@/lib/locale";

export function LanguageSwitcher() {
  const { locale, setLocale, t } = useLocale();
  return <label className="language-switcher">
    <span>{t("language")}</span>
    <select className="form-control" aria-label={t("language")} value={locale}
      onChange={(event) => setLocale(event.target.value === "hi" ? "hi" : "en")}>
      <option value="en">{t("english")}</option>
      <option value="hi">{t("hindi")}</option>
    </select>
  </label>;
}
