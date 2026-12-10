import type { AuthApi } from "../api/auth";
import { ApiError } from "../api/client";
import { MOCK_CONSENT_VERSION, MOCK_RECOVERY_CODE, MOCK_REGISTRATION_CODE, REGISTRATION_RETRY_SECONDS } from "../config/auth";
import { createBrowserUuid } from "../lib/browser-uuid";
import { loginRequestSchema, recoveryStartSchema, registerRequestSchema, registerResponseSchema, registrationStartSchema, sessionResponseSchema } from "../schemas/auth";
import type { RegistrationStart, SessionResponse } from "../types/auth";

export const mockAccounts = [
  { email: "admin@webtest.example", password: "demo-admin-2026", role: "admin", id: "d3e550d3-4519-4f39-bfe4-cdbf2af0f2e7" },
  { email: "user@webtest.example", password: "demo-user-2026", role: "user", id: "ba91bfa5-d50d-439e-8c9e-4cef617fd73f" },
] as const;

export function createMockAuth(delay = 250): AuthApi {
  const accounts = new Map<string, { password: string; user: SessionResponse["user"] }>(
    mockAccounts.map(({ email, password, id, role }) => [email, { password, user: { id, role } }]),
  );
  let session: SessionResponse | undefined;
  const verified = new Set<string>();
  let pending: (RegistrationStart & { expiresAt: number; sentAt: number; code: string; attempts: number }) | undefined;
  let recovery: { email: string; expiresAt: number; sentAt: number; code: string | null; attempts: number } | undefined;
  const recoveryInvalid = () => new ApiError("PASSWORD_RECOVERY_CODE_INVALID", 400);
  const recoveryRetry = () => recovery ? Math.max(0, Math.ceil((recovery.sentAt + REGISTRATION_RETRY_SECONDS * 1000 - Date.now()) / 1000)) : 0;
  function checkRecoverySession() {
    if (session) throw new ApiError("PASSWORD_RECOVERY_SESSION_ACTIVE", 409);
  }
  function issueRecovery(email: string, previous?: string | null) {
    const sentAt = Date.now();
    recovery = { email, sentAt, expiresAt: sentAt + 15 * 60_000, attempts: 0,
      code: verified.has(email) ? previous === MOCK_RECOVERY_CODE ? "004232" : MOCK_RECOVERY_CODE : null };
  }
  const wait = () => new Promise<void>((resolve) => setTimeout(resolve, delay));
  const retrySeconds = () => pending ? Math.max(0, Math.ceil((pending.sentAt + REGISTRATION_RETRY_SECONDS * 1000 - Date.now()) / 1000)) : 0;
  const codeInvalid = () => new ApiError("REGISTRATION_CODE_INVALID", 400);
  const checkSession = () => {
    if (session) throw new ApiError("REGISTRATION_SESSION_ACTIVE", 409);
  };
  const checkRetry = () => {
    const seconds = retrySeconds();
    if (seconds) throw new ApiError("REGISTRATION_RATE_LIMITED", 429, [], seconds);
  };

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
    async startRegistration(input) {
      await wait();
      checkSession();
      const result = registrationStartSchema.safeParse(input);
      if (!result.success) throw new ApiError("VALIDATION_ERROR", 400);
      const { email, consentVersion } = result.data;
      if (consentVersion !== MOCK_CONSENT_VERSION) throw new ApiError("CONSENT_VERSION_INVALID", 400, ["consentVersion"]);
      if (accounts.has(email.toLowerCase())) throw new ApiError("EMAIL_ALREADY_EXISTS", 409);
      if (pending?.email === email.toLowerCase()) checkRetry();
      const sentAt = Date.now();
      pending = { ...result.data, email: email.toLowerCase(), sentAt, expiresAt: sentAt + 15 * 60_000, attempts: 0, code: MOCK_REGISTRATION_CODE };
    },
    async getRegistration() {
      await wait();
      return pending && pending.expiresAt > Date.now() && !session
        ? { pending: true, retryAfterSeconds: retrySeconds() }
        : { pending: false, retryAfterSeconds: 0 };
    },
    async cancelRegistration() {
      await wait();
      pending = undefined;
    },
    async resendRegistration() {
      await wait();
      checkSession();
      if (!pending || pending.expiresAt <= Date.now()) throw codeInvalid();
      checkRetry();
      const sentAt = Date.now();
      pending = { ...pending, sentAt, expiresAt: sentAt + 15 * 60_000, attempts: 0,
        code: pending.code === MOCK_REGISTRATION_CODE ? "004220" : MOCK_REGISTRATION_CODE };
    },
    async register(input) {
      await wait();
      checkSession();
      const result = registerRequestSchema.safeParse(input);
      if (!result.success) throw new ApiError("VALIDATION_ERROR", 400);
      if (!pending || pending.expiresAt <= Date.now() || pending.attempts >= 5 || accounts.has(pending.email)) throw codeInvalid();
      if (result.data.code !== pending.code) {
        pending.attempts++;
        throw codeInvalid();
      }
      const user = { id: createBrowserUuid(), role: "user" as const };
      accounts.set(pending.email, { user, password: result.data.password });
      verified.add(pending.email);
      const next = pending.next ?? null;
      pending = undefined;
      session = { user };
      return registerResponseSchema.parse({ ...session, next });
    },
    async startPasswordRecovery(input) {
      await wait();
      checkRecoverySession();
      const { email, consentVersion } = recoveryStartSchema.parse(input);
      if (consentVersion !== MOCK_CONSENT_VERSION) throw new ApiError("CONSENT_VERSION_INVALID", 400);
      const normalized = email.toLowerCase();
      const retry = recovery?.email === normalized ? recoveryRetry() : 0;
      if (retry) throw new ApiError("REGISTRATION_RATE_LIMITED", 429, [], retry);
      issueRecovery(normalized);
    },
    async getPasswordRecovery() {
      await wait();
      return recovery && recovery.expiresAt > Date.now() && !session
        ? { pending: true, retryAfterSeconds: recoveryRetry() }
        : { pending: false, retryAfterSeconds: 0 };
    },
    async resendPasswordRecovery() {
      await wait();
      checkRecoverySession();
      if (!recovery || recovery.expiresAt <= Date.now()) throw recoveryInvalid();
      const retry = recoveryRetry();
      if (retry) throw new ApiError("REGISTRATION_RATE_LIMITED", 429, [], retry);
      issueRecovery(recovery.email, recovery.code);
    },
    async cancelPasswordRecovery() {
      await wait();
      recovery = undefined;
    },
    async completePasswordRecovery(input) {
      await wait();
      checkRecoverySession();
      const { code, password } = registerRequestSchema.parse(input);
      if (!recovery || recovery.expiresAt <= Date.now() || recovery.attempts >= 5) throw recoveryInvalid();
      const account = accounts.get(recovery.email);
      if (!account || recovery.code !== code) {
        recovery.attempts++;
        throw recoveryInvalid();
      }
      account.password = password;
      recovery = undefined;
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
