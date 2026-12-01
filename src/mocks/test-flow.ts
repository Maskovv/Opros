import { parseBody } from "../api/admin-request";
import { ApiError } from "../api/client";
import { MOCK_CONSENT_VERSION } from "../config/auth";
import { MIN_TEST_DURATION_MINUTES } from "../config/limits";
import { DEMO_TEST_SLUG } from "../config/test-flow";
import { createRespondentCode, isRespondentCode } from "../lib/respondent-code";
import { isValidTestAnswer, testSubmissionSchema, validateBlockAnswers } from "../schemas/test-flow";
import type { TestBuilderApi } from "../types/test-builder";
import type { PublicTest, RespondentResult, TestFlowApi, TestReceipt } from "../types/test-flow";

const demoTest: PublicTest = {
  slug: DEMO_TEST_SLUG, title: "Обратная связь о встрече", durationMinutes: MIN_TEST_DURATION_MINUTES,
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

export function createMockTestFlow(builder: TestBuilderApi | null, generateCode = createRespondentCode): TestFlowApi {
  const attempts = new Map<string, TestReceipt>();
  const responses = new Map<string, RespondentResult>();
  let lastReceipt: TestReceipt | null = null;

  async function getTest(slug: string): Promise<PublicTest | null> {
    if (slug === DEMO_TEST_SLUG) return structuredClone(demoTest);
    if (!builder) return null;
    try {
      const saved = await builder.get(slug);
      return { slug: saved.id, title: saved.title, durationMinutes: saved.durationMinutes, blocks: saved.blocks };
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) return null;
      throw error;
    }
  }

  return {
    getTest,
    async submit(input) {
      const payload = parseBody(testSubmissionSchema, input);
      if (payload.consentVersion !== MOCK_CONSENT_VERSION) throw new ApiError("CONSENT_VERSION_INVALID", 400);
      const test = await getTest(payload.slug);
      if (!test) throw new ApiError("TEST_NOT_FOUND", 404);
      const previous = attempts.get(payload.attemptId);
      if (previous) return { ...previous };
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
      const receipt = { code };
      responses.set(code, { code, test, answers: payload.answers });
      attempts.set(payload.attemptId, receipt);
      lastReceipt = receipt;
      return { ...receipt };
    },
    getReceipt: () => lastReceipt && { ...lastReceipt },
    clearReceipt() { lastReceipt = null; },
    async findRespondent(code) {
      const result = isRespondentCode(code) && responses.get(code);
      return result ? structuredClone(result) : null;
    },
  };
}
