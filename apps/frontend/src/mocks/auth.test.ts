import { expect, it, vi } from "vitest";
import { MOCK_CONSENT_VERSION, MOCK_REGISTRATION_CODE } from "../config/auth";
import { createMockAuth, mockAccounts } from "./auth";

it.each(mockAccounts)("starts and ends a session for role $role", async ({ email, password, role }) => {
  const api = createMockAuth(0);
  await expect(api.me()).rejects.toMatchObject({ status: 401 });
  await expect(api.login({ email, password })).resolves.toMatchObject({ user: { role } });
  await expect(api.me()).resolves.toMatchObject({ user: { role } });
  await expect(api.logout()).resolves.toBeUndefined();
  await expect(api.me()).rejects.toMatchObject({ status: 401 });
});

it("registers on a local HTTP origin without randomUUID", async () => {
  vi.stubGlobal("crypto", { getRandomValues: crypto.getRandomValues.bind(crypto) });
  try {
    const api = createMockAuth(0);
    await api.startRegistration({
      email: "phone@webtest.example", consent: true, consentVersion: MOCK_CONSENT_VERSION,
    });
    await expect(api.register({ code: MOCK_REGISTRATION_CODE, password: "mockPass" }))
      .resolves.toMatchObject({ user: { id: expect.stringMatching(/^[a-f0-9-]{36}$/u), role: "user" } });
  } finally {
    vi.unstubAllGlobals();
  }
});

it("returns contract errors and registers users only", async () => {
  const api = createMockAuth(0);
  const registration = {
    email: "new@webtest.example", password: "mockPass",
    consent: true as const, consentVersion: MOCK_CONSENT_VERSION,
  };
  await expect(api.login(registration)).rejects.toMatchObject({ status: 401, code: "INVALID_CREDENTIALS" });
  const start = { email: registration.email, consent: true as const, consentVersion: MOCK_CONSENT_VERSION, next: "/t/demo" };
  await expect(api.startRegistration({ ...start, consentVersion: "other" })).rejects.toMatchObject({ code: "CONSENT_VERSION_INVALID" });
  await api.startRegistration(start);
  await expect(api.me()).rejects.toMatchObject({ status: 401 });
  await expect(api.resendRegistration()).rejects.toMatchObject({ status: 429 });
  await expect(api.register({ ...{ password: registration.password }, code: "004218" })).rejects.toMatchObject({ code: "REGISTRATION_CODE_INVALID" });
  await expect(api.register({ password: registration.password, code: MOCK_REGISTRATION_CODE }))
    .resolves.toMatchObject({ user: { role: "user" }, next: "/t/demo" });
  await expect(api.register({ password: registration.password, code: MOCK_REGISTRATION_CODE }))
    .rejects.toMatchObject({ status: 409, code: "REGISTRATION_SESSION_ACTIVE" });
});

it("rejects an occupied address before preparing a registration code", async () => {
  const api = createMockAuth(0);
  await expect(api.startRegistration({
    email: mockAccounts[1].email.toUpperCase(), consent: true, consentVersion: MOCK_CONSENT_VERSION,
  })).rejects.toMatchObject({ status: 409, code: "EMAIL_ALREADY_EXISTS" });
  await expect(api.getRegistration()).resolves.toEqual({ pending: false, retryAfterSeconds: 0 });
});
