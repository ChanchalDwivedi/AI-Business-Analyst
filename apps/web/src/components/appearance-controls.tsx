"use client";

import { Moon, Sun } from "lucide-react";
import { useAccount, useWebsiteTheme } from "@/lib/account";

const options = [
  { value: "light", label: "Light", Icon: Sun },
  { value: "dark", label: "Dark", Icon: Moon },
] as const;

export function AppearanceControls() {
  const { appearance, setAppearance, error, pending } = useWebsiteTheme();
  const account = useAccount().data?.account;

  return (
    <>
    <fieldset className="appearance-options" disabled={pending}>
      <legend className="sr-only">Color theme</legend>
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
          <span className="appearance-tile"><Icon aria-hidden="true" />{label}</span>
        </label>
      ))}
    </fieldset>
    <p className="panel-note">{account ? "Theme choices are saved to your account." : "Your theme is saved in this browser."}</p>
    {error && <p className="feedback" data-tone="error" role="alert">{error.message}</p>}
    </>
  );
}
