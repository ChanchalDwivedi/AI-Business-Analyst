import {
  dashboardDraftSchema, datasetSchema, type DashboardDraft, type DashboardTheme, type Dataset,
} from "@ai-business-analyst/shared";
import Papa from "papaparse";
import { z } from "zod";

export const dashboardThemes = {
  minimal: { name: "Minimal Light", description: "White surfaces and crisp blue", colors: ["#2563eb", "#0e7490", "#6d28d9"] },
  dark: { name: "Dark Mode", description: "Deep navy and electric accents", colors: ["#58a5ff", "#cf96ff", "#46e1e2"] },
  glass: { name: "Glassmorphism", description: "Frosted layers and lilac", colors: ["#6839c3", "#116492", "#a51d75"] },
  neumorphic: { name: "Neumorphism", description: "Soft raised surfaces", colors: ["#365e92", "#6a4789", "#30746d"] },
  corporate: { name: "Corporate Professional", description: "Navy structure and clean grids", colors: ["#20579b", "#007267", "#705021"] },
  gradient: { name: "Gradient Modern", description: "Violet, pink and cyan", colors: ["#6029c1", "#bc2969", "#086e8f"] },
  pastel: { name: "Pastel", description: "Lavender, mint and blush", colors: ["#8d429d", "#17675e", "#a34e33"] },
  brutalist: { name: "Brutalist", description: "Hard edges and bold yellow", colors: ["#171717", "#ab3b13", "#2944ae"] },
} satisfies Record<DashboardTheme, {name: string; description: string; colors: string[]}>;

export function parseDataset(name: string, text: string): Dataset {
  return parseDelimitedDataset(name, text).dataset;
}

export function parseDelimitedDataset(name: string, text: string) {
  const result = Papa.parse<string[]>(text, {
    delimiter: /\.tsv$/i.test(name) ? "\t" : undefined,
    delimitersToGuess: [",", "\t", ";", "|"],
    skipEmptyLines: "greedy",
  });
  const [header, ...rows] = result.data;
  const columns = header?.map((value) => value.trim());
  const encodingError = text.includes("\0");
  if (encodingError || result.errors.some(({ code }) => code !== "UndetectableDelimiter")
    || !columns || !datasetSchema.safeParse({ name, columns, rows }).success) {
    throw new Error("Use a delimited file with unique headers, 1–30 columns, and 1–3,000 rows. Each row must match the headers.");
  }
  return { dataset: { name, columns, rows }, delimiter: result.meta.delimiter };
}

export function numericValue(value: string) {
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value.trim())) return undefined;
  const number = Number(value);
  return Number.isFinite(number) ? number : undefined;
}

export function numericColumns(dataset: Dataset) {
  return dataset.columns.flatMap((_, index) => {
    const values = dataset.rows.map((row) => row[index].trim()).filter(Boolean);
    return values.length && values.every((value) => numericValue(value) !== undefined) ? [index] : [];
  });
}

const savedKey = "ai-business-analyst.dashboard-drafts.v1";
const savedExpiryKey = "ai-business-analyst.dashboard-drafts-retire-at";
const activeKey = "ai-business-analyst.active-dashboard.v1";
const accountDraftKey = "ai-business-analyst.active-account-dashboard";
export const guestDraftLifetime = 24 * 60 * 60 * 1000;
const activeDraftSchema = z.strictObject({
  owner: z.string().min(1).max(254).nullable(),
  expiresAt: z.number().int().positive().nullable(),
  draft: dashboardDraftSchema,
});
const sharedDraftKey = "ai-business-analyst.active-workspace-dashboard.v1";
const sharedDraftSchema = z.strictObject({ email: z.string(), workspaceId: z.uuid(), dashboardId: z.uuid() });
const themeKey = "ai-business-analyst.dashboard-theme.v1";

export function readSavedDrafts() {
  try {
    retireLegacyDrafts();
    return z.array(dashboardDraftSchema).max(20).parse(JSON.parse(localStorage.getItem(savedKey) ?? "[]"));
  } catch {
    return [];
  }
}

function retireLegacyDrafts() {
  if (localStorage.getItem(savedKey) === null) return;
  let cutoff = localStorage.getItem(savedExpiryKey);
  if (cutoff === null) {
    cutoff = String(Date.now() + guestDraftLifetime);
    localStorage.setItem(savedExpiryKey, cutoff);
  }
  if (!Number.isFinite(Number(cutoff)) || Date.now() >= Number(cutoff)) {
    localStorage.removeItem(savedKey);
    localStorage.removeItem(savedExpiryKey);
  }
}

export function cleanTemporaryDashboardStorage() {
  readActiveRecord();
  try { retireLegacyDrafts(); } catch { /* Browser storage may be unavailable. */ }
}

export function deleteDraft(id: string) {
  const remaining = readSavedDrafts().filter((draft) => draft.id !== id);
  if (remaining.length) localStorage.setItem(savedKey, JSON.stringify(remaining));
  else localStorage.removeItem(savedKey);
}

function readActiveRecord() {
  try {
    const raw = sessionStorage.getItem(activeKey);
    if (raw === null) return null;
    const payload: unknown = JSON.parse(raw);
    const existing = activeDraftSchema.safeParse(payload);
    if (existing.success) {
      if (existing.data.expiresAt !== null && Date.now() >= existing.data.expiresAt) {
        sessionStorage.removeItem(activeKey);
        return null;
      }
      if (existing.data.expiresAt === null) {
        const migrated = { ...existing.data, expiresAt: Date.now() + guestDraftLifetime };
        sessionStorage.setItem(activeKey, JSON.stringify(migrated));
        return migrated;
      }
      return existing.data;
    }
    const legacy = dashboardDraftSchema.parse(payload);
    const owner = sessionStorage.getItem(accountDraftKey);
    const record = { draft: legacy, owner, expiresAt: Date.now() + guestDraftLifetime };
    sessionStorage.setItem(activeKey, JSON.stringify(record));
    sessionStorage.removeItem(accountDraftKey);
    return record;
  } catch {
    try { sessionStorage.removeItem(activeKey); } catch { /* The store is inaccessible. */ }
    return null;
  }
}

export function readActiveDraft(email?: string) {
  const record = readActiveRecord();
  return record && (!record.owner || record.owner === email) ? record.draft : null;
}

export function readGuestDraft() {
  const record = readActiveRecord();
  return record?.owner === null ? record.draft : null;
}

export function activeDraftExpiry(id: string) {
  const record = readActiveRecord();
  return record?.draft.id === id ? record.expiresAt : null;
}

export function rememberActiveDraft(draft: DashboardDraft, email?: string, preserveExpiry = false) {
  const record = readActiveRecord();
  const existing = record?.draft.id === draft.id ? record : null;
  const expiresAt = preserveExpiry && existing?.expiresAt ? existing.expiresAt : Date.now() + guestDraftLifetime;
  sessionStorage.setItem(activeKey, JSON.stringify({ draft, owner: email ?? null, expiresAt }));
  sessionStorage.removeItem(sharedDraftKey);
  sessionStorage.removeItem(accountDraftKey);
}

export function rememberWorkspaceDashboard(email: string, workspaceId: string, dashboardId: string) {
  sessionStorage.setItem(sharedDraftKey, JSON.stringify({ email, workspaceId, dashboardId }));
}

export function readWorkspaceDashboard(email?: string) {
  try {
    const shared = sharedDraftSchema.parse(JSON.parse(sessionStorage.getItem(sharedDraftKey) ?? "null"));
    return shared.email === email ? shared : null;
  } catch {
    return null;
  }
}

export function clearActiveDraft() {
  try {
    sessionStorage.removeItem(activeKey);
    sessionStorage.removeItem(accountDraftKey);
    sessionStorage.removeItem(sharedDraftKey);
  } catch {
    // A blocked store contains no accessible in-progress draft.
  }
}

export function readDashboardTheme(): DashboardTheme {
  try {
    const value = localStorage.getItem(themeKey);
    return value && Object.hasOwn(dashboardThemes, value) ? value as DashboardTheme : "minimal";
  } catch {
    return "minimal";
  }
}

export function rememberDashboardTheme(theme: DashboardTheme) {
  localStorage.setItem(themeKey, theme);
}
