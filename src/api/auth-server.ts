import { authPaths } from "../config/auth";
import { sessionResponseSchema } from "../schemas/auth";
import { ApiError, readResponse, request } from "./client";

export async function serverSession(cookie: string) {
  const origin = process.env.AUTH_API_ORIGIN;
  if (!origin) throw new ApiError("NETWORK_ERROR");
  const url = new URL(origin);
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) {
    throw new ApiError("NETWORK_ERROR");
  }
  const response = await request(fetch, new URL(authPaths.me, url).href, {
    method: "GET",
    headers: { cookie },
  });
  return readResponse(response, 200, sessionResponseSchema);
}
