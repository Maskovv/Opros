import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { Client } from "pg";

const origin = process.env.WEBTEST_TEST_ORIGIN;
const database = process.env.WEBTEST_TEST_DATABASE_URL;
const adminEmail = process.env.WEBTEST_ADMIN_EMAIL;
const adminPassword = process.env.WEBTEST_ADMIN_PASSWORD;
const version = process.env.CONSENT_VERSION;

async function request(path, status, { body, cookie, method = body === undefined ? "GET" : "POST" } = {}) {
  const response = await fetch(new URL(`/api/v1${path}`, origin), {
    method, headers: {
      ...(cookie ? { Cookie: cookie } : {}),
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const result = status === 204 ? undefined : await response.json();
  assert.equal(response.status, status, `${path}: ${JSON.stringify(result)}`);
  return { body: result, cookie: response.headers.get("set-cookie")?.split(";", 1)[0] };
}

test("guest QR keeps the snapshot, counts one submission per browser and persists only totals", {
  skip: !origin || !database || !adminEmail || !adminPassword || !version,
}, async () => {
  const { cookie: admin } = await request("/auth/login", 200, { body: { email: adminEmail, password: adminPassword } });
  const blockId = randomUUID();
  const questionId = randomUUID();
  const draft = { title: "Тест без аккаунта", durationMinutes: 5, showWordCloud: false,
    participationMode: "guest", blocks: [{ id: blockId, questions: [
      { id: questionId, type: "yes_no", text: "Готовы?", allowOther: false, allowExplanation: false },
    ] }] };
  const { body: { id } } = await request("/admin/tests", 201, { body: draft, cookie: admin });
  assert.deepEqual((await request(`/tests/${id}/guest/run`, 200)).body, { status: "waiting" });
  assert.deepEqual((await request(`/tests/${id}`, 200)).body.blocks, []);
  const { body: run } = await request(`/admin/tests/${id}/runs`, 201, { body: {}, cookie: admin });
  const { body: hostRun } = await request(`/tests/${id}/run`, 200, { cookie: admin });
  assert.equal(hostRun.test.participationMode, "guest");
  assert.deepEqual(hostRun.test.blocks, []);
  const path = `/tests/guest/runs/${run.id}`;
  await request(`/admin/tests/${id}`, 200, { method: "PUT", cookie: admin, body: { ...draft, participationMode: "account" } });
  assert.equal((await request(`/tests/${id}`, 200)).body.participationMode, "guest");
  await request(`/tests/runs/${run.id}/attempts`, 409, { cookie: admin, body: { consent: true, consentVersion: version } });
  const first = await request(`${path}/attempt`, 201, { body: {}, cookie: admin });
  const second = await request(`${path}/attempt`, 201, { body: {} });
  assert.ok(first.cookie && second.cookie && first.cookie !== second.cookie);
  assert.equal(first.body.run.deadlineMs, second.body.run.deadlineMs);
  const retry = await request(`${path}/attempt`, 201, { body: {}, cookie: first.cookie });
  assert.equal(retry.cookie, first.cookie);
  const answer = { blockId, questionId, type: "yes_no", value: "yes" };
  const payload = { reason: "manual", answers: [answer] };
  await request(`${path}/submission`, 401, { body: payload, cookie: admin });
  await request(`${path}/submission`, 400, { body: { ...payload, nickname: "Маяк" }, cookie: first.cookie });
  await Promise.all([
    request(`${path}/submission`, 204, { body: payload, cookie: first.cookie }),
    request(`${path}/submission`, 204, { body: payload, cookie: first.cookie }),
  ]);
  assert.equal((await request(`/admin/tests/${id}/results`, 200, { cookie: admin })).body.status, "running");
  await request(`/admin/tests/${id}/runs/${run.id}/finish`, 200, { body: {}, cookie: admin });
  await request(`${path}/attempt`, 409, { body: {} });
  await request(`${path}/submission`, 204, {
    cookie: second.cookie, body: { reason: "host_finish", answers: [{ ...answer, value: "no" }] },
  });

  const db = new Client({ connectionString: database });
  await db.connect();
  try {
    const [{ count: ordinary }] = (await db.query("SELECT COUNT(*)::int AS count FROM test_attempts WHERE run_id=$1", [run.id])).rows;
    assert.equal(ordinary, 0);
    await db.query("UPDATE test_runs SET finish_requested_at = now() - interval '11 seconds' WHERE id=$1", [run.id]);
  } finally { await db.end(); }
  await request(`${path}/submission`, 204, { body: payload, cookie: first.cookie });
  const { body: totals } = await request(`/admin/tests/${id}/results`, 200, { cookie: admin });
  assert.equal(totals.status, "finished");
  assert.equal(totals.submitted, 2);
  assert.deepEqual(totals.codes, []);
  assert.deepEqual(totals.words, []);
  assert.deepEqual(totals.blocks[0].questions[0].categories, [
    { key: "yes", count: 1, percent: 50 }, { key: "no", count: 1, percent: 50 },
  ]);
  assert.deepEqual((await request("/me/dashboard", 200, { cookie: admin })).body.tests, []);
  const { body: ordinary } = await request(`/admin/tests/${id}/runs`, 201, { body: {}, cookie: admin });
  assert.notEqual(ordinary.id, run.id);
  await request(`/tests/guest/runs/${ordinary.id}/attempt`, 409, { body: {}, cookie: first.cookie });
  const expiredDb = new Client({ connectionString: database });
  await expiredDb.connect();
  try {
    await expiredDb.query("UPDATE test_runs SET finish_requested_at = now() - interval '61 minutes' WHERE id=$1", [run.id]);
    await expiredDb.query("DELETE FROM test_guest_attempts WHERE run_id=$1", [run.id]);
  } finally { await expiredDb.end(); }
  const expired = await request(`${path}/submission`, 409, { body: payload, cookie: first.cookie });
  assert.equal(expired.body.error.code, "TEST_CLOSED");
});
