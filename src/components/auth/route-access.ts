import type { Role } from "../../types/auth";

export type ProtectedArea = "account" | "admin";
export const authDecisionHeader = "x-webtest-auth";

export function roleHome(role: Role) {
  return role === "admin" ? "/admin/events" : "/me";
}

export function accessFor(area: ProtectedArea, role: Role | null) {
  if (!role) return "/login";
  if (area === "admin" && role !== "admin") return "/me";
  return "allow";
}
