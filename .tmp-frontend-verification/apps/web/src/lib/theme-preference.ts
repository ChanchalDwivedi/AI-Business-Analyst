import { z } from "zod";

const appearanceSchema = z.enum(["light", "dark"]);
export type Appearance = z.infer<typeof appearanceSchema>;

export const appearanceStorageKey = "ai-business-analyst.appearance";
export const darkAppearanceQuery = "(prefers-color-scheme: dark)";

export function storedAppearance(value: string | null): Appearance | undefined {
  return appearanceSchema.safeParse(value).data;
}

export const initializeAppearance = `(() => {
  let preference;
  try { preference = localStorage.getItem(${JSON.stringify(appearanceStorageKey)}); } catch {}
  if (preference !== "light" && preference !== "dark") {
    preference = matchMedia(${JSON.stringify(darkAppearanceQuery)}).matches ? "dark" : "light";
  }
  document.documentElement.dataset.appearance = preference;
})();`;
