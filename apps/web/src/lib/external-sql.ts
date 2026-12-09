import {
  API_PREFIX, sqlCatalogSchema, sqlConnectionSchema, sqlPreviewSchema, sqlQueryResultSchema, sqlSourceSchema,
  type SqlConnectionInput, type SqlSelection,
} from "@ai-business-analyst/shared";
import { z } from "zod";
import { requestJson } from "./api-client";

const endpoint = `${API_PREFIX}/external-connections` as const;
const ok = z.strictObject({ ok: z.literal(true) });
const saved = z.object({ id: z.uuid(), name: z.string(), row_count: z.number().int().positive() });
const headers = (email: string) => ({ "X-Analyst-Account": encodeURIComponent(email) });
const requestOptions = (email: string) => ({ method: "POST", timeoutMs: 30_000, headers: headers(email) } as const);

export const listConnections = (signal?: AbortSignal) => requestJson(endpoint, z.array(sqlConnectionSchema), signal);
export const listSources = (signal?: AbortSignal) => requestJson(`${endpoint}/imports`, z.array(sqlSourceSchema), signal);
export const testConnection = (email: string, body: SqlConnectionInput) =>
  requestJson(`${endpoint}/test`, ok, undefined, { ...requestOptions(email), body });
export const saveConnection = (email: string, id: string, body: SqlConnectionInput) =>
  requestJson(`${endpoint}/${id}`, sqlConnectionSchema, undefined, { ...requestOptions(email), method: "PUT", body });
export const deleteConnection = (email: string, id: string) =>
  requestJson(`${endpoint}/${id}`, z.undefined(), undefined, { method: "DELETE", headers: headers(email) });
export const discoverTables = (email: string, id: string) =>
  requestJson(`${endpoint}/${id}/discover`, sqlCatalogSchema, undefined, requestOptions(email));
export const previewTable = (email: string, id: string, body: SqlSelection) =>
  requestJson(`${endpoint}/${id}/preview`, sqlPreviewSchema, undefined, { ...requestOptions(email), body });
export const importTable = (email: string, id: string, body: SqlSelection) =>
  requestJson(`${endpoint}/${id}/import`, saved, undefined, { ...requestOptions(email), body });
export const refreshSource = (email: string, id: string) =>
  requestJson(`${endpoint}/imports/${id}/refresh`, saved, undefined, requestOptions(email));
export const executeSqlQuery = (email: string, id: string, query: string, limit = 1000) =>
  requestJson(`${endpoint}/${id}/query`, sqlQueryResultSchema, undefined, { ...requestOptions(email), body: { query, limit } });
export const queryHistorySchema = z.array(z.object({ id: z.uuid(), query: z.string(), createdAt: z.string() }));
export const fetchQueryHistory = (email: string, id: string, signal?: AbortSignal) =>
  requestJson(`${endpoint}/${id}/query-history`, queryHistorySchema, signal, { headers: headers(email) });
