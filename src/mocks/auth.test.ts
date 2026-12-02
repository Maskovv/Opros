import { expect, it, vi } from "vitest";
import { MOCK_CONSENT_VERSION } from "../config/auth";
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
    await expect(api.register({
      email: "phone@webtest.example", password: "mockPass", consent: true, consentVersion: MOCK_CONSENT_VERSION,
    })).resolves.toMatchObject({ user: { id: expect.stringMatching(/^[a-f0-9-]{36}$/u), role: "user" } });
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
  await expect(api.register({ ...registration, consentVersion: "other" })).rejects.toMatchObject({ code: "CONSENT_VERSION_INVALID" });
  await expect(api.register(registration)).resolves.toMatchObject({ user: { role: "user" } });
  await expect(api.register(registration)).rejects.toMatchObject({ status: 409, code: "EMAIL_ALREADY_EXISTS" });
});
