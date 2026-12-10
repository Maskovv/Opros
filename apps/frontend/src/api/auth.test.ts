import { expect, it, vi } from "vitest";
import { createAuthApi } from "./auth";

const session = { user: { id: "bde1d162-1b7e-465a-8ff9-a85ef4848796", role: "user" } };
const credentials = { email: "demo@webtest.example", password: "example password" };

it("uses the contract methods and includes credentials", async () => {
  const fetcher = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json(session))
    .mockResolvedValueOnce(Response.json({ accepted: true }, { status: 202 }))
    .mockResolvedValueOnce(Response.json({ pending: true, retryAfterSeconds: 30 }))
    .mockResolvedValueOnce(Response.json({ accepted: true }, { status: 202 }))
    .mockResolvedValueOnce(Response.json({ ...session, next: "/t/demo" }, { status: 201 }))
    .mockResolvedValueOnce(Response.json(session))
    .mockResolvedValueOnce(new Response(null, { status: 204 }));
  const api = createAuthApi(fetcher);
  await expect(api.login(credentials)).resolves.toEqual(session);
  const registration = { email: credentials.email, consent: true as const, consentVersion: "test", next: "/t/demo" };
  await expect(api.startRegistration(registration)).resolves.toBeUndefined();
  await expect(api.getRegistration()).resolves.toEqual({ pending: true, retryAfterSeconds: 30 });
  await expect(api.resendRegistration()).resolves.toBeUndefined();
  await expect(api.register({ code: "004219", password: credentials.password })).resolves.toEqual({ ...session, next: "/t/demo" });
  await expect(api.me()).resolves.toEqual(session);
  await expect(api.logout()).resolves.toBeUndefined();
  expect(fetcher.mock.calls.map(([url, options]) => [url, options?.method, options?.credentials])).toEqual([
    ["/api/auth/login", "POST", "include"], ["/api/auth/registration/start", "POST", "include"],
    ["/api/auth/registration", "GET", "include"], ["/api/auth/registration/resend", "POST", "include"],
    ["/api/auth/register", "POST", "include"],
    ["/api/auth/me", "GET", "include"], ["/api/auth/logout", "POST", "include"],
  ]);
  expect(JSON.parse(String(fetcher.mock.calls[1][1]?.body))).toEqual(registration);
});

it("distinguishes authentication failure from transport and malformed responses", async () => {
  const fetcher = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ error: { code: "UNAUTHORIZED", message: "Unauthorized" } }, { status: 401 }))
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce(Response.json({ user: {} }));
  const api = createAuthApi(fetcher);
  await expect(api.me()).rejects.toMatchObject({ status: 401, code: "UNAUTHORIZED" });
  await expect(api.me()).rejects.toMatchObject({ code: "NETWORK_ERROR" });
  await expect(api.me()).rejects.toMatchObject({ code: "INVALID_RESPONSE" });
});

it("keeps recovery requests on their own endpoints and validates consent", async () => {
  const fetcher = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ accepted: true }, { status: 202 }))
    .mockResolvedValueOnce(Response.json({ pending: true, retryAfterSeconds: 30 }))
    .mockResolvedValueOnce(Response.json({ accepted: true }, { status: 202 }))
    .mockResolvedValueOnce(new Response(null, { status: 204 }))
    .mockResolvedValueOnce(new Response(null, { status: 204 }));
  const api = createAuthApi(fetcher);
  const input = { email: credentials.email, consent: true as const, consentVersion: "test" };
  await expect(api.startPasswordRecovery({ ...input, consentVersion: " " })).rejects.toThrow();
  await api.startPasswordRecovery(input);
  await expect(api.getPasswordRecovery()).resolves.toEqual({ pending: true, retryAfterSeconds: 30 });
  await api.resendPasswordRecovery();
  await api.cancelPasswordRecovery();
  await api.completePasswordRecovery({ code: "004231", password: credentials.password });
  expect(fetcher.mock.calls.map(([url, options]) => [url, options?.method])).toEqual([
    ["/api/auth/password-recovery/start", "POST"],
    ["/api/auth/password-recovery", "GET"],
    ["/api/auth/password-recovery/resend", "POST"],
    ["/api/auth/password-recovery", "DELETE"],
    ["/api/auth/password-recovery/complete", "POST"],
  ]);
  expect(JSON.parse(String(fetcher.mock.calls[4][1]?.body))).toEqual({ code: "004231", password: credentials.password });
});
