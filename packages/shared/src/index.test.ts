import { describe, expect, it } from "vitest";

import { apiErrorSchema, HEALTH_ENDPOINTS, healthResponseSchema } from "./index";

describe("health API contract", () => {
  it("uses the versioned API namespace", () => {
    expect(HEALTH_ENDPOINTS).toEqual({
      live: "/api/v1/health/live",
      ready: "/api/v1/health/ready",
    });
  });

  it("accepts the ready state and rejects unexpected status or fields", () => {
    expect(healthResponseSchema.safeParse({ status: "ok" }).success).toBe(true);
    expect(healthResponseSchema.safeParse({ status: "unavailable" }).success).toBe(
      false,
    );
    expect(
      healthResponseSchema.safeParse({ status: "ok", unexpected: true }).success,
    ).toBe(false);
  });

  it("requires an error envelope with a request ID", () => {
    const error = {
      code: "service_unavailable",
      message: "The database is not ready.",
      request_id: "1234",
    };

    expect(apiErrorSchema.safeParse({ error }).success).toBe(true);
    expect(apiErrorSchema.safeParse(error).success).toBe(false);
    expect(
      apiErrorSchema.safeParse({ error: { ...error, request_id: "" } }).success,
    ).toBe(false);
  });
});
