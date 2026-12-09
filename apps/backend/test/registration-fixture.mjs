import assert from "node:assert/strict";

export async function registerFixture(origin, { email, password, consentVersion }) {
  const start = await fetch(new URL("/api/v1/auth/registration/start", origin), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, consent: true, consentVersion }),
  });
  assert.equal(start.status, 202);
  const pending = start.headers.getSetCookie().find((value) => value.startsWith("webtest_registration="));
  assert.ok(pending);
  return fetch(new URL("/api/v1/auth/register", origin), {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: pending.split(";")[0] },
    body: JSON.stringify({ code: "004219", password }),
  });
}
