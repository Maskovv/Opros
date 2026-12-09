import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";

const origin = process.env.WEBTEST_TEST_ORIGIN;
const version = process.env.CONSENT_VERSION;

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

async function begin(next) {
  const email = `registration-${randomUUID()}@webtest.example`;
  const response = await request("/registration/start", {
    data: { email, consent: true, consentVersion: version, ...(next && { next }) },
  });
  assert.equal(response.status, 202);
  assert.deepEqual(await response.json(), { accepted: true });
  const cookies = response.headers.getSetCookie();
  assert.equal(cookies.length, 1);
  assert.match(cookies[0], /^webtest_registration=.*HttpOnly/u);
  return cookies[0].split(";")[0];
}

void test("registration resumes without email and uses a code once across concurrent requests", { skip: !origin || !version }, async () => {
  const next = "/t/obratnaya-svyaz?after=8efc7e77-0ac6-4c54-ba91-9c20b5318792";
  const cookie = await begin(next);
  const status = await request("/registration", { method: "GET", cookie });
  assert.deepEqual(Object.keys(await status.json()).sort(), ["pending", "retryAfterSeconds"]);
  const data = { code: "004219", password: "synthetic-registration-password" };
  const responses = await Promise.all([request("/register", { data, cookie }), request("/register", { data, cookie })]);
  assert.deepEqual(responses.map(({ status }) => status).sort(), [201, 400]);
  const success = responses.find(({ status }) => status === 201);
  assert.equal((await success.json()).next, next);
  assert.ok(success.headers.getSetCookie().some((value) => value.startsWith("webtest_session=")));
});

void test("five wrong codes lock the request and a resend is throttled", { skip: !origin || !version }, async () => {
  const cookie = await begin();
  const resend = await request("/registration/resend", { cookie });
  assert.equal(resend.status, 429);
  assert.ok(Number(resend.headers.get("retry-after")) > 0);
  const data = { code: "004218", password: "synthetic-registration-password" };
  const wrong = await Promise.all(Array.from({ length: 5 }, () => request("/register", { cookie, data })));
  assert.ok(wrong.every(({ status }) => status === 400));
  assert.equal((await request("/register", { cookie, data: { ...data, code: "004219" } })).status, 400);
});

void test("changing email invalidates the old browser request and clears its cookie", { skip: !origin || !version }, async () => {
  const cookie = await begin();
  const canceled = await request("/registration", { method: "DELETE", cookie });
  assert.equal(canceled.status, 204);
  assert.match(canceled.headers.getSetCookie()[0], /^webtest_registration=;.*Max-Age=0/u);
  const status = await request("/registration", { method: "GET", cookie });
  assert.deepEqual(await status.json(), { pending: false, retryAfterSeconds: 0 });
  const data = { code: "004219", password: "synthetic-registration-password" };
  assert.equal((await request("/register", { data, cookie })).status, 400);
});

void test("the shared delivery limit applies to different addresses", {
  skip: !origin || !version || process.env.REGISTRATION_DAILY_LIMIT !== "1",
}, async () => {
  await begin();
  for (const email of [`registration-${randomUUID()}@webtest.example`, "admin@webtest.example"]) {
    const second = await request("/registration/start", {
      data: { email, consent: true, consentVersion: version },
    });
    assert.equal(second.status, 429);
    assert.ok(Number(second.headers.get("retry-after")) > 0);
  }
});
