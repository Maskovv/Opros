import { expect, it, vi } from "vitest";
import { createAuthApi } from "./auth";

const session = { user: { id: "bde1d162-1b7e-465a-8ff9-a85ef4848796", role: "user" } };
const credentials = { email: "demo@webtest.example", password: "example password" };

it("uses the contract methods and includes credentials", async () => {
  const fetcher = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json(session))
    .mockResolvedValueOnce(Response.json(session, { status: 201 }))
    .mockResolvedValueOnce(Response.json(session))
    .mockResolvedValueOnce(new Response(null, { status: 204 }));
  const api = createAuthApi(fetcher);
  await expect(api.login(credentials)).resolves.toEqual(session);
  const registration = { ...credentials, consent: true as const, consentVersion: "test" };
  await expect(api.register(registration)).resolves.toEqual(session);
  await expect(api.me()).resolves.toEqual(session);
  await expect(api.logout()).resolves.toBeUndefined();
  expect(fetcher.mock.calls.map(([url, options]) => [url, options?.method, options?.credentials])).toEqual([
    ["/api/auth/login", "POST", "include"], ["/api/auth/register", "POST", "include"],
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
