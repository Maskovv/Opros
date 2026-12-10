import { isTestRunId, PREVIOUS_TEST_RUN_PARAM, PUBLIC_TEST_PATH, TEST_RETURN_PARAM } from "../../config/test-flow";
import type { Role } from "../../types/auth";

export type ProtectedArea = "account" | "admin";
export const authDecisionHeader = "x-webtest-auth";

export function roleHome(role: Role) {
  return role === "admin" ? "/admin/events" : "/me";
}

export function testReturnPath(value: string | string[] | undefined) {
  const prefix = `${PUBLIC_TEST_PATH}/`;
  if (typeof value !== "string" || !value.startsWith(prefix)) return null;
  const [slug, query, extra] = value.slice(prefix.length).split("?");
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(slug) || extra !== undefined) return null;
  if (query === undefined) return value;
  const marker = `${PREVIOUS_TEST_RUN_PARAM}=`;
  return query.startsWith(marker) && isTestRunId(query.slice(marker.length)) ? value : null;
}

export function authenticatedHome(role: Role, next: string | undefined) {
  return testReturnPath(next) ?? roleHome(role);
}

export function authPagePath(path: "/login" | "/register" | "/recover-password", next: string | undefined) {
  return next ? `${path}?${new URLSearchParams({ [TEST_RETURN_PARAM]: next })}` : path;
}

export function accessFor(area: ProtectedArea, role: Role | null) {
  if (!role) return "/login";
  if (area === "admin" && role !== "admin") return "/me";
  return "allow";
}
