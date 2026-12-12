import { z } from "zod";
import { MAX_QUESTION_IMPORT_ITEMS, MAX_SINGLE_CHOICE_LABEL_LENGTH, MAX_SINGLE_CHOICE_OPTIONS, MIN_SINGLE_CHOICE_OPTIONS, RATING_SCALE_VALUES } from "../config/limits";
import { adminListQuerySchema, paginatedResponseSchema } from "./api";

const text = z.string().regex(/\S/u);

const openQuestion = z.strictObject({ type: z.literal("open"), text });
const ratingQuestion = z.strictObject({ type: z.literal("rating"), text, scale: z.literal(RATING_SCALE_VALUES) });
const yesNoQuestion = z.strictObject({
  type: z.literal("yes_no"),
  text,
  allowExplanation: z.boolean(),
  allowOther: z.boolean(),
});
const singleChoiceQuestion = z.strictObject({
  type: z.literal("single_choice"), text,
  options: z.array(z.strictObject({
    id: z.uuid().transform((value) => value.toLowerCase()),
    label: text.refine((value) => !value.includes("\0"))
      .transform((value) => value.trim().replace(/\s+/gu, " "))
      .pipe(z.string().max(MAX_SINGLE_CHOICE_LABEL_LENGTH)),
  })).min(MIN_SINGLE_CHOICE_OPTIONS).max(MAX_SINGLE_CHOICE_OPTIONS)
    .refine((options) => new Set(options.map(({ id }) => id)).size === options.length)
    .refine((options) => new Set(options.map(({ label }) => label.toLowerCase())).size === options.length),
});

const multipleChoiceQuestion = singleChoiceQuestion.extend({ type: z.literal("multiple_choice") });
export const questionDraftSchema = z.discriminatedUnion("type", [openQuestion, ratingQuestion, yesNoQuestion, singleChoiceQuestion, multipleChoiceQuestion]);

const id = z.uuid();
export const questionSchema = z.discriminatedUnion("type", [
  openQuestion.extend({ id }), ratingQuestion.extend({ id }), yesNoQuestion.extend({ id }),
  singleChoiceQuestion.extend({ id }), multipleChoiceQuestion.extend({ id }),
]);

export const questionListQuerySchema = adminListQuerySchema.extend({
  type: z.enum(["open", "rating", "yes_no", "single_choice", "multiple_choice"]).optional(),
  sort: z.enum(["textAsc", "textDesc"]).optional(),
});
export const questionListSchema = paginatedResponseSchema(questionSchema);

const importPreviewItemSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("ready"), question: questionDraftSchema }),
  z.object({
    status: z.literal("needs_review"),
    source: text,
    reason: z.enum(["AMBIGUOUS", "UNSUPPORTED_TYPE"]),
  }),
]);

export const importQuestionsPreviewSchema = z.object({
  items: z.array(importPreviewItemSchema).max(MAX_QUESTION_IMPORT_ITEMS),
});

const confirmedQuestions = z.array(questionDraftSchema).min(1).max(MAX_QUESTION_IMPORT_ITEMS);

export const importQuestionsConfirmationSchema = z.strictObject({ questions: confirmedQuestions });
export const importQuestionsResultSchema = z.object({
  items: z.array(questionSchema).min(1).max(MAX_QUESTION_IMPORT_ITEMS),
});
