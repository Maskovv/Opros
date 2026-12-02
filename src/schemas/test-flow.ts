import { z } from "zod";
import { MAX_QUESTIONS_PER_BLOCK, MAX_TEST_BLOCKS, RATING_SCALE_VALUES } from "../config/limits";
import type { Question } from "../types/questions";
import type { PublicTest, TestAnswer } from "../types/test-flow";

const text = z.string().trim().min(1);
const key = { blockId: text, questionId: text };
export const testAnswerSchema = z.discriminatedUnion("type", [
  z.strictObject({ ...key, type: z.literal("open"), value: text }),
  z.strictObject({ ...key, type: z.literal("rating"), value: z.int().min(1).max(Math.max(...RATING_SCALE_VALUES)) }),
  z.strictObject({
    ...key, type: z.literal("yes_no"), value: z.enum(["yes", "no", "other"]),
    explanation: text.optional(), other: text.optional(),
  }),
]).refine((answer) => answer.type !== "yes_no" || (answer.value === "other") === Boolean(answer.other));

export const testSubmissionSchema = z.strictObject({
  slug: text, runId: text, attemptId: text, consent: z.literal(true), consentVersion: text,
  reason: z.enum(["manual", "expired"]),
  answers: z.array(testAnswerSchema).max(MAX_QUESTIONS_PER_BLOCK * MAX_TEST_BLOCKS),
}).refine(({ answers }) => new Set(answers.map(({ blockId, questionId }) => JSON.stringify([blockId, questionId]))).size === answers.length);

export function isValidTestAnswer(question: Question, answer: TestAnswer) {
  if (question.type !== answer.type || !testAnswerSchema.safeParse(answer).success) return false;
  if (question.type === "rating" && answer.type === "rating") return answer.value <= question.scale;
  if (question.type === "yes_no" && answer.type === "yes_no") {
    return (answer.value !== "other" || question.allowOther) && (!answer.explanation || question.allowExplanation);
  }
  return true;
}

export function validateBlockAnswers(test: PublicTest, blockId: string, answers: TestAnswer[]): string[] {
  const block = test.blocks.find(({ id }) => id === blockId);
  return block?.questions.filter((question) => !answers.some((answer) =>
    answer.blockId === blockId && answer.questionId === question.id && isValidTestAnswer(question, answer),
  )).map(({ id }) => id) ?? [];
}
