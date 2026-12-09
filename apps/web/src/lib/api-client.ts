import { apiErrorSchema } from "@ai-business-analyst/shared";
import type { ZodType } from "zod";

export class ApiClientError extends Error {
  constructor(
    message: string,
    readonly code: string,
    readonly status?: number,
    readonly requestId?: string,
  ) {
    super(message);
    this.name = "ApiClientError";
  }
}

export async function requestJson<T>(
  path: `/api/${string}`,
  schema: ZodType<T>,
  signal?: AbortSignal,
  options?: { method?: "GET" | "POST" | "PUT" | "DELETE"; body?: unknown; timeoutMs?: number; headers?: Record<string, string> },
): Promise<T> {
  const timeout = AbortSignal.timeout(options?.timeoutMs ?? 5_000);
  const requestSignal = signal ? AbortSignal.any([signal, timeout]) : timeout;
  let response: Response;
  let payload: unknown;

  try {
    response = await fetch(path, {
      cache: "no-store",
      method: options?.method,
      headers: options ? {
        Accept: "application/json",
        ...(options.method && options.method !== "GET" ? { "X-Analyst-Write": "1" } : {}),
        ...(options.body === undefined ? {} : { "Content-Type": "application/json" }),
        ...options.headers,
      } : { Accept: "application/json" },
      body: options?.body === undefined ? undefined : JSON.stringify(options.body),
      signal: requestSignal,
    });
    if (response.headers.get("content-type")?.includes("application/json")) {
      payload = await response.json();
    }
  } catch (error) {
    if (signal?.aborted) throw error;
    if (timeout.aborted) {
      throw new ApiClientError("The service took too long to respond.", "REQUEST_TIMEOUT");
    }
    if (error instanceof SyntaxError) {
      throw new ApiClientError("The service returned an unexpected response.", "INVALID_RESPONSE");
    }
    throw new ApiClientError("The service could not be reached.", "NETWORK_ERROR");
  }

  const requestId = response.headers.get("x-request-id") ?? undefined;
  if (!response.ok) {
    const problem = apiErrorSchema.safeParse(payload);
    if (problem.success) {
      const { code, message, request_id } = problem.data.error;
      throw new ApiClientError(message, code, response.status, request_id);
    }
    throw new ApiClientError("The service is unavailable.", "HTTP_ERROR", response.status, requestId);
  }

  const result = schema.safeParse(payload);
  if (!result.success) {
    throw new ApiClientError("The service returned an unexpected response.", "INVALID_RESPONSE", response.status, requestId);
  }
  return result.data;
}
