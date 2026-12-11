import { afterEach, expect, test, vi } from "vitest";
import { createMockTestFlow } from "../mocks/test-flow";
import { createMockTestBuilder } from "../mocks/test-builder";
import { DEMO_TEST_SLUG } from "../config/test-flow";
import { DEMO_RESULTS_ID } from "../config/results";
import { MOCK_CONSENT_VERSION } from "../config/auth";
import { currentTestTime, getRemainingSeconds } from "../components/test-flow/attempt-state";
import type { TestFlowApi, TestSubmission } from "../types/test-flow";
import type { Role } from "../types/auth";
import { createTestFlowApi } from "./test-flow";

test("loads guest text from the admin-only route for the specific run and question", async () => {
  const result = { items: [{ text: "Разбор примеров" }], total: 1, page: 2, pageSize: 20 };
  const fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json(result));
  const api = createTestFlowApi(fetcher);
  await expect(api.getGuestOpenAnswers({ id: "test", runId: "run", blockId: "block", questionId: "question", page: 2 }))
    .resolves.toEqual(result);
  expect(fetcher.mock.calls[0]?.[0]).toBe("/api/admin/tests/test/runs/run/blocks/block/questions/question/open-answers?page=2");
});

test("guest submissions send answers through their own route without account or consent data", async () => {
  const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 204 }));
  const api = createTestFlowApi(fetcher);
  const payload = { reason: "expired" as const, answers: [] };
  await api.submitGuest("run", payload);
  expect(fetcher.mock.calls[0]?.[0]).toBe("/api/tests/guest/runs/run/submission");
  expect(JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body))).toEqual(payload);
  expect(api.hasGuestReceipt()).toBe(true);
});

const session = (role: Role) => ({ user: { role, id: role } });
const adminSession = async () => session("admin");

const input: TestSubmission = {
  slug: DEMO_TEST_SLUG, runId: "run", attemptId: "first", consent: true, consentVersion: MOCK_CONSENT_VERSION,
  reason: "expired", answers: [],
};

afterEach(() => vi.useRealTimers());

test("anchors a guest attempt to the HTTP server clock when the phone is 150 seconds fast", async () => {
  vi.useFakeTimers({ toFake: ["Date", "performance"] });
  const serverStart = Date.parse("2026-12-12T10:00:00Z");
  vi.setSystemTime(serverStart + 150_000);
  const run = await createMockTestFlow(null, adminSession).startRun(DEMO_TEST_SLUG);
  const response = Response.json({
    status: "ready",
    run: { ...run, startedAtMs: serverStart, deadlineMs: serverStart + 180_000 },
  }, { status: 201, headers: { Date: "Sat, 12 Dec 2026 10:00:00 GMT" } });
  const api = createTestFlowApi(async () => response);

  const attempt = await api.beginGuestAttempt(run.id);
  if (attempt.status !== "ready") throw new Error("Expected an open guest attempt");
  expect(getRemainingSeconds(attempt.run.deadlineMs, currentTestTime(attempt.run.clock))).toBe(180);

  vi.advanceTimersByTime(2000);
  vi.setSystemTime(serverStart - 120_000);
  expect(getRemainingSeconds(attempt.run.deadlineMs, currentTestTime(attempt.run.clock))).toBe(178);
});

test("the guest status response provides a fresh clock after the phone sleeps", async () => {
  vi.useFakeTimers({ toFake: ["Date", "performance"] });
  const startedAt = Date.parse("2026-12-12T10:00:00Z");
  vi.setSystemTime(startedAt + 150_000);
  const deadlineMs = startedAt + 180_000;
  const response = Response.json({ status: "active", runId: "run", deadlineMs }, {
    headers: { Date: "Sat, 12 Dec 2026 10:01:00 GMT" },
  });
  const phase = await createTestFlowApi(async () => response).getGuestRun("test");
  expect(getRemainingSeconds(deadlineMs, currentTestTime(phase.clock))).toBe(120);
});

async function attemptInput(api: TestFlowApi, runId: string) {
  const attempt = await api.beginAttempt(runId, true, MOCK_CONSENT_VERSION);
  return { ...input, runId, attemptId: attempt.id };
}

test("allowsEmptyExpiredAttempt and recordsOneCodeForRepeatedAttempt", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  const api = createMockTestFlow(null, adminSession);
  await expect(api.getTest(DEMO_TEST_SLUG)).resolves.toMatchObject({ slug: DEMO_TEST_SLUG });
  await expect(api.getTest("missing")).resolves.toBeNull();
  const run = await api.startRun(DEMO_TEST_SLUG);
  const submission = await attemptInput(api, run.id);
  vi.setSystemTime(run.deadlineMs);
  await Promise.all([api.submit(submission), api.submit(submission)]);
  const recent = await api.listRecentRespondentCodes();
  expect(recent).toHaveLength(1);
  expect(recent[0].code).toMatch(/^R-[A-HJKMNP-Z2-9]{6}$/);
  expect(api.hasReceipt()).toBe(true);
  api.clearReceipt();
  expect(api.hasReceipt()).toBe(false);
  await expect(api.findRespondent(recent[0].code)).resolves.toMatchObject({ answers: [] });
  await expect(api.findRespondent("R-AAAAA")).resolves.toBeNull();
});

test("rejects unknown answers, outdated consent and incomplete manual attempts", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  const api = createMockTestFlow(null, adminSession);
  const run = await api.startRun(DEMO_TEST_SLUG);
  await expect(api.beginAttempt(run.id, false as never, MOCK_CONSENT_VERSION)).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
  const submission = await attemptInput(api, run.id);
  await expect(api.submit({ ...submission, consentVersion: "old" })).rejects.toMatchObject({ code: "CONSENT_VERSION_INVALID" });
  await expect(api.submit({ ...submission, reason: "manual" })).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
  vi.setSystemTime(run.deadlineMs);
  await expect(api.submit({
    ...submission, answers: [{ blockId: "unknown", questionId: "unknown", type: "open", value: "Ответ" }],
  })).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
});

test("regenerates the respondent code after a collision", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  const generate = vi.fn().mockReturnValueOnce("R-AAAAAA").mockReturnValueOnce("R-AAAAAA").mockReturnValueOnce("R-BBBBBB");
  let accountId = "first";
  const api = createMockTestFlow(null, async () => ({ user: { role: "admin", id: accountId } }), generate);
  const run = await api.startRun(DEMO_TEST_SLUG);
  const first = await attemptInput(api, run.id);
  accountId = "second";
  const second = await attemptInput(api, run.id);
  vi.setSystemTime(run.deadlineMs);
  accountId = "first";
  await api.submit(first);
  accountId = "second";
  await api.submit(second);
  expect(await api.listRecentRespondentCodes()).toEqual([
    expect.objectContaining({ code: "R-BBBBBB" }), expect.objectContaining({ code: "R-AAAAAA" }),
  ]);
  expect(generate).toHaveBeenCalledTimes(3);
});

test("startsOnlyForAdmin", async () => {
  const guest = createMockTestFlow(null, async () => null);
  const user = createMockTestFlow(null, async () => session("user"));
  await expect(guest.startRun(DEMO_TEST_SLUG)).rejects.toMatchObject({ status: 401 });
  await expect(user.startRun(DEMO_TEST_SLUG)).rejects.toMatchObject({ status: 403 });
  await expect(createMockTestFlow(null, adminSession).startRun(DEMO_TEST_SLUG)).resolves.toMatchObject({ slug: DEMO_TEST_SLUG });
});

test("finishing leaves ten seconds for submissions", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  const api = createMockTestFlow(null, adminSession);
  const run = await api.startRun(DEMO_TEST_SLUG);
  const requestedAt = Date.now();
  const finished = await api.finishRun(DEMO_TEST_SLUG, run.id);
  expect(finished.submissionClosesAtMs).toBe(requestedAt + 10_000);
});

test("finishing closes entry immediately and saves one partial submission before the original deadline", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  let accountId = "first";
  const api = createMockTestFlow(null, async () => ({ user: { role: "admin", id: accountId } }));
  const run = await api.startRun(DEMO_TEST_SLUG);
  const submission = await attemptInput(api, run.id);
  accountId = "late";
  const late = await attemptInput(api, run.id);
  vi.setSystemTime(run.deadlineMs - 2000);
  const finished = await api.finishRun(DEMO_TEST_SLUG, run.id);
  expect(finished.submissionClosesAtMs).toBe(run.deadlineMs);
  await expect(api.finishRun(DEMO_TEST_SLUG, run.id)).resolves.toEqual(finished);
  await expect(api.beginAttempt(run.id, true, MOCK_CONSENT_VERSION)).rejects.toMatchObject({ code: "TEST_CLOSED" });
  accountId = "first";
  await api.submit({ ...submission, reason: "host_finish" });
  vi.setSystemTime(run.deadlineMs);
  await expect(api.submit({ ...submission, reason: "host_finish" })).resolves.toBeUndefined();
  accountId = "late";
  await expect(api.submit({ ...late, reason: "host_finish" })).rejects.toMatchObject({ code: "TEST_TIME_CONFLICT" });
  expect(await api.listRecentRespondentCodes()).toHaveLength(1);
});

test("reusesActiveRunUntilDeadline", async () => {
  const clock = vi.spyOn(Date, "now").mockReturnValue(1000);
  try {
    const api = createMockTestFlow(null, adminSession);
    await expect(api.getRun(DEMO_TEST_SLUG)).resolves.toBeNull();
    const [run, duplicate] = await Promise.all([api.startRun(DEMO_TEST_SLUG), api.startRun(DEMO_TEST_SLUG)]);
    expect(duplicate).toEqual(run);
    expect(run.deadlineMs).toBe(301_000);
    clock.mockReturnValue(run.deadlineMs);
    const next = await api.startRun(DEMO_TEST_SLUG);
    expect(next.id).not.toBe(run.id);
    expect(next.startedAtMs).toBe(run.deadlineMs);
    await expect(api.getRun(DEMO_TEST_SLUG)).resolves.toEqual(next);
  } finally {
    clock.mockRestore();
  }
});

test("cannotSubmitWithoutSessionOrRun and lateJoinUsesExistingDeadline", async () => {
  const getSession = vi.fn().mockResolvedValue(session("admin"));
  const clock = vi.spyOn(Date, "now").mockReturnValue(1000);
  try {
    const api = createMockTestFlow(null, getSession);
    await expect(api.beginAttempt("missing", true, MOCK_CONSENT_VERSION)).rejects.toMatchObject({ status: 404 });
    const run = await api.startRun(DEMO_TEST_SLUG);
    clock.mockReturnValue(61_000);
    const attempt = await api.beginAttempt(run.id, true, MOCK_CONSENT_VERSION);
    expect(attempt.run.deadlineMs).toBe(301_000);
    await expect(api.submit({ ...input, attemptId: attempt.id, runId: run.id })).rejects.toMatchObject({ status: 409 });
    clock.mockReturnValue(run.deadlineMs);
    getSession.mockResolvedValue(null);
    await expect(api.submit({ ...input, attemptId: attempt.id, runId: run.id })).rejects.toMatchObject({ status: 401 });
    getSession.mockResolvedValue(session("user"));
    await expect(api.submit({ ...input, attemptId: attempt.id, runId: run.id })).rejects.toMatchObject({ status: 403 });
  } finally {
    clock.mockRestore();
  }
});

test("doesNotRebindAttemptToNewRun", async () => {
  const clock = vi.spyOn(Date, "now").mockReturnValue(1000);
  try {
    const api = createMockTestFlow(null, adminSession);
    const run = await api.startRun(DEMO_TEST_SLUG);
    const attempt = await api.beginAttempt(run.id, true, MOCK_CONSENT_VERSION);
    clock.mockReturnValue(run.deadlineMs);
    const next = await api.startRun(DEMO_TEST_SLUG);
    await expect(api.submit({ ...input, attemptId: attempt.id, runId: next.id })).rejects.toMatchObject({ status: 404 });
    await expect(api.submit({ ...input, attemptId: attempt.id, runId: run.id, reason: "manual" })).rejects.toMatchObject({ status: 409 });
    await expect(api.submit({ ...input, attemptId: attempt.id, runId: run.id })).resolves.toBeUndefined();
  } finally {
    clock.mockRestore();
  }
});

test("listsOnlyCurrentRunCodesForAdmin", async () => {
  const getSession = vi.fn().mockResolvedValue(session("admin"));
  const clock = vi.spyOn(Date, "now").mockReturnValue(1000);
  try {
    const generate = vi.fn().mockReturnValueOnce("R-AAAAAA").mockReturnValueOnce("R-BBBBBB");
    const api = createMockTestFlow(null, getSession, generate);
    const first = await api.startRun(DEMO_TEST_SLUG);
    const firstAttempt = await api.beginAttempt(first.id, true, MOCK_CONSENT_VERSION);
    clock.mockReturnValue(first.deadlineMs);
    await api.submit({ ...input, attemptId: firstAttempt.id, runId: first.id });
    const next = await api.startRun(DEMO_TEST_SLUG);
    expect(await api.listRecentRespondentCodes()).toEqual([]);
    const nextAttempt = await api.beginAttempt(next.id, true, MOCK_CONSENT_VERSION);
    clock.mockReturnValue(next.deadlineMs);
    await api.submit({ ...input, attemptId: nextAttempt.id, runId: next.id });
    expect(await api.listRecentRespondentCodes()).toEqual([expect.objectContaining({ code: "R-BBBBBB", runId: next.id })]);
    await expect(api.findRespondent("R-AAAAAA")).resolves.toMatchObject({ code: "R-AAAAAA" });
    getSession.mockResolvedValue(session("user"));
    await expect(api.listRecentRespondentCodes()).rejects.toMatchObject({ status: 403 });
    await expect(api.findRespondent("R-AAAAAA")).rejects.toMatchObject({ status: 403 });
  } finally {
    clock.mockRestore();
  }
});

test("acceptsManualSubmissionReceivedBeforeDeadlineWhenSessionCheckTakesLonger", async () => {
  const clock = vi.spyOn(Date, "now").mockReturnValue(1000);
  const getSession = vi.fn().mockResolvedValue(session("admin"));
  try {
    const api = createMockTestFlow(null, getSession);
    const run = await api.startRun(DEMO_TEST_SLUG);
    const submission = await attemptInput(api, run.id);
    const [first, second] = run.test.blocks;
    const answers: TestSubmission["answers"] = [
      { blockId: first.id, questionId: first.questions[0].id, type: "open", value: "Ответ" },
      { blockId: first.id, questionId: first.questions[1].id, type: "rating", value: 5 },
      { blockId: second.id, questionId: second.questions[0].id, type: "yes_no", value: "yes" },
    ];
    clock.mockReturnValue(run.deadlineMs - 1);
    getSession.mockImplementationOnce(async () => {
      clock.mockReturnValue(run.deadlineMs + 250);
      return session("admin");
    });
    await expect(api.submit({ ...submission, reason: "manual", answers })).resolves.toBeUndefined();
    expect(await api.listRecentRespondentCodes()).toHaveLength(1);
  } finally {
    clock.mockRestore();
  }
});

test("usesFrozenTitleDurationAndQuestionsUntilTheNextRun", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  const builder = createMockTestBuilder();
  const api = createMockTestFlow(builder, adminSession);
  const demo = (await api.getTest(DEMO_TEST_SLUG))!;
  const blocks = demo.blocks.map((block) => ({ ...block, id: crypto.randomUUID() }));
  const saved = await builder.create({ title: "Версия запуска", durationMinutes: 5, blocks, showWordCloud: false });
  const run = await api.startRun(saved.id);
  await builder.update(saved.id, { title: "Новый черновик", durationMinutes: 10, blocks: blocks.slice(0, 1), showWordCloud: false });
  expect(await api.getTest(saved.id)).toEqual(run.test);
  expect(await api.startRun(saved.id)).toEqual(run);
  vi.setSystemTime(run.deadlineMs);
  expect((await api.startRun(saved.id)).test).toMatchObject({
    title: "Новый черновик", durationMinutes: 10, blocks: [blocks[0]],
  });
});

test("results require an administrator and include a separate example", async () => {
  const getSession = vi.fn().mockResolvedValue(null);
  const api = createMockTestFlow(null, getSession);
  await expect(api.getResults(DEMO_RESULTS_ID)).rejects.toMatchObject({ status: 401 });
  getSession.mockResolvedValue(session("user"));
  await expect(api.getResults(DEMO_RESULTS_ID)).rejects.toMatchObject({ status: 403 });
  getSession.mockResolvedValue(session("admin"));
  await expect(api.getResults("missing")).resolves.toBeNull();
  await expect(api.getResults(DEMO_RESULTS_ID)).resolves.toMatchObject({
    status: "finished", demo: true, submitted: 17, showWordCloud: true, codes: [],
    words: expect.arrayContaining([{ word: "практика", count: 11 }]),
  });
  await expect(api.getResults(DEMO_TEST_SLUG)).resolves.toMatchObject({ status: "not_started", demo: false });
});

test("results freeze settings and isolate runs, including sends accepted after the deadline", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  const builder = createMockTestBuilder();
  const api = createMockTestFlow(builder, adminSession, () => "R-AAAAAA");
  const example = (await api.getTest(DEMO_TEST_SLUG))!;
  const blocks = example.blocks.map((block) => ({ ...block, id: crypto.randomUUID() }));
  const draft = { title: "Тест результатов", durationMinutes: 5, showWordCloud: true, blocks };
  const saved = await builder.create(draft);
  const run = await api.startRun(saved.id);
  const attempt = await attemptInput(api, run.id);
  await builder.update(saved.id, { ...draft, title: "Новая версия", showWordCloud: false });
  await expect(api.getResults(saved.id)).resolves.toMatchObject({ status: "running", title: draft.title, deadlineMs: run.deadlineMs });
  vi.setSystemTime(run.deadlineMs);
  await expect(api.getResults(saved.id)).resolves.toMatchObject({ status: "finished", submitted: 0, showWordCloud: true });
  await api.submit({ ...attempt, slug: saved.id });
  const results = await api.getResults(saved.id);
  expect(results).toMatchObject({ status: "finished", submitted: 1, title: draft.title, codes: ["R-AAAAAA"], words: [] });
  if (results?.status !== "finished") throw new Error("Missing finished results");
  expect(results.blocks[0].questions[0]).toMatchObject({
    skipped: 1, categories: [{ count: 0, percent: 0 }, { count: 1, percent: 100 }],
  });
  const next = await api.startRun(saved.id);
  vi.setSystemTime(next.deadlineMs);
  await expect(api.getResults(saved.id)).resolves.toMatchObject({
    status: "finished", submitted: 0, title: "Новая версия", showWordCloud: false, codes: [],
  });
});
