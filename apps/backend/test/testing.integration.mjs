import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { Client } from "pg";

const origin = process.env.WEBTEST_TEST_ORIGIN;
const adminEmail = process.env.WEBTEST_ADMIN_EMAIL;
const adminPassword = process.env.WEBTEST_ADMIN_PASSWORD;
const consentVersion = process.env.CONSENT_VERSION;
const databaseUrl = process.env.WEBTEST_TEST_DATABASE_URL;
const skip = !origin || !adminEmail || !adminPassword || !consentVersion;

async function request(path, status, { method = "GET", body, cookie } = {}) {
  const headers = {};
  if (cookie) headers.cookie = cookie;
  if (body !== undefined) headers["content-type"] = "application/json";
  const response = await fetch(new URL(`/api/v1${path}`, origin), {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  assert.equal(response.status, status, `${method} ${path}`);
  return {
    cookie: response.headers.get("set-cookie")?.split(";", 1)[0],
    body: status === 204 ? undefined : await response.json(),
  };
}

async function expireRun(runId) {
  const client = new Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    const updated = await client.query(
      `UPDATE test_runs SET started_at = now() - interval '6 minutes',
          deadline_at = now() - interval '1 minute' WHERE id = $1`,
      [runId],
    );
    assert.equal(updated.rowCount, 1);
  } finally {
    await client.end();
  }
}

test(
  "HTTP participation shares the deadline and retains each run snapshot and each accepted attempt",
  { skip },
  async () => {
    const consent = { consent: true, consentVersion };
    const register = () =>
      request("/auth/register", 201, {
        method: "POST",
        body: {
          email: `${randomUUID()}@example.invalid`,
          password: randomUUID(),
          ...consent,
        },
      });
    const [{ cookie: admin }, { cookie: first }, { cookie: second }] =
      await Promise.all([
        request("/auth/login", 200, {
          method: "POST",
          body: { email: adminEmail, password: adminPassword },
        }),
        register(),
        register(),
      ]);
    assert.ok(admin && first && second);

    const eventTitle = "Синтетическое мероприятие";
    const eventSlug = `integration-${randomUUID()}`;
    const { body: event } = await request("/admin/events", 201, {
      method: "POST",
      cookie: admin,
      body: { title: eventTitle, slug: eventSlug },
    });
    const formPath = `/admin/events/${event.id}/form`;
    const { body: form } = await request(formPath, 200, { cookie: admin });
    await request(formPath, 200, {
      method: "PUT",
      cookie: admin,
      body: {
        version: form.version,
        fields: [
          { key: "email", label: "Эл. почта", type: "email", required: true },
        ],
      },
    });
    await request(`/admin/events/${event.id}`, 200, {
      method: "PATCH",
      cookie: admin,
      body: { registrationStatus: "open" },
    });
    await request(`/events/${eventSlug}/registrations`, 201, {
      method: "POST",
      cookie: first,
      body: { ...consent, values: { email: "synthetic@example.invalid" } },
    });

    const questionId = randomUUID();
    const blockId = randomUUID();
    const title = "Синтетическая встреча";
    const draft = {
      title,
      durationMinutes: 5,
      showWordCloud: true,
      blocks: [
        {
          id: blockId,
          questions: [
            { id: questionId, type: "open", text: "Как прошла встреча?" },
          ],
        },
      ],
    };
    await request("/admin/tests", 403, {
      method: "POST",
      body: draft,
      cookie: first,
    });
    const { body: saved } = await request("/admin/tests", 201, {
      method: "POST",
      body: draft,
      cookie: admin,
    });
    const publicPath = `/tests/${saved.id}`;
    const resultsPath = `/admin/tests/${saved.id}/results`;
    const start = () =>
      request(`/admin/tests/${saved.id}/runs`, 201, {
        method: "POST",
        cookie: admin,
      });
    assert.deepEqual((await request(publicPath, 200)).body.blocks, []);
    await request(`${publicPath}/run`, 401);
    await request(`${publicPath}/run`, 404, { cookie: first });
    assert.equal(
      (await request(resultsPath, 200, { cookie: admin })).body.status,
      "not_started",
    );

    const beforeStart = Date.now();
    const [{ body: run }, { body: sameRun }] = await Promise.all([
      start(),
      start(),
    ]);
    assert.equal(run.id, sameRun.id);
    assert.equal(run.deadlineMs, sameRun.deadlineMs);
    assert.ok(
      run.startedAtMs >= beforeStart - 1000 &&
        run.startedAtMs <= Date.now() + 1000,
      "The run must start at the current Unix time regardless of the database time zone",
    );
    assert.equal(run.deadlineMs - run.startedAtMs, 300_000);
    const readRun = (cookie) => request(`${publicPath}/run`, 200, { cookie });
    const [{ body: runForFirst }, { body: runForSecond }] = await Promise.all([
      readRun(first),
      readRun(second),
    ]);
    assert.equal(runForFirst.deadlineMs, runForSecond.deadlineMs);
    assert.deepEqual(runForFirst.test.blocks, []);
    assert.deepEqual(runForSecond.test.blocks, []);

    const joinPath = `/tests/runs/${run.id}/attempts`;
    const join = (cookie, status = 201) =>
      request(joinPath, status, { method: "POST", body: consent, cookie });
    await request(joinPath, 400, {
      method: "POST",
      cookie: first,
      body: { ...consent, consent: false },
    });
    const [{ body: attempt }, { body: sameAttempt }] = await Promise.all([
      join(first),
      join(first),
    ]);
    assert.equal(attempt.id, sameAttempt.id);
    assert.deepEqual(attempt.run.test.blocks, draft.blocks);

    const updatedDraft = {
      ...draft,
      title: "Переименованная встреча",
      durationMinutes: 10,
      showWordCloud: false,
    };
    await request(`/admin/tests/${saved.id}`, 200, {
      method: "PUT",
      cookie: admin,
      body: updatedDraft,
    });
    const { body: lateAttempt } = await join(second);
    assert.equal(lateAttempt.run.test.title, title);
    assert.equal(lateAttempt.run.deadlineMs, run.deadlineMs);
    assert.equal(lateAttempt.run.showWordCloud, true);

    const answers = [
      {
        blockId,
        questionId,
        type: "open",
        value: "Встреча. Встреча! example@example.invalid",
      },
    ];
    const payload = {
      slug: saved.id,
      attemptId: attempt.id,
      runId: run.id,
      ...consent,
      reason: "manual",
      answers,
    };
    const submit = (body, cookie, status = 204) =>
      request("/tests/submissions", status, { method: "POST", cookie, body });
    await submit(payload, second, 403);
    await submit({ ...payload, reason: "expired" }, first, 409);
    await Promise.all([submit(payload, first), submit(payload, first)]);
    const alreadySubmitted = await join(first, 409);
    assert.equal(alreadySubmitted.body.error.code, "TEST_ALREADY_SUBMITTED");
    const different = await submit({ ...payload, answers: [{ ...answers[0], value: "Другой ответ" }] }, first, 409);
    assert.equal(different.body.error.code, "TEST_ALREADY_SUBMITTED");
    assert.equal(
      (await request(resultsPath, 200, { cookie: admin })).body.status,
      "running",
    );
    await request(resultsPath, 403, { cookie: first });
    const { body: ownDashboard } = await request("/me/dashboard", 200, {
      cookie: first,
    });
    assert.deepEqual(ownDashboard.tests, [{ title, slug: saved.id }]);
    assert.deepEqual(ownDashboard.events, [
      { title: eventTitle, slug: eventSlug },
    ]);
    const { body: otherDashboard } = await request("/me/dashboard", 200, {
      cookie: second,
    });
    assert.deepEqual(otherDashboard, { tests: [], events: [] });
    const { body: recent } = await request("/admin/respondents", 200, {
      cookie: admin,
    });
    const matching = recent.filter((row) => row.runId === run.id);
    assert.equal(matching.length, 1);
    const { code } = matching[0];
    const { body: respondent } = await request(
      "/admin/respondents/search",
      200,
      {
        method: "POST",
        cookie: admin,
        body: { code },
      },
    );
    assert.deepEqual(respondent.tests, [{ test: attempt.run.test, answers }]);
    assert.deepEqual(respondent.registrations, [
      {
        eventTitle,
        fields: [
          {
            label: "Эл. почта",
            value: "synthetic@example.invalid",
            visibility: "email",
          },
        ],
      },
    ]);

    if (databaseUrl) {
      await expireRun(run.id);
      await request(joinPath, 409, {
        method: "POST",
        body: consent,
        cookie: second,
      });
      await submit(payload, first);
      await submit({ ...payload, attemptId: lateAttempt.id }, second, 409);
      await submit(
        {
          ...payload,
          attemptId: lateAttempt.id,
          reason: "expired",
          answers: [],
        },
        second,
      );
      const { body: results } = await request(resultsPath, 200, {
        cookie: admin,
      });
      assert.equal(results.status, "finished");
      assert.equal(results.submitted, 2);
      assert.equal(results.showWordCloud, true);
      assert.deepEqual(results.words, [{ word: "встреча", count: 2 }]);
      assert.deepEqual(results.blocks[0].questions[0].categories, [
        { key: "answered", count: 1, percent: 50 },
        { key: "skipped", count: 1, percent: 50 },
      ]);

      const { body: nextRun } = await start();
      assert.notEqual(nextRun.id, run.id);
      assert.equal(nextRun.showWordCloud, false);
      assert.equal(nextRun.test.title, updatedDraft.title);
      assert.equal(
        (await request(resultsPath, 200, { cookie: admin })).body.status,
        "running",
      );
      const { body: nextRecent } = await request("/admin/respondents", 200, {
        cookie: admin,
      });
      assert.equal(
        nextRecent.some((row) => row.runId === run.id),
        false,
      );
    }
  },
);

test(
  "the host closes admission and collects cloud-only words during the grace period",
  { skip },
  async () => {
    const consent = { consent: true, consentVersion };
    const register = () =>
      request("/auth/register", 201, {
        method: "POST",
        body: {
          email: `${randomUUID()}@example.invalid`,
          password: randomUUID(),
          ...consent,
        },
      });
    const [
      { cookie: admin },
      { cookie: first },
      { cookie: second },
      { cookie: third },
      { cookie: fourth },
      { cookie: fifth },
      { cookie: afterCutoff },
      { cookie: late },
    ] = await Promise.all([
      request("/auth/login", 200, {
        method: "POST",
        body: { email: adminEmail, password: adminPassword },
      }),
      register(),
      register(),
      register(),
      register(),
      register(),
      register(),
      register(),
    ]);
    const blockId = randomUUID();
    const questionId = randomUUID();
    const wordCloud = { prompt: "Опишите встречу одним словом" };
    const { body: saved } = await request("/admin/tests", 201, {
      method: "POST",
      cookie: admin,
      body: {
        title: "Проверка облака слов",
        showWordCloud: true,
        wordCloud,
        durationMinutes: 5,
        blocks: [
          {
            id: blockId,
            questions: [
              { id: questionId, type: "open", text: "Как прошла встреча?" },
            ],
          },
        ],
      },
    });
    assert.equal(
      (await request(`/tests/${saved.id}`, 200)).body.wordCloud,
      undefined,
    );
    const { body: run } = await request(`/admin/tests/${saved.id}/runs`, 201, {
      method: "POST",
      cookie: admin,
    });
    const joinPath = `/tests/runs/${run.id}/attempts`;
    const join = (cookie, status = 201) =>
      request(joinPath, status, { method: "POST", cookie, body: consent });
    const [{ body: firstAttempt }, { body: secondAttempt }, { body: thirdAttempt },
      { body: fourthAttempt }, { body: fifthAttempt }, { body: afterCutoffAttempt }] = await Promise.all(
      [first, second, third, fourth, fifth, afterCutoff].map((cookie) => join(cookie)),
    );
    assert.deepEqual(firstAttempt.run.test.wordCloud, wordCloud);
    assert.equal(
      (await request(`/tests/${saved.id}/run`, 200, { cookie: late })).body.test
        .wordCloud,
      undefined,
    );

    const finishPath = `/admin/tests/${saved.id}/runs/${run.id}/finish`;
    await request(finishPath, 403, { method: "POST", cookie: first });
    const { body: finish } = await request(finishPath, 200, {
      method: "POST",
      cookie: admin,
    });
    const { body: repeat } = await request(finishPath, 200, {
      method: "POST",
      cookie: admin,
    });
    assert.ok(finish.finishRequestedAtMs >= run.startedAtMs);
    assert.equal(
      finish.submissionClosesAtMs,
      Math.min(run.deadlineMs, finish.finishRequestedAtMs + 15_000),
    );
    assert.equal(repeat.submissionClosesAtMs, finish.submissionClosesAtMs);
    await join(late, 409);
    const resultsPath = `/admin/tests/${saved.id}/results`;
    const { body: finishing } = await request(resultsPath, 200, {
      cookie: admin,
    });
    assert.equal(finishing.status, "finishing");
    assert.equal(finishing.deadlineMs, finish.submissionClosesAtMs);

    const submit = (attempt, cookie, fields, status = 204) =>
      request("/tests/submissions", status, {
        method: "POST",
        cookie,
        body: {
          ...consent,
          slug: saved.id,
          runId: run.id,
          attemptId: attempt.id,
          reason: "host_finish",
          answers: [],
          ...fields,
        },
      });
    const answer = { blockId, questionId, type: "open", value: "Практика" };
    const firstAnswer = {
      answers: [answer],
      words: ["Огонь", "Вдохновение", "Диалог"],
    };
    await submit(firstAttempt, first, { words: ["Огонь", "огонь"] }, 400);
    await submit(firstAttempt, first, firstAnswer);
    await submit(firstAttempt, first, { words: ["Команда"] }, 409);
    await submit(secondAttempt, second, { words: ["огонь", "Формат"] });
    await submit(thirdAttempt, third, { words: ["ОГОНЬ"] });
    await submit(fourthAttempt, fourth, { words: ["Лёд"] });
    await submit(fifthAttempt, fifth, { words: ["Клавиатура"] });
    if (databaseUrl) {
      await expireRun(run.id);
      await submit(afterCutoffAttempt, afterCutoff, { words: ["Примеры"] }, 409);
      await submit(firstAttempt, first, firstAnswer);
      const { body: results } = await request(resultsPath, 200, {
        cookie: admin,
      });
      assert.equal(results.status, "finished");
      assert.equal(results.submitted, 5);
      assert.deepEqual(results.words, [
        { word: "огонь", count: 3 },
        { word: "вдохновение", count: 1 },
        { word: "диалог", count: 1 },
        { word: "клавиатура", count: 1 },
        { word: "лёд", count: 1 },
        { word: "формат", count: 1 },
      ]);
    }
  },
);
