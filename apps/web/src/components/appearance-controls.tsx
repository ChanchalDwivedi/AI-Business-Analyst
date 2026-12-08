"use client";

import { Moon, Sun } from "lucide-react";
import { useAppearance } from "@/lib/appearance";

const options = [
  { value: "light", label: "Light", Icon: Sun },
  { value: "dark", label: "Dark", Icon: Moon },
] as const;

export function AppearanceControls() {
  const appearance = useAppearance((store) => store.appearance);
  const setAppearance = useAppearance((store) => store.setAppearance);

  return (
    <fieldset className="appearance-options">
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
  );
}
