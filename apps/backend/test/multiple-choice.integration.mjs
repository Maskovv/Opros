import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { Client } from "pg";
import { registerFixture } from "./registration-fixture.mjs";

const {
  WEBTEST_TEST_ORIGIN: origin, WEBTEST_TEST_DATABASE_URL: database,
  WEBTEST_ADMIN_EMAIL: email, WEBTEST_ADMIN_PASSWORD: password, CONSENT_VERSION: consentVersion,
} = process.env;
const skip = !origin || !database || !email || !password || !consentVersion;
const consent = { consent: true, consentVersion };

async function request(path, status, { body, cookie, method = body === undefined ? "GET" : "POST" } = {}) {
  const response = await fetch(new URL(`/api/v1${path}`, origin), {
    method,
    headers: {
      ...(cookie && { Cookie: cookie }),
      ...(body !== undefined && { "Content-Type": "application/json" }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  assert.equal(response.status, status, `${method} ${path}`);
  return {
    body: status === 204 ? undefined : await response.json(),
    cookie: response.headers.get("set-cookie")?.split(";", 1)[0],
  };
}

async function start(participationMode) {
  const { cookie: admin } = await request("/auth/login", 200, { body: { email, password } });
  const options = ["Очно", "Онлайн", "Смешанно"].map((label) => ({ id: randomUUID(), label }));
  const question = { type: "multiple_choice", text: `Формат ${randomUUID()}`, options };
  const { body: saved } = await request("/admin/questions", 201, { cookie: admin, body: question });
  const query = `type=multiple_choice&search=${encodeURIComponent(question.text)}`;
  const { body: found } = await request(`/admin/questions?${query}`, 200, { cookie: admin });
  assert.deepEqual(found.items, [saved]);
  const blockId = randomUUID();
  const draft = { title: "Формат встречи", durationMinutes: 3, participationMode, showWordCloud: false,
    blocks: [{ id: blockId, questions: [saved] }] };
  const { body: { id } } = await request("/admin/tests", 201, { cookie: admin, body: draft });
  const { body: run } = await request(`/admin/tests/${id}/runs`, 201, { cookie: admin, body: {} });
  const answer = { blockId, questionId: saved.id, type: "multiple_choice", value: options.map(({ id }) => id) };
  return { admin, id, run, answer, options };
}

async function closeWindow(runId) {
  const db = new Client({ connectionString: database });
  await db.connect();
  try {
    await db.query("UPDATE test_runs SET finish_requested_at = now() - interval '11 seconds' WHERE id = $1", [runId]);
  } finally { await db.end(); }
}

test("guest multiple choice counts each participant once and ignores submission retries", { skip }, async () => {
  const { admin, id, run, answer, options } = await start("guest");
  const path = `/tests/guest/runs/${run.id}`;
  const [first, second, third] = await Promise.all(Array.from({ length: 3 }, () =>
    request(`${path}/attempt`, 201, { body: {} })));
  const payload = { reason: "manual", answers: [answer] };
  const submit = (cookie, body, status = 204) => request(`${path}/submission`, status, { cookie, body });
  await submit(first.cookie, { ...payload, answers: [{ ...answer, value: [options[0].id, options[0].id.toUpperCase()] }] }, 400);
  await submit(first.cookie, { ...payload, answers: [] }, 400);
  await Promise.all([submit(first.cookie, payload), submit(first.cookie, payload)]);
  await submit(second.cookie, { ...payload, answers: [{ ...answer, value: [options[0].id] }] });
  await request(`/admin/tests/${id}/runs/${run.id}/finish`, 200, { cookie: admin, body: {} });
  await submit(third.cookie, { reason: "host_finish", answers: [] });
  await closeWindow(run.id);
  const { body } = await request(`/admin/tests/${id}/results`, 200, { cookie: admin });
  assert.equal(body.submitted, 3);
  assert.deepEqual(body.codes, []);
  const [question] = body.blocks[0].questions;
  assert.equal(question.skipped, 1);
  assert.deepEqual(question.categories.map(({ key, count, percent }) => [key, count, percent]), [
    [options[0].id, 2, 100], [options[1].id, 1, 50], [options[2].id, 1, 50],
  ]);
});

test("account multiple choice stores the UUID array and returns historical labels in the snapshot", { skip }, async () => {
  const { admin, id, run, answer, options } = await start("account");
  const registered = await registerFixture(origin, { email: `${randomUUID()}@webtest.example`, password: randomUUID(), consentVersion });
  assert.equal(registered.status, 201);
  const cookie = registered.headers.getSetCookie().find((item) => item.startsWith("webtest_session=")).split(";")[0];
  const { body: attempt } = await request(`/tests/runs/${run.id}/attempts`, 201, { cookie, body: consent });
  const bodyFor = (value) => ({
    slug: id, attemptId: attempt.id, runId: run.id, ...consent, reason: "manual", answers: [{ ...answer, value }],
  });
  await request("/tests/submissions", 204, { cookie, body: bodyFor(answer.value) });
  await request("/tests/submissions", 204, { cookie, body: bodyFor([...answer.value].reverse()) });
  const { body: recent } = await request("/admin/respondents", 200, { cookie: admin });
  const { code } = recent.find((entry) => entry.runId === run.id);
  const { body: respondent } = await request("/admin/respondents/search", 200, { cookie: admin, body: { code } });
  const result = respondent.tests.find(({ test }) => test.slug === id);
  assert.deepEqual(result.answers, [{ ...answer, value: [...answer.value].sort() }]);
  assert.deepEqual(result.test.blocks[0].questions[0].options, options);
  await closeWindow(run.id);
  const { body } = await request(`/admin/tests/${id}/results`, 200, { cookie: admin });
  assert.deepEqual(body.blocks[0].questions[0].categories.map(({ percent }) => percent), [100, 100, 100]);
});
