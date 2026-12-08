import * as z from "zod";

export const API_PREFIX = "/api/v1";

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
