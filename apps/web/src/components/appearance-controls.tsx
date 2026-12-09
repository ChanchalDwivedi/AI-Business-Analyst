"use client";

import { Moon, Sun } from "lucide-react";
import { useAccount, useWebsiteTheme } from "@/lib/account";
import { useLocale } from "@/lib/locale";

const options = [
  { value: "light", label: "light", Icon: Sun },
  { value: "dark", label: "dark", Icon: Moon },
] as const;

export function AppearanceControls() {
  const { t } = useLocale();
  const { appearance, setAppearance, error, pending } = useWebsiteTheme();
  const account = useAccount().data?.account;

  return (
    <>
    <fieldset className="appearance-options" disabled={pending}>
      <legend className="sr-only">{t("colorTheme")}</legend>
      {options.map(({ value, label, Icon }) => (
        <label key={value} className="appearance-choice">
          <input
            className="sr-only"
            type="radio"
            name="appearance"
            value={value}
            checked={appearance === value}
            onChange={() => setAppearance(value)}
          />
          <span className="appearance-tile"><Icon aria-hidden="true" />{t(label)}</span>
        </label>
      ))}
    </fieldset>
    <p className="panel-note">{account ? t("themeAccountSaved") : t("themeBrowserSaved")}</p>
    {error && <p className="feedback" data-tone="error" role="alert">{error.message}</p>}
    </>
  );
}
