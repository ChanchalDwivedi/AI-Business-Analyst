import * as z from "zod";

export * from "./dashboard";
export * from "./external-sql";

export const API_PREFIX = "/api/v1";

export const accountAppearanceSchema = z.enum(["light", "dark"]);
export const sessionSchema = z.strictObject({
  account: z.strictObject({
    email: z.string(),
    appearance: accountAppearanceSchema.nullable(),
    display_name: z.string().nullable(),
  }).nullable(),
});
export type SessionState = z.infer<typeof sessionSchema>;

export const workspaceRoleSchema = z.enum(["admin", "editor", "viewer"]);
export const workspaceSchema = z.strictObject({
  id: z.uuid(),
  name: z.string(),
  role: workspaceRoleSchema,
});
export const workspaceMemberSchema = z.strictObject({
  email: z.string(),
  role: workspaceRoleSchema,
});
export type Workspace = z.infer<typeof workspaceSchema>;
export type WorkspaceRole = z.infer<typeof workspaceRoleSchema>;

export const HEALTH_ENDPOINTS = {
  live: `${API_PREFIX}/health/live`,
  ready: `${API_PREFIX}/health/ready`,
} as const;

export const healthResponseSchema = z.strictObject({
  status: z.literal("ok"),
});

export const apiErrorSchema = z.strictObject({
  error: z.strictObject({
    code: z.string().min(1),
    message: z.string().min(1),
    request_id: z.string().min(1),
  }),
});

export type HealthResponse = z.infer<typeof healthResponseSchema>;
export type ApiError = z.infer<typeof apiErrorSchema>;
