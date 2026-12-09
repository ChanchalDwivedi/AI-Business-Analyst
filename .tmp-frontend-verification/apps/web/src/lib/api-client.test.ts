import { HEALTH_ENDPOINTS, healthResponseSchema } from "@ai-business-analyst/shared";
import { afterEach, describe, expect, it, vi } from "vitest";
import { requestJson } from "./api-client";

afterEach(() => vi.unstubAllGlobals());

describe("requestJson", () => {
  it("validates a successful API response", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ status: "ok" })));
    await expect(requestJson(HEALTH_ENDPOINTS.ready, healthResponseSchema)).resolves.toEqual({ status: "ok" });
  });

  it("preserves the server's structured error and request ID", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json(
      { error: { code: "DATABASE_UNAVAILABLE", message: "Try again later.", request_id: "req-123" } },
      { status: 503 },
    )));
    await expect(requestJson(HEALTH_ENDPOINTS.ready, healthResponseSchema)).rejects.toMatchObject({
      status: 503, code: "DATABASE_UNAVAILABLE", requestId: "req-123",
    });
  });

  it("rejects an unexpected success response", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ status: "unknown" })));
    await expect(requestJson(HEALTH_ENDPOINTS.ready, healthResponseSchema)).rejects.toMatchObject({
      status: 200, code: "INVALID_RESPONSE",
    });
  });

  it("handles a non-JSON gateway error", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("Bad Gateway", { status: 502 })));
    await expect(requestJson(HEALTH_ENDPOINTS.ready, healthResponseSchema)).rejects.toMatchObject({
      status: 502, code: "HTTP_ERROR",
    });
  });
});
