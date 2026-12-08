"use client";

import { Moon, Sun } from "lucide-react";
import { useAppearance } from "@/lib/appearance";

export function ThemeSwitcher() {
  const dark = useAppearance((store) => store.appearance === "dark");
  const setAppearance = useAppearance((store) => store.setAppearance);
  const Icon = dark ? Moon : Sun;

  return (
    <button
      type="button"
      className="icon-button"
      aria-label="Dark mode"
      aria-pressed={dark}
      title={dark ? "Switch to light mode" : "Switch to dark mode"}
      onClick={() => setAppearance(dark ? "light" : "dark")}
    >
      <Icon size={19} aria-hidden="true" />
    </button>
  );
}
