import { authPaths } from "../config/auth";
import { backendUrl } from "../config/backend";
import { sessionResponseSchema } from "../schemas/auth";
import { readResponse, request } from "./client";

export async function serverSession(cookie: string) {
  const response = await request(fetch, backendUrl(authPaths.me), {
    method: "GET",
    headers: { cookie },
  });
  return readResponse(response, 200, sessionResponseSchema);
}
