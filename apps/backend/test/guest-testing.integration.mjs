import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { Client } from "pg";
import { registerFixture } from "./registration-fixture.mjs";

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
  return {
    body: result,
    cookie: response.headers.get("set-cookie")?.split(";", 1)[0],
    cacheControl: response.headers.get("cache-control"),
  };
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
test("guest open texts are saved once per attempt and appear only in the completed admin report", {
  skip: !origin || !database || !adminEmail || !adminPassword || !version,
}, async () => {
  const { cookie: admin } = await request("/auth/login", 200, { body: { email: adminEmail, password: adminPassword } });
  const blockId = randomUUID();
  const questionId = randomUUID();
  const closedId = randomUUID();
  const draft = { title: "Текстовый опрос", durationMinutes: 5, showWordCloud: false,
    participationMode: "guest", blocks: [{ id: blockId, questions: [
      { id: questionId, type: "open", text: "Что было полезно?" },
      { id: closedId, type: "yes_no", text: "Продолжим?", allowOther: false, allowExplanation: false },
    ] }] };
  const { body: { id } } = await request("/admin/tests", 201, { body: draft, cookie: admin });
  const { body: run } = await request(`/admin/tests/${id}/runs`, 201, { body: {}, cookie: admin });
  const path = `/tests/guest/runs/${run.id}`;
  const adminPath = `/admin/tests/${id}/runs/${run.id}/blocks/${blockId}/questions/${questionId}/open-answers`;
  const pending = await request(adminPath, 409, { cookie: admin });
  assert.equal(pending.body.error.code, "TEST_RESULTS_PENDING");
  await request(adminPath, 401);
  const regular = await registerFixture(origin, {
    email: `${randomUUID()}@webtest.example`, password: "synthetic-guest-report-password", consentVersion: version,
  });
  assert.equal(regular.status, 201);
  await request(adminPath, 403, { cookie: regular.headers.get("set-cookie").split(";")[0] });
  const [first, second, third] = await Promise.all([1, 2, 3].map(() => request(`${path}/attempt`, 201, { body: {} })));
  const value = "Практические примеры <b>текст</b>";
  const open = { blockId, questionId, type: "open", value };
  const closed = { blockId, questionId: closedId, type: "yes_no", value: "yes" };
  const body = { reason: "manual", answers: [open, closed] };
  await request(`${path}/submission`, 400, { cookie: first.cookie, body: { ...body, answers: [{ ...open, questionId: closedId }] } });
  await Promise.all([first, first, second].map(({ cookie }) => request(`${path}/submission`, 204, { cookie, body })));
  await request(`/admin/tests/${id}/runs/${run.id}/finish`, 200, { body: {}, cookie: admin });
  await request(`${path}/submission`, 204, { cookie: third.cookie, body: { reason: "host_finish", answers: [closed] } });

  const db = new Client({ connectionString: database });
  await db.connect();
  try {
    await db.query("UPDATE test_runs SET finish_requested_at = now() - interval '11 seconds' WHERE id=$1", [run.id]);
  } finally { await db.end(); }
  const { body: results } = await request(`/admin/tests/${id}/results`, 200, { cookie: admin });
  assert.equal(results.runId, run.id);
  assert.equal(results.submitted, 3);
  assert.equal(results.blocks[0].questions[0].skipped, 1);
  assert.deepEqual(results.blocks[0].questions[0].categories, [
    { key: "answered", count: 2, percent: 67 }, { key: "skipped", count: 1, percent: 33 },
  ]);
  assert.equal(JSON.stringify(results).includes(value), false);
  assert.equal(JSON.stringify((await request(`/tests/${id}/guest/run`, 200)).body).includes(value), false);
  for (const page of [1, 2]) {
    const data = await request(`${adminPath}?page=${page}&pageSize=1`, 200, { cookie: admin });
    assert.equal(data.cacheControl, "no-store");
    assert.deepEqual(data.body, { items: [{ text: value }], total: 2, page, pageSize: 1 });
  }
  await request(`${adminPath}?pageSize=101`, 400, { cookie: admin });
  await request(adminPath.replace(questionId, closedId), 404, { cookie: admin });
  await request(adminPath.replace(id, randomUUID()), 404, { cookie: admin });
  const next = await request(`/admin/tests/${id}/runs`, 201, { body: {}, cookie: admin });
  assert.notEqual(next.body.id, run.id);
  assert.equal((await request(adminPath, 200, { cookie: admin })).body.total, 2);
});

test("the guest submission route accepts all 50 open answers at the text limit", {
  skip: !origin || !database || !adminEmail || !adminPassword || !version,
}, async () => {
  const { cookie: admin } = await request("/auth/login", 200, { body: { email: adminEmail, password: adminPassword } });
  const blocks = Array.from({ length: 10 }, () => ({
    id: randomUUID(),
    questions: Array.from({ length: 5 }, () => ({ id: randomUUID(), type: "open", text: "Ответ" })),
  }));
  const { body: { id } } = await request("/admin/tests", 201, { cookie: admin, body: {
    title: "Тест длинных ответов", durationMinutes: 5, showWordCloud: false, participationMode: "guest", blocks,
  } });
  const { body: run } = await request(`/admin/tests/${id}/runs`, 201, { cookie: admin, body: {} });
  const path = `/tests/guest/runs/${run.id}`;
  const { cookie } = await request(`${path}/attempt`, 201, { body: {} });
  // JSON encodes each of these characters as six bytes.
  const value = "\u001f".repeat(100);
  const answers = blocks.flatMap(({ id: blockId, questions }) =>
    questions.map(({ id: questionId }) => ({ blockId, questionId, type: "open", value })));
  const body = { reason: "manual", answers };
  const size = Buffer.byteLength(JSON.stringify(body));
  assert.ok(size > 30_000 && size < 100 * 1024);
  await request(`${path}/submission`, 400, { cookie, body: {
    ...body, answers: [{ ...answers[0], value: "Текст\ud800" }, ...answers.slice(1)],
  } });
  await request(`${path}/submission`, 204, { cookie, body });
});
