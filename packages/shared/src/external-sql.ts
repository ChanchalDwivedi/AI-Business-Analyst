import { z } from "zod";
import { datasetSchema } from "./dashboard";

export const sqlEngineSchema = z.enum(["postgresql", "mysql"]);
export const sqlConnectionSchema = z.strictObject({
  id: z.uuid(),
  name: z.string(),
  engine: sqlEngineSchema,
  host: z.string(),
  port: z.number().int(),
  database: z.string(),
  username: z.string(),
});

export const sqlCatalogSchema = z.array(z.strictObject({
  schema_name: z.string(),
  name: z.string(),
  kind: z.enum(["table", "view"]),
  columns: z.array(z.string()),
}));

export const sqlPreviewSchema = datasetSchema.safeExtend({
  rows: z.array(z.array(z.string().max(2000)).max(30)).max(10),
});

export const sqlQueryResultSchema = z.strictObject({
  name: z.string(),
  columns: z.array(z.string().min(1).max(120)).min(1).max(30),
  rows: z.array(z.array(z.string().max(2000)).max(30)).max(3000),
}).refine((value) => new Set(value.columns).size === value.columns.length
  && value.rows.every((row) => row.length === value.columns.length));

export const sqlSourceSchema = z.strictObject({
  id: z.uuid(), name: z.string(), connection_id: z.uuid(),
});

export type SqlConnection = z.infer<typeof sqlConnectionSchema>;
export type SqlConnectionInput = Omit<SqlConnection, "id"> & { password: string };
export type SqlTable = z.infer<typeof sqlCatalogSchema>[number];
export type SqlSelection = { schema_name: string; table: string; columns: string[]; limit: number };
export type SqlQueryResult = z.infer<typeof sqlQueryResultSchema>;
