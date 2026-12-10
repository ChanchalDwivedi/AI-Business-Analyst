import { API_PREFIX, apiErrorSchema, datasetSchema, type Dataset } from "@ai-business-analyst/shared";
import { z } from "zod";
import { parseDelimitedDataset } from "./dashboards";
import { requestJson } from "./api-client";

export const fileExtensions = [".csv", ".tsv", ".xls", ".xlsx", ".pdf"];
const mib = 1024 * 1024;
const imports = `${API_PREFIX}/imports` as const;
const datasets = `${API_PREFIX}/datasets` as const;
const resultSchema = z.object({
  dataset: datasetSchema.nullable(),
  sheets: z.array(z.string()),
  details: z.string(),
});
const summarySchema = z.object({ id: z.uuid(), name: z.string(), row_count: z.number().int().positive() });
const savedListSchema = z.array(summarySchema);
export type ImportResult = z.infer<typeof resultSchema>;
export type DatasetSummary = z.infer<typeof summarySchema>;

function progress(event: ProgressEvent, report: (percent: number) => void) {
  if (event.lengthComputable && event.total > 0) report(Math.round(event.loaded / event.total * 100));
}

function readFile(file: File, report: (value: number) => void) {
  return new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new FileReader();
    reader.onprogress = (event) => progress(event, report);
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(new Error("The browser could not read this file."));
    reader.readAsArrayBuffer(file);
  });
}

function decode(buffer: ArrayBuffer) {
  const bytes = new Uint8Array(buffer);
  const bom = bytes[0] === 0xff && bytes[1] === 0xfe ? "utf-16le"
    : bytes[0] === 0xfe && bytes[1] === 0xff ? "utf-16be" : "utf-8";
  try {
    return { text: new TextDecoder(bom, { fatal: true }).decode(buffer), encoding: bom };
  } catch {
    if (bom !== "utf-8") throw new Error("The file contains invalid UTF-16 text.");
    return { text: new TextDecoder("windows-1252").decode(buffer), encoding: "windows-1252" };
  }
}

function upload(file: File, report: (value: number) => void, sheet?: string) {
  return new Promise<ImportResult>((resolve, reject) => {
    const query = new URLSearchParams({ filename: file.name });
    if (sheet !== undefined) query.set("sheet", sheet);
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${imports}?${query}`);
    xhr.responseType = "json";
    xhr.timeout = 55_000;
    xhr.setRequestHeader("Content-Type", "application/octet-stream");
    xhr.setRequestHeader("X-Analyst-Write", "1");
    xhr.upload.onprogress = (event) => progress(event, report);
    xhr.upload.onload = () => report(100);
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        const result = resultSchema.safeParse(xhr.response);
        if (result.success) return resolve(result.data);
      }
      const problem = apiErrorSchema.safeParse(xhr.response);
      const message = problem.success ? problem.data.error.message
        : xhr.status >= 500 ? "The import service is unavailable. Try again when the service is back online."
          : "The file could not be imported.";
      reject(new Error(message));
    };
    xhr.onerror = () => reject(new Error("The import service could not be reached."));
    xhr.ontimeout = () => reject(new Error("Import timed out. Try a smaller file."));
    xhr.send(file);
  });
}

export async function importFile(file: File, report: (value: number) => void, sheet?: string): Promise<ImportResult> {
  const extension = file.name.match(/\.[^.]+$/)?.[0].toLowerCase();
  if (!extension || !fileExtensions.includes(extension)) throw new Error("Choose a CSV, TSV, XLS, XLSX, or PDF file.");
  const delimited = extension === ".csv" || extension === ".tsv";
  const limit = delimited ? 1 : 8;
  if (file.size === 0 || file.size > limit * mib) throw new Error(`Choose a nonempty file up to ${limit} MiB.`);
  if (!delimited) return upload(file, report, sheet);
  const { text, encoding } = decode(await readFile(file, report));
  const { dataset, delimiter } = parseDelimitedDataset(file.name, text);
  if (new Blob([JSON.stringify(dataset)]).size > 2 * mib) {
    throw new Error("Normalized data exceeds 2 MiB. Import a smaller file.");
  }
  return { dataset, sheets: [], details: `${encoding.toUpperCase()} · ${delimiter === "\t" ? "Tab" : delimiter === "," ? "Comma" : delimiter} delimiter` };
}

export const listDatasets = (signal?: AbortSignal) => requestJson(datasets, savedListSchema, signal);
export const openDataset = (id: string) => requestJson(`${datasets}/${id}`, datasetSchema);
export const saveDataset = (id: string, dataset: Dataset, email: string, label?: string) =>
  requestJson(`${datasets}/${id}`, summarySchema, undefined, {
    method: "PUT", body: dataset, headers: {
      "X-Analyst-Account": encodeURIComponent(email),
      ...(label ? { "X-Analyst-Version-Label": encodeURIComponent(label) } : {}),
    },
  });
export const listDatasetVersions = (id: string, signal?: AbortSignal) =>
  requestJson(`${datasets}/${id}/versions`, z.array(z.object({
    id: z.uuid(), created_at: z.string(), label: z.string(),
  })), signal);
export const openDatasetVersion = (id: string, versionId: string) =>
  requestJson(`${datasets}/${id}/versions/${versionId}`, datasetSchema);
export const removeDataset = (id: string) =>
  requestJson(`${datasets}/${id}`, z.undefined(), undefined, { method: "DELETE" });
