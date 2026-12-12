import { z } from "zod";

export const MAX_IMPORT_BYTES = 10_485_760;
export const MAX_IMPORT_ITEMS = 100;
const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 100;
const positiveInt = z.int().positive();
const paginationParam = z
  .string()
  .regex(/^\d+$/u)
  .transform(Number)
  .pipe(positiveInt);
const type = z.enum([
  "open",
  "rating",
  "yes_no",
  "single_choice",
  "multiple_choice",
]);
const text = z
  .string()
  .regex(/\S/u)
  .refine((value) => !value.includes("\0"));

export const questionId = z.uuid();
export const MAX_CHOICE_OPTIONS = 10;
export const singleChoiceOptionsSchema = z
  .array(
    z.strictObject({
      id: questionId.transform((value) => value.toLowerCase()),
      label: text
        .transform((value) => value.trim().replace(/\s+/gu, " "))
        .pipe(z.string().max(120)),
    }),
  )
  .min(2)
  .max(MAX_CHOICE_OPTIONS)
  .refine(
    (options) => new Set(options.map(({ id }) => id)).size === options.length,
  )
  .refine(
    (options) =>
      new Set(options.map(({ label }) => label.toLowerCase())).size ===
      options.length,
  );

export const questionDraft = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("open"), text }),
  z.strictObject({
    type: z.literal("single_choice"),
    text,
    options: singleChoiceOptionsSchema,
  }),
  z.strictObject({
    type: z.literal("multiple_choice"),
    text,
    options: singleChoiceOptionsSchema,
  }),
  z.strictObject({
    type: z.literal("rating"),
    text,
    scale: z.literal([5, 10]),
  }),
  z.strictObject({
    type: z.literal("yes_no"),
    text,
    allowExplanation: z.boolean(),
    allowOther: z.boolean(),
  }),
]);
export const questionListInput = z.object({
  page: paginationParam.default(1),
  pageSize: paginationParam
    .pipe(positiveInt.max(MAX_PAGE_SIZE))
    .default(DEFAULT_PAGE_SIZE),
  search: z
    .string()
    .trim()
    .refine((value) => !value.includes("\0"))
    .default(""),
  type: type.optional(),
  sort: z.enum(["textAsc", "textDesc"]).default("textAsc"),
});
export const confirmQuestionsInput = z.strictObject({
  questions: z.array(questionDraft).min(1).max(MAX_IMPORT_ITEMS),
});

export type QuestionDraft = z.infer<typeof questionDraft>;
