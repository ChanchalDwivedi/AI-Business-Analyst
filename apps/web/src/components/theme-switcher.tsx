"use client";

import { Moon, Sun } from "lucide-react";
import { useWebsiteTheme } from "@/lib/account";

export function ThemeSwitcher() {
  const { appearance, setAppearance, error, pending } = useWebsiteTheme();
  const dark = appearance === "dark";
  const Icon = dark ? Moon : Sun;

  return (
    <div className="theme-switcher">
    <button
      type="button"
      className="icon-button"
      aria-label="Dark mode"
      aria-pressed={dark}
      disabled={pending}
      title={dark ? "Switch to light mode" : "Switch to dark mode"}
      onClick={() => setAppearance(dark ? "light" : "dark")}
    >
      <Icon size={19} aria-hidden="true" />
    </button>
    {error && <span className="theme-switcher-error" role="alert">Theme couldn’t be saved. Try again.</span>}
    </div>
  );
}
