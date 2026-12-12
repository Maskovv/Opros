import { parseBody } from "../api/admin-request";
import { ApiError } from "../api/client";
import { MOCK_CONSENT_VERSION } from "../config/auth";
import { DEFAULT_ADMIN_PAGE_SIZE, DEFAULT_TEST_DURATION_MINUTES, TEST_FINISH_GRACE_SECONDS } from "../config/limits";
import { DEMO_TEST_SLUG } from "../config/test-flow";
import { DEMO_RESULTS_ID } from "../config/results";
import { testFlowText } from "../content/test-flow";
import { createRespondentCode, isRespondentCode } from "../lib/respondent-code";
import { aggregateQuestion, answerCategoryKeys, categoryKeys, summarizeQuestion } from "../lib/result-distribution";
import { testResultsSchema } from "../schemas/results";
import { guestSubmissionSchema, isValidTestAnswer, normalizeCloudWord, testSubmissionSchema, validateBlockAnswers } from "../schemas/test-flow";
import type { TestBuilderApi } from "../types/test-builder";
import type { SessionResponse } from "../types/auth";
import type { PublicTest, RespondentResult, TestFlowApi, TestRun, TestSubmission } from "../types/test-flow";
import { demoResults } from "./demo-results";

const demoTest: PublicTest = {
  slug: DEMO_TEST_SLUG, title: testFlowText.demoTitle, durationMinutes: DEFAULT_TEST_DURATION_MINUTES,
  blocks: [
    { id: "demo-first", questions: [
      { id: "79111cc3-8fb1-4371-b2ec-494680364e67", type: "open", text: "Что вам запомнилось на встрече?" },
      { id: "79111cc3-8fb1-4371-b2ec-494680364e68", type: "rating", text: "Как вы оцените встречу?", scale: 5 },
    ] },
    { id: "demo-second", questions: [
      { id: "79111cc3-8fb1-4371-b2ec-494680364e69", type: "yes_no", text: "Вы бы пришли на следующую встречу?",
        allowExplanation: true, allowOther: true },
    ] },
  ],
};

function createId() {
  return Array.from(crypto.getRandomValues(new Uint32Array(4)), (value) => value.toString(16).padStart(8, "0")).join("");
}

export function createMockTestFlow(
  builder: TestBuilderApi | null,
  getSession: () => Promise<SessionResponse | null>,
  generateCode = createRespondentCode,
): TestFlowApi {
  const attempts = new Map<string, { run: TestRun; accountId: string; version: string;
    submitted?: Pick<TestSubmission, "answers" | "words"> }>();
  const responses = new Map<string, RespondentResult & { runId: string; words?: string[] }>();
  const latestRuns = new Map<string, TestRun>();
  const guestRuns = new Map<string, TestRun>();
  const guestAttempts = new Map<string, boolean>();
  const guestTotals = new Map<string, { submitted: number; counts: Map<string, number> }>();
  const guestTexts = new Map<string, { id: string; text: string }[]>();
  let lastReceipt: "account" | "guest" | null = null;

  async function requireSession() {
    const session = await getSession();
    if (!session) throw new ApiError("UNAUTHORIZED", 401);
    return session.user;
  }

  async function requireAdmin() {
    const user = await requireSession();
    if (user.role !== "admin") throw new ApiError("FORBIDDEN", 403);
  }

  async function readTest(slug: string) {
    if (slug === DEMO_TEST_SLUG) return { test: structuredClone(demoTest), showWordCloud: false };
    if (!builder) return null;
    try {
      const saved = await builder.get(slug);
      return {
        test: { slug: saved.id, title: saved.title, durationMinutes: saved.durationMinutes, blocks: saved.blocks,
          ...(saved.participationMode === "guest" ? { participationMode: "guest" as const } : {}),
          ...(saved.wordCloud ? { wordCloud: saved.wordCloud } : {}) },
        showWordCloud: saved.showWordCloud,
      };
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) return null;
      throw error;
    }
  }

  return {
    async getTest(slug, after) {
      const run = latestRuns.get(slug);
      if (run?.test.participationMode === "guest" && run.id !== after) return { ...run.test, blocks: [] };
      if (run && run.id !== after && Date.now() < run.deadlineMs) return structuredClone(run.test);
      const saved = (await readTest(slug))?.test;
      if (run && run.id !== after && saved?.participationMode === "guest") return structuredClone(run.test);
      return saved?.participationMode === "guest" ? { ...saved, blocks: [] } : saved ?? null;
    },
    async getGuestRun(slug, after) {
      const run = latestRuns.get(slug);
      if (!run || run.id === after) {
        if ((await readTest(slug))?.test.participationMode !== "guest")
          throw new ApiError("TEST_ACCESS_MODE_MISMATCH", 409);
        return { status: "waiting" };
      }
      if (run.test.participationMode !== "guest") throw new ApiError("TEST_ACCESS_MODE_MISMATCH", 409);
      const now = Date.now();
      const deadlineMs = run.submissionClosesAtMs ?? run.deadlineMs + TEST_FINISH_GRACE_SECONDS * 1000;
      if (now >= deadlineMs) return { status: "closed" };
      if (run.finishRequestedAtMs !== undefined || now >= run.deadlineMs)
        return { status: "finishing", runId: run.id, deadlineMs };
      return { status: "active", runId: run.id, deadlineMs: run.deadlineMs };
    },
    async beginGuestAttempt(id) {
      const run = Array.from(latestRuns.values()).find((item) => item.id === id);
      if (!run) throw new ApiError("TEST_NOT_FOUND", 404);
      if (run.test.participationMode !== "guest") throw new ApiError("TEST_ACCESS_MODE_MISMATCH", 409);
      if (Date.now() >= run.deadlineMs || run.finishRequestedAtMs !== undefined) throw new ApiError("TEST_CLOSED", 409);
      if (guestAttempts.get(id)) return { status: "submitted" };
      lastReceipt = null;
      guestAttempts.set(id, false);
      return { status: "ready", run: structuredClone(run) };
    },
    async submitGuest(id, input) {
      const run = Array.from(latestRuns.values()).find((item) => item.id === id);
      if (!run || !guestAttempts.has(id)) throw new ApiError("UNAUTHORIZED", 401);
      const payload = parseBody(guestSubmissionSchema, input);
      if (guestAttempts.get(id)) { lastReceipt = "guest"; return; }
      const now = Date.now();
      const finish = run.submissionClosesAtMs;
      const valid = finish === undefined
        ? now < run.deadlineMs + TEST_FINISH_GRACE_SECONDS * 1000 &&
          payload.reason === (now < run.deadlineMs ? "manual" : "expired")
        : now < finish && payload.reason !== "expired";
      if (!valid) throw new ApiError("TEST_TIME_CONFLICT", 409);
      if (payload.answers.some((answer) => {
        const question = run.test.blocks.find(({ id }) => id === answer.blockId)?.questions.find(({ id }) => id === answer.questionId);
        return !question || !isValidTestAnswer(question, answer);
      }) || (payload.reason === "manual" && run.test.blocks.some(({ id }) =>
        validateBlockAnswers(run.test, id, payload.answers).length))) throw new ApiError("VALIDATION_ERROR", 400);
      const totals = guestTotals.get(id) ?? { submitted: 0, counts: new Map<string, number>() };
      totals.submitted++;
      for (const answer of payload.answers) {
        const questionKey = `${answer.blockId}/${answer.questionId}`;
        const categories = answerCategoryKeys(answer);
        const keys = answer.type === "multiple_choice" ? [...categories, "answered"] : categories;
        if (answer.type === "open") {
          const textKey = `${id}/${questionKey}`;
          const items = guestTexts.get(textKey) ?? [];
          items.push({ id: createId(), text: answer.value });
          guestTexts.set(textKey, items);
        }
        for (const category of keys) {
          const key = `${questionKey}/${category}`;
          totals.counts.set(key, (totals.counts.get(key) ?? 0) + 1);
        }
      }
      guestTotals.set(id, totals);
      guestAttempts.set(id, true);
      lastReceipt = "guest";
    },
    async getRun(slug) {
      const user = await requireSession();
      const run = latestRuns.get(slug);
      if (run?.test.participationMode === "guest") {
        if (user.role !== "admin") throw new ApiError("TEST_ACCESS_MODE_MISMATCH", 409);
        return { ...run, test: { ...run.test, blocks: [] } };
      }
      return structuredClone(run ?? null);
    },
    async getResults(id) {
      await requireAdmin();
      if (id === DEMO_RESULTS_ID) return testResultsSchema.parse(demoResults);
      const saved = await readTest(id);
      if (!saved) return null;
      const run = latestRuns.get(id);
      const header = { id, title: run?.test.title ?? saved.test.title, demo: false };
      if (!run) return testResultsSchema.parse({ ...header, status: "not_started" });
      const deadlineMs = run.submissionClosesAtMs ?? run.deadlineMs;
      if (Date.now() < deadlineMs) {
        return testResultsSchema.parse({ ...header, status: run.finishRequestedAtMs ? "finishing" : "running", deadlineMs });
      }
      if (run.test.participationMode === "guest") {
        const closes = run.submissionClosesAtMs ?? (run.deadlineMs + TEST_FINISH_GRACE_SECONDS * 1000);
        if (Date.now() < closes) return testResultsSchema.parse({ ...header, status: "finishing", deadlineMs: closes });
        const totals = guestTotals.get(run.id);
        const submitted = totals?.submitted ?? 0;
        return testResultsSchema.parse({
          ...header, participationMode: "guest", status: "finished", runId: run.id, submitted, showWordCloud: false, codes: [], words: [],
          blocks: run.test.blocks.map(({ id, questions }) => ({ id, questions: questions.map((question) => {
            const choices = categoryKeys(question);
            const counts = choices.map((choice) => totals?.counts.get(`${id}/${question.id}/${choice}`) ?? 0);
            const answered = question.type === "multiple_choice"
              ? totals?.counts.get(`${id}/${question.id}/answered`) ?? 0
              : counts.reduce((sum, count) => sum + count, 0);
            const skipped = submitted - answered;
            if (question.type === "open") counts[1] = skipped;
            return summarizeQuestion(question, counts, skipped, answered);
          }) })),
        });
      }
      const submitted = Array.from(responses.values()).filter(({ runId }) => runId === run.id);
      const answers = submitted.map((response) => response.answers);
      const counts = new Map<string, number>();
      for (const { words } of submitted) {
        for (const word of new Set((words ?? []).map(normalizeCloudWord))) {
          counts.set(word, (counts.get(word) ?? 0) + 1);
        }
      }
      return testResultsSchema.parse({
        ...header,
        status: "finished",
        submitted: submitted.length,
        blocks: run.test.blocks.map(({ id, questions }) => ({
          id, questions: questions.map((question) => aggregateQuestion(id, question, answers)),
        })),
        showWordCloud: run.showWordCloud,
        words: Array.from(counts, ([word, count]) => ({ word, count })),
        codes: submitted.map(({ code }) => code),
      });
    },
    async getGuestOpenAnswers({ id, runId, blockId, questionId, page }) {
      await requireAdmin();
      const run = guestRuns.get(runId);
      const question = run?.test.blocks.find((block) => block.id === blockId)?.questions.find((item) => item.id === questionId);
      if (run?.slug !== id || question?.type !== "open") throw new ApiError("TEST_NOT_FOUND", 404);
      if (Date.now() < (run.submissionClosesAtMs ?? run.deadlineMs + TEST_FINISH_GRACE_SECONDS * 1000))
        throw new ApiError("TEST_RESULTS_PENDING", 409);
      if (!Number.isSafeInteger(page) || page < 1) throw new ApiError("VALIDATION_ERROR", 400);
      const pageSize = DEFAULT_ADMIN_PAGE_SIZE;
      const records = guestTexts.get(`${runId}/${blockId}/${questionId}`) ?? [];
      const start = (page - 1) * pageSize;
      const items = [...records].sort((a, b) => a.id.localeCompare(b.id))
        .slice(start, start + pageSize).map(({ text }) => ({ text }));
      return { items, total: records.length, page, pageSize };
    },
    async startRun(slug) {
      await requireAdmin();
      const snapshot = await readTest(slug);
      if (!snapshot) throw new ApiError("TEST_NOT_FOUND", 404);
      const now = Date.now();
      const previous = latestRuns.get(slug);
      if (previous && now < (previous.submissionClosesAtMs ?? previous.deadlineMs)) return structuredClone(previous);
      const run = { id: createId(), slug, startedAtMs: now,
        deadlineMs: now + snapshot.test.durationMinutes * 60_000, ...snapshot };
      latestRuns.set(slug, run);
      if (run.test.participationMode === "guest") guestRuns.set(run.id, run);
      return structuredClone(run);
    },
    async finishRun(slug, runId) {
      await requireAdmin();
      const run = latestRuns.get(slug);
      if (run?.id !== runId) throw new ApiError("TEST_NOT_FOUND", 404);
      const now = Date.now();
      if (run.finishRequestedAtMs === undefined) {
        if (now >= run.deadlineMs) throw new ApiError("TEST_CLOSED", 409);
        run.finishRequestedAtMs = now;
        run.submissionClosesAtMs = Math.min(now + TEST_FINISH_GRACE_SECONDS * 1000, run.deadlineMs);
      }
      return structuredClone(run);
    },
    async beginAttempt(runId, consent, consentVersion) {
      const user = await requireSession();
      if (consent !== true) throw new ApiError("VALIDATION_ERROR", 400);
      if (consentVersion !== MOCK_CONSENT_VERSION) throw new ApiError("CONSENT_VERSION_INVALID", 400);
      const run = Array.from(latestRuns.values()).find(({ id }) => id === runId);
      if (!run) throw new ApiError("TEST_NOT_FOUND", 404);
      if (run.test.participationMode === "guest") throw new ApiError("TEST_ACCESS_MODE_MISMATCH", 409);
      if (run.finishRequestedAtMs !== undefined || Date.now() >= run.deadlineMs) throw new ApiError("TEST_CLOSED", 409);
      const previous = Array.from(attempts.entries()).find(([, attempt]) => attempt.run.id === runId && attempt.accountId === user.id);
      if (previous) {
        if (previous[1].submitted) throw new ApiError("TEST_ALREADY_SUBMITTED", 409);
        return { id: previous[0], run: structuredClone(run) };
      }
      const id = createId();
      attempts.set(id, { run, accountId: user.id, version: consentVersion });
      return { id, run: structuredClone(run) };
    },
    async submit(input) {
      const receivedAt = Date.now();
      const user = await requireSession();
      const payload = parseBody(testSubmissionSchema, input);
      const attempt = attempts.get(payload.attemptId);
      if (!attempt || attempt.run.id !== payload.runId || attempt.run.slug !== payload.slug) {
        throw new ApiError("TEST_NOT_FOUND", 404);
      }
      if (attempt.accountId !== user.id) throw new ApiError("FORBIDDEN", 403);
      if (payload.consentVersion !== attempt.version) throw new ApiError("CONSENT_VERSION_INVALID", 400);
      if (attempt.submitted) {
        if (JSON.stringify(attempt.submitted.answers) !== JSON.stringify(payload.answers)
          || JSON.stringify(attempt.submitted.words) !== JSON.stringify(payload.words)) {
          throw new ApiError("TEST_ALREADY_SUBMITTED", 409);
        }
        lastReceipt = "account";
        return;
      }
      const isExpired = receivedAt >= attempt.run.deadlineMs;
      const finishClosed = attempt.run.submissionClosesAtMs;
      const validTime = finishClosed === undefined
        ? payload.reason !== "host_finish" && isExpired === (payload.reason === "expired")
        : payload.reason !== "expired" && receivedAt < finishClosed;
      if (!validTime) throw new ApiError("TEST_TIME_CONFLICT", 409);
      const { test } = attempt.run;
      if ((!test.wordCloud && payload.words) || (test.wordCloud && payload.reason === "manual" && !payload.words)) {
        throw new ApiError("VALIDATION_ERROR", 400);
      }
      if (payload.answers.some((answer) => {
        const question = test.blocks.find(({ id }) => id === answer.blockId)
          ?.questions.find(({ id }) => id === answer.questionId);
        return !question || !isValidTestAnswer(question, answer);
      })) throw new ApiError("VALIDATION_ERROR", 400);
      if (payload.reason === "manual" && test.blocks.some(({ id }) => validateBlockAnswers(test, id, payload.answers).length)) {
        throw new ApiError("VALIDATION_ERROR", 400);
      }

      let code = generateCode();
      while (responses.has(code)) code = generateCode();
      responses.set(code, { code, test, runId: attempt.run.id, answers: payload.answers,
        ...(payload.words ? { words: payload.words } : {}) });
      attempt.submitted = { answers: payload.answers, words: payload.words };
      lastReceipt = "account";
    },
    hasReceipt: () => lastReceipt !== null,
    hasGuestReceipt: () => lastReceipt === "guest",
    clearReceipt() { lastReceipt = null; },
    async findRespondent(code) {
      await requireAdmin();
      const result = isRespondentCode(code) && responses.get(code);
      return result ? structuredClone(result) : null;
    },
    async listRecentRespondentCodes() {
      await requireAdmin();
      return Array.from(responses.values()).reverse()
        .filter(({ test, runId }) => latestRuns.get(test.slug)?.id === runId)
        .map(({ runId, test, code }) => ({ runId, testTitle: test.title, code }));
    },
  };
}
