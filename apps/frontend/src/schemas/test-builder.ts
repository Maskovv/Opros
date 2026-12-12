import { z } from "zod";
import {
  MAX_QUESTIONS_PER_BLOCK, MAX_TEST_BLOCKS, MAX_TEST_DURATION_MINUTES, MIN_TEST_DURATION_MINUTES,
} from "../config/limits";
import { questionSchema } from "./questions";

export const testTitleSchema = z.string().trim().min(1);
export const testDurationSchema = z.number().int().min(MIN_TEST_DURATION_MINUTES).max(MAX_TEST_DURATION_MINUTES);
export const wordCloudQuestionSchema = z.strictObject({ prompt: z.string().trim().min(1) });

export function supportsGuestQuestions({ showWordCloud, blocks }: {
  showWordCloud: boolean;
  blocks: { questions: z.infer<typeof questionSchema>[] }[];
}) {
  return !showWordCloud && blocks.every(({ questions }) => questions.every((question) =>
    question.type === "rating" || question.type === "single_choice" || question.type === "multiple_choice" || question.type === "open"
    || (question.type === "yes_no" && !question.allowOther && !question.allowExplanation)));
}

const blockSchema = z.strictObject({
  id: z.uuid(),
  questions: z.array(questionSchema).min(1).max(MAX_QUESTIONS_PER_BLOCK)
    .refine((questions) => new Set(questions.map(({ id }) => id)).size === questions.length),
});

export const testDraftSchema = z.strictObject({
  title: testTitleSchema,
  durationMinutes: testDurationSchema,
  showWordCloud: z.boolean(),
  participationMode: z.enum(["account", "guest"]).default("account"),
  wordCloud: wordCloudQuestionSchema.optional(),
  blocks: z.array(blockSchema).min(1).max(MAX_TEST_BLOCKS)
    .refine((blocks) => new Set(blocks.map(({ id }) => id)).size === blocks.length),
}).refine(({ wordCloud, showWordCloud, blocks }) => !wordCloud || (showWordCloud && blocks.length < MAX_TEST_BLOCKS))
  .refine((draft) => draft.participationMode !== "guest" || supportsGuestQuestions(draft));

export const testBuilderEditorDraftSchema = testDraftSchema.refine(({ showWordCloud, wordCloud }) => !showWordCloud || !!wordCloud);
export const savedTestSchema = testDraftSchema.safeExtend({ id: z.uuid() });
