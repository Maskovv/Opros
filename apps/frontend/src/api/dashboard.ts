import { z } from "zod";
import { apiPaths } from "../config/api-paths";
import { useAuthMocks } from "../config/auth";
import { readResponse, request } from "./client";

const itemSchema = z.strictObject({
  title: z.string().min(1),
  slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
});
const dashboardSchema = z.strictObject({ events: z.array(itemSchema), tests: z.array(itemSchema) });

export async function getDashboard() {
  if (useAuthMocks) return { events: [], tests: [] };
  const response = await request(fetch, apiPaths.dashboard, { method: "GET" });
  return readResponse(response, 200, dashboardSchema);
}
