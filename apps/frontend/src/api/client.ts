import { apiErrorSchema } from "../schemas/api";
import type { ZodType } from "zod";

export class ApiError extends Error {
  constructor(readonly code: string, readonly status?: number, readonly fields: string[] = [], readonly retryAfterSeconds?: number) {
    super(code);
  }
}

export async function request(
  fetcher: typeof fetch,
  url: string,
  options: RequestInit,
): Promise<Response> {
  let response: Response;
  try {
    response = await fetcher(url, { ...options, credentials: "include", cache: "no-store", redirect: "error" });
  } catch {
    throw new ApiError("NETWORK_ERROR");
  }

  if (!response.ok) {
    const error = apiErrorSchema.safeParse(await response.json().catch(() => undefined));
    const retryAfter = response.headers.get("retry-after");
    throw new ApiError(
      error.success ? error.data.error.code : "INVALID_RESPONSE",
      response.status,
      error.success ? Object.keys(error.data.error.fields ?? {}) : [],
      retryAfter && /^\d+$/u.test(retryAfter) ? Number(retryAfter) : undefined,
    );
  }
  return response;
}

export async function readResponse<T>(response: Response, status: number, schema: ZodType<T>): Promise<T> {
  if (response.status !== status) throw new ApiError("INVALID_RESPONSE");
  const result = schema.safeParse(await response.json().catch(() => undefined));
  if (!result.success) throw new ApiError("INVALID_RESPONSE");
  return result.data;
}
