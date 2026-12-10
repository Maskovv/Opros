import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { test } from "node:test";
import argon2 from "argon2";
import pg from "pg";
import { registerFixture } from "./registration-fixture.mjs";

const origin = process.env.WEBTEST_TEST_ORIGIN;
const database = process.env.WEBTEST_TEST_DATABASE_URL;
const consentVersion = process.env.CONSENT_VERSION;
const skip = !origin || !database || !consentVersion;
const recovery = "/password-recovery";
const password = "synthetic-old-password";
const newPassword = "synthetic-new-password";
const emailAddress = () => `recovery-${randomUUID()}@webtest.example`;

function request(path, { method = "POST", data, cookie } = {}) {
  return fetch(new URL(`/api/v1/auth${path}`, origin), {
    method,
    headers: {
      ...(data && { "Content-Type": "application/json" }),
      ...(cookie && { Cookie: cookie }),
    },
    body: data && JSON.stringify(data),
  });
}

function cookieFrom(response, name) {
  const cookie = response.headers.getSetCookie().find((item) => item.startsWith(`${name}=`));
  assert.ok(cookie);
  return cookie.split(";")[0];
}

async function begin(email) {
  const start = await request(`${recovery}/start`, { data: { email, consent: true, consentVersion } });
  assert.equal(start.status, 202);
  assert.deepEqual(await start.json(), { accepted: true });
  return cookieFrom(start, "webtest_password_recovery");
}

const complete = (cookie, code = "004231") =>
  request(`${recovery}/complete`, { cookie, data: { code, password: newPassword } });
const login = (email, value = password) => request("/login", { data: { email, password: value } });

async function createVerified() {
  const email = emailAddress();
  const response = await registerFixture(origin, { email, password, consentVersion });
  assert.equal(response.status, 201);
  const { user } = await response.json();
  return { email, user, session: cookieFrom(response, "webtest_session") };
}

async function query(sql, params) {
  const pool = new pg.Pool({ connectionString: database });
  try { return await pool.query(sql, params); } finally { await pool.end(); }
}

async function elapseCooldown(email) {
  const secret = process.env.REGISTRATION_CODE_SECRET ?? "synthetic-registration-code-secret";
  const bucket = createHmac("sha256", secret).update(`email-cooldown:${email}`).digest("hex");
  await query("UPDATE registration_quota SET expires_at = now() - interval '1 second' WHERE bucket = $1", [bucket]);
}

void test("one verified recovery changes one account and revokes previous sessions", { skip }, async () => {
  const { email, user, session } = await createVerified();
  const previous = await login(email);
  const secondSession = cookieFrom(previous, "webtest_session");
  const tooSoon = await request(`${recovery}/start`, { data: { email, consent: true, consentVersion } });
  assert.equal(tooSoon.status, 429);
  await elapseCooldown(email);
  const cookie = await begin(email);
  assert.equal((await complete(undefined)).status, 400);
  assert.equal((await complete(cookie, "004219")).status, 400);
  const results = await Promise.all([complete(cookie), complete(cookie)]);
  assert.deepEqual(results.map(({ status }) => status).sort(), [204, 400]);
  assert.equal((await complete(cookie)).status, 400);
  assert.equal((await login(email)).status, 401);
  const blockedAgain = await request(`${recovery}/start`, { data: { email, consent: true, consentVersion } });
  assert.equal(blockedAgain.status, 429);
  for (const prior of [session, secondSession]) {
    assert.equal((await request("/me", { method: "GET", cookie: prior })).status, 401);
  }
  const current = await login(email, newPassword);
  assert.equal(current.status, 200);
  assert.deepEqual((await current.json()).user, user);
});

void test("unverified and unknown addresses receive an indistinguishable response", { skip }, async () => {
  const oldEmail = emailAddress();
  const adminEmail = emailAddress();
  const hash = await argon2.hash(password);
  await query("INSERT INTO account (email, password_hash, role) VALUES ($1, $2, 'admin')", [adminEmail, hash]);
  const inserted = await query("INSERT INTO account (email, password_hash) VALUES ($1, $2) RETURNING id", [oldEmail, hash]);
  const oldLogin = await login(oldEmail);
  assert.equal(oldLogin.status, 200);
  const oldSession = cookieFrom(oldLogin, "webtest_session");
  for (const address of [oldEmail, emailAddress(), adminEmail]) {
    const cookie = await begin(address);
    const status = await request(recovery, { method: "GET", cookie });
    assert.equal(status.status, 200);
    assert.deepEqual(Object.keys(await status.json()).sort(), ["pending", "retryAfterSeconds"]);
    assert.equal((await complete(cookie)).status, 400);
    const row = await query("SELECT code_digest FROM password_recovery_request WHERE email = $1", [address]);
    assert.equal(row.rows[0].code_digest, null);
  }
  const current = await request("/me", { method: "GET", cookie: oldSession });
  assert.equal(current.status, 200);
  assert.equal((await current.json()).user.id, inserted.rows[0].id);
  assert.equal((await login(oldEmail)).status, 200);
});

void test("recovery enforces cooldown, attempt limits, expiry and cancellation", { skip }, async () => {
  const { email } = await createVerified();
  await elapseCooldown(email);
  const cookie = await begin(email);
  const early = await request(`${recovery}/resend`, { cookie });
  assert.equal(early.status, 429);
  assert.ok(Number(early.headers.get("retry-after")) > 0);
  for (let i = 0; i < 5; i++) assert.equal((await complete(cookie, "000000")).status, 400);
  assert.equal((await complete(cookie)).status, 400);
  const updated = await query("UPDATE password_recovery_request SET sent_at = now() - interval '61 seconds' WHERE email = $1 RETURNING sent_at", [email]);
  assert.equal(updated.rowCount, 1);
  const afterCooldown = await request(recovery, { method: "GET", cookie });
  const state = await afterCooldown.json();
  assert.equal(state.retryAfterSeconds, 0, `database age in seconds: ${(Date.now() - +updated.rows[0].sent_at) / 1000}`);
  await elapseCooldown(email);
  const repeated = await request(`${recovery}/resend`, { cookie });
  assert.equal(repeated.status, 202, `Retry-After: ${repeated.headers.get("retry-after")}`);
  assert.equal((await complete(cookie)).status, 400);
  await query("UPDATE password_recovery_request SET expires_at = now() - interval '1 second' WHERE email = $1", [email]);
  assert.equal((await complete(cookie, "004232")).status, 400);
  const canceled = await request(recovery, { method: "DELETE", cookie });
  assert.equal(canceled.status, 204);
  assert.match(canceled.headers.getSetCookie()[0], /^webtest_password_recovery=;.*Max-Age=0/u);
  assert.equal((await complete(cookie, "004232")).status, 400);
  assert.equal((await login(email)).status, 200);
});

void test("a change of consent version invalidates the recovery request", { skip }, async () => {
  const { email } = await createVerified();
  await elapseCooldown(email);
  const cookie = await begin(email);
  await query("UPDATE password_recovery_request SET consent_version = 'stale-fixture' WHERE email = $1", [email]);
  const refused = await complete(cookie);
  assert.equal(refused.status, 400);
  assert.equal((await refused.json()).error.code, "CONSENT_VERSION_INVALID");
  const result = await request(`${recovery}/resend`, { cookie });
  assert.equal(result.status, 400);
  assert.equal((await result.json()).error.code, "CONSENT_VERSION_INVALID");
  assert.equal((await login(email)).status, 200);
});
