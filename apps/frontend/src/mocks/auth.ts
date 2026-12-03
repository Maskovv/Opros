import type { AuthApi } from "../api/auth";
import { ApiError } from "../api/client";
import { MOCK_CONSENT_VERSION } from "../config/auth";
import { createBrowserUuid } from "../lib/browser-uuid";
import { loginRequestSchema, registerRequestSchema, registerResponseSchema, sessionResponseSchema } from "../schemas/auth";
import type { SessionResponse } from "../types/auth";

export const mockAccounts = [
  { email: "admin@webtest.example", password: "demo-admin-2026", role: "admin", id: "d3e550d3-4519-4f39-bfe4-cdbf2af0f2e7" },
  { email: "user@webtest.example", password: "demo-user-2026", role: "user", id: "ba91bfa5-d50d-439e-8c9e-4cef617fd73f" },
] as const;

export function createMockAuth(delay = 250): AuthApi {
  const accounts = new Map<string, { password: string; user: SessionResponse["user"] }>(
    mockAccounts.map(({ email, password, id, role }) => [email, { password, user: { id, role } }]),
  );
  let session: SessionResponse | undefined;
  const wait = () => new Promise<void>((resolve) => setTimeout(resolve, delay));

  return {
    async login(input) {
      await wait();
      const result = loginRequestSchema.safeParse(input);
      if (!result.success) throw new ApiError("VALIDATION_ERROR", 400);
      const account = accounts.get(result.data.email.toLowerCase());
      if (!account || account.password !== result.data.password) throw new ApiError("INVALID_CREDENTIALS", 401);
      session = { user: account.user };
      return sessionResponseSchema.parse(session);
    },
    async register(input) {
      await wait();
      const result = registerRequestSchema.safeParse(input);
      if (!result.success) throw new ApiError("VALIDATION_ERROR", 400);
      const { email, password, consentVersion } = result.data;
      if (consentVersion !== MOCK_CONSENT_VERSION) throw new ApiError("CONSENT_VERSION_INVALID", 400, ["consentVersion"]);
      const key = email.toLowerCase();
      if (accounts.has(key)) throw new ApiError("EMAIL_ALREADY_EXISTS", 409, ["email"]);
      const user = { id: createBrowserUuid(), role: "user" as const };
      accounts.set(key, { user, password });
      session = { user };
      return registerResponseSchema.parse(session);
    },
    async me() {
      await wait();
      if (!session) throw new ApiError("UNAUTHORIZED", 401);
      return sessionResponseSchema.parse(session);
    },
    async logout() {
      await wait();
      session = undefined;
    },
  };
}
