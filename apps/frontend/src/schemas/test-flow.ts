import { z } from "zod";
import { MAX_GUEST_OPEN_ANSWER_LENGTH, MAX_QUESTIONS_PER_BLOCK, MAX_SINGLE_CHOICE_OPTIONS, MAX_TEST_BLOCKS, MAX_WORD_CLOUD_WORD_LENGTH, MAX_WORD_CLOUD_WORDS, RATING_SCALE_VALUES } from "../config/limits";
import { isRespondentCode } from "../lib/respondent-code";
import type { Question } from "../types/questions";
import type { PublicTest, TestAnswer } from "../types/test-flow";
import { questionSchema } from "./questions";
import { testDurationSchema } from "./test-builder";

const text = z.string().trim().min(1);
const key = { blockId: text, questionId: text };
const singleChoiceAnswer = z.strictObject({
  ...key, type: z.literal("single_choice"), value: z.uuid().transform((value) => value.toLowerCase()),
});
const multipleChoiceAnswer = singleChoiceAnswer.extend({
  type: z.literal("multiple_choice"),
  value: z.array(singleChoiceAnswer.shape.value).min(1).max(MAX_SINGLE_CHOICE_OPTIONS)
    .refine((values) => new Set(values).size === values.length),
});
export const testAnswerSchema = z.discriminatedUnion("type", [
  singleChoiceAnswer,
  multipleChoiceAnswer,
  z.strictObject({ ...key, type: z.literal("open"), value: text }),
  z.strictObject({ ...key, type: z.literal("rating"), value: z.int().min(1).max(Math.max(...RATING_SCALE_VALUES)) }),
  z.strictObject({
    ...key, type: z.literal("yes_no"), value: z.enum(["yes", "no", "other"]),
    explanation: text.optional(), other: text.optional(),
  }),
]).refine((answer) => answer.type !== "yes_no" || (answer.value === "other") === Boolean(answer.other));

export const wordCloudWordSchema = z.string().trim().max(MAX_WORD_CLOUD_WORD_LENGTH).regex(/^\p{L}+(?:[-‑]\p{L}+)*$/u);
const storedWordCloudWordsSchema = z.array(wordCloudWordSchema).min(1).max(MAX_WORD_CLOUD_WORDS);

export function normalizeCloudWord(word: string) {
  return word.trim().normalize("NFC").toLowerCase().replaceAll("‑", "-");
}

export function hasRepeatedCloudWords(words: string[]) {
  return new Set(words.map(normalizeCloudWord)).size !== words.length;
}

export const wordCloudWordsSchema = storedWordCloudWordsSchema.refine((words) => !hasRepeatedCloudWords(words));

export const testSubmissionSchema = z.strictObject({
  slug: text, runId: text, attemptId: text, consent: z.literal(true), consentVersion: text,
  reason: z.enum(["manual", "expired", "host_finish"]),
  answers: z.array(testAnswerSchema).max(MAX_QUESTIONS_PER_BLOCK * MAX_TEST_BLOCKS),
  words: wordCloudWordsSchema.optional(),
}).refine(({ answers }) => new Set(answers.map(({ blockId, questionId }) => JSON.stringify([blockId, questionId]))).size === answers.length);

const publicBlock = z.strictObject({ id: text, questions: z.array(questionSchema).min(1).max(MAX_QUESTIONS_PER_BLOCK) });
const blocks = z.array(publicBlock).max(MAX_TEST_BLOCKS);
export const publicTestSchema = z.strictObject({
  title: text, slug: text, durationMinutes: testDurationSchema, blocks,
  participationMode: z.enum(["account", "guest"]).optional(),
  wordCloud: z.strictObject({ prompt: text }).optional(),
});
const snapshotSchema = publicTestSchema.extend({ blocks: blocks.min(1) });
export const testRunSchema = z.strictObject({
  id: text, slug: text, startedAtMs: z.int().nonnegative(), deadlineMs: z.int().positive(),
  showWordCloud: z.boolean(), test: publicTestSchema,
  finishRequestedAtMs: z.int().positive().optional(),
  submissionClosesAtMs: z.int().positive().optional(),
});
export const consentRequestSchema = z.strictObject({ consent: z.literal(true), consentVersion: text });
export const testAttemptSchema = z.strictObject({ id: text, run: testRunSchema.extend({ test: snapshotSchema }) });
export const guestRunSchema = z.union([
  z.strictObject({ status: z.enum(["waiting", "closed"]) }),
  z.strictObject({ status: z.enum(["active", "finishing"]), runId: text, deadlineMs: z.int().positive() }),
]);
export const guestAttemptSchema = z.discriminatedUnion("status", [
  z.strictObject({ status: z.literal("ready"), run: testRunSchema.extend({ test: snapshotSchema }) }),
  z.strictObject({ status: z.literal("submitted") }),
]);
export const guestSubmissionSchema = z.strictObject({
  reason: z.enum(["manual", "expired", "host_finish"]),
  answers: z.array(z.discriminatedUnion("type", [
    z.strictObject({ ...key, type: z.literal("open"),
      value: text.max(MAX_GUEST_OPEN_ANSWER_LENGTH).refine((value) => !value.includes("\0") && !/[\uD800-\uDFFF]/u.test(value)) }),
    singleChoiceAnswer,
    multipleChoiceAnswer,
    z.strictObject({ ...key, type: z.literal("yes_no"), value: z.enum(["yes", "no"]) }),
    z.strictObject({ ...key, type: z.literal("rating"), value: z.int().min(1).max(Math.max(...RATING_SCALE_VALUES)) }),
  ])).max(MAX_QUESTIONS_PER_BLOCK * MAX_TEST_BLOCKS),
}).refine(({ answers }) => new Set(answers.map(({ blockId, questionId }) => JSON.stringify([blockId, questionId]))).size === answers.length);
export const respondentCodeSchema = text.refine(isRespondentCode);
export const respondentResultSchema = z.strictObject({
  code: respondentCodeSchema,
  registrations: z.array(z.strictObject({
    eventTitle: text,
    fields: z.array(z.strictObject({
      label: text, value: z.string(), visibility: z.enum(["email", "phone"]).optional(),
    })),
  })),
  tests: z.array(z.strictObject({ test: snapshotSchema, answers: z.array(testAnswerSchema), words: storedWordCloudWordsSchema.optional() })),
});
export const recentRespondentsSchema = z.array(z.strictObject({
  code: respondentCodeSchema, runId: text.nullable(), testTitle: text,
}));

export function isValidTestAnswer(question: Question, answer: TestAnswer) {
  if (question.type !== answer.type || !testAnswerSchema.safeParse(answer).success) return false;
  if (question.type === "rating" && answer.type === "rating") return answer.value <= question.scale;
  if (question.type === "single_choice" && answer.type === "single_choice") {
    const optionId = answer.value.toLowerCase();
    return question.options.some(({ id }) => id === optionId);
  }
  if (question.type === "multiple_choice" && answer.type === "multiple_choice") {
    return answer.value.every((value) => question.options.some(({ id }) => id === value.toLowerCase()));
  }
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
