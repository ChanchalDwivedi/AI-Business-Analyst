"use client";

import { create } from "zustand";
import {
  appearanceStorageKey,
  darkAppearanceQuery,
  storedAppearance,
  type Appearance,
} from "./theme-preference";

function applyAppearance(appearance: Appearance, animate = false) {
  const root = document.documentElement;
  if (animate) root.dataset.themeTransition = "";
  root.dataset.appearance = appearance;
}

export const useAppearance = create<{
  appearance: Appearance;
  preference?: Appearance;
  accountAppearance: Appearance | null;
  setAccountAppearance: (value: Appearance | null, animate?: boolean) => void;
  synchronize: (preference: Appearance | undefined, system: Appearance) => void;
  setAppearance: (appearance: Appearance) => void;
}>((set, get) => ({
  appearance: "light",
  accountAppearance: null,
  setAccountAppearance(value, animate = false) {
    const appearance = value ?? get().preference ?? (matchMedia(darkAppearanceQuery).matches ? "dark" : "light");
    applyAppearance(appearance, animate);
    set({ accountAppearance: value, appearance });
  },
  synchronize(preference, system) {
    const appearance = get().accountAppearance ?? preference ?? system;
    applyAppearance(appearance);
    set({ appearance, preference });
  },
  setAppearance(appearance) {
    const next = get().accountAppearance ?? appearance;
    applyAppearance(next, true);
    set({ appearance: next, preference: appearance });
    try {
      localStorage.setItem(appearanceStorageKey, appearance);
    } catch {
      // The explicit preference still takes effect for this page.
    }
  },
}));

export function observeAppearance() {
  const media = matchMedia(darkAppearanceQuery);
  const system = () => media.matches ? "dark" : "light";
  const { synchronize } = useAppearance.getState();
  let savedPreference: Appearance | undefined;

  try {
    savedPreference = storedAppearance(localStorage.getItem(appearanceStorageKey));
  } catch {
    // The system preference is available when browser storage is blocked.
  }
  synchronize(savedPreference, system());

  const onSystemChange = () => synchronize(useAppearance.getState().preference, system());
  const onStorageChange = (event: StorageEvent) => {
    if (event.storageArea === localStorage && (event.key === appearanceStorageKey || event.key === null)) {
      synchronize(storedAppearance(event.newValue), system());
    }
  };
  media.addEventListener("change", onSystemChange);
  window.addEventListener("storage", onStorageChange);

  return () => {
    media.removeEventListener("change", onSystemChange);
    window.removeEventListener("storage", onStorageChange);
  };
}
