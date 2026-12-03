import { authPagePath, testReturnPath } from "../components/auth/route-access";
import { TEST_RETURN_PARAM } from "./test-flow";

export function legalDocumentPath(document: "/privacy" | "/consent", from: string) {
  return `${document}?${new URLSearchParams({ from })}`;
}

export function legalReturnPath(from: string | string[] | undefined) {
  if (typeof from !== "string") return "/";
  if (testReturnPath(from) || /^\/e\/[a-z0-9]+(?:-[a-z0-9]+)*(?:\?preview=events)?$/u.test(from)) return from;
  if (from === "/register" || from === "/login") return from;
  if (from.startsWith("/register?")) {
    const query = new URLSearchParams(from.slice("/register?".length));
    const next = testReturnPath(query.get(TEST_RETURN_PARAM) ?? undefined);
    if (query.size === 1 && next) return authPagePath("/register", next);
  }
  return "/";
}
