import { z } from "zod";
import { MAX_ADMIN_PAGE_SIZE, MAX_GUEST_OPEN_ANSWER_LENGTH, MAX_QUESTIONS_PER_BLOCK, MAX_TEST_BLOCKS, RATING_SCALE_VALUES } from "../config/limits";
import { isRespondentCode } from "../lib/respondent-code";

const text = z.string().trim().min(1);
const categorySchema = z.strictObject({
  key: text,
  count: z.int().nonnegative(),
  percent: z.int().min(0).max(100),
});
const questionShape = { id: text, text, skipped: z.int().nonnegative(), categories: z.array(categorySchema).min(1) };
const choiceCategories = z.array(categorySchema.extend({ key: z.uuid(), label: text })).min(1);
export const questionResultSchema = z.discriminatedUnion("type", [
  z.strictObject({ ...questionShape, type: z.literal("open") }),
  z.strictObject({ ...questionShape, type: z.literal("yes_no") }),
  z.strictObject({ ...questionShape, type: z.literal("rating"), scale: z.literal(RATING_SCALE_VALUES) }),
  z.strictObject({ ...questionShape, type: z.literal("single_choice"),
    categories: choiceCategories }),
  z.strictObject({ ...questionShape, type: z.literal("multiple_choice"), categories: choiceCategories }),
]);

export const wordFrequencySchema = z.strictObject({ word: text, count: z.int().positive() });
export const guestOpenAnswersSchema = z.strictObject({
  items: z.array(z.strictObject({ text: z.string().min(1).max(MAX_GUEST_OPEN_ANSWER_LENGTH) })).max(MAX_ADMIN_PAGE_SIZE),
  total: z.int().nonnegative(),
  page: z.int().positive(),
  pageSize: z.int().positive().max(MAX_ADMIN_PAGE_SIZE),
});

const header = { id: text, title: text, demo: z.boolean(), participationMode: z.enum(["account", "guest"]).optional() };
export const testResultsSchema = z.discriminatedUnion("status", [
  z.strictObject({ ...header, status: z.literal("not_started") }),
  z.strictObject({ ...header, status: z.literal("running"), deadlineMs: z.int().positive() }),
  z.strictObject({ ...header, status: z.literal("finishing"), deadlineMs: z.int().positive() }),
  z.strictObject({
    ...header,
    status: z.literal("finished"),
    runId: text.optional(),
    submitted: z.int().nonnegative(),
    blocks: z.array(z.strictObject({ id: text, questions: z.array(questionResultSchema).min(1).max(MAX_QUESTIONS_PER_BLOCK) }))
      .min(1).max(MAX_TEST_BLOCKS),
    showWordCloud: z.boolean(),
    words: z.array(wordFrequencySchema),
    codes: z.array(text.refine(isRespondentCode)),
  }),
]);
