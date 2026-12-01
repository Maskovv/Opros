import { z } from "zod";
import {
  MAX_QUESTIONS_PER_BLOCK, MAX_TEST_BLOCKS, MAX_TEST_DURATION_MINUTES, MIN_TEST_DURATION_MINUTES,
} from "../config/limits";
import { questionSchema } from "./questions";

export const testTitleSchema = z.string().trim().min(1);
export const testDurationSchema = z.number().int().min(MIN_TEST_DURATION_MINUTES).max(MAX_TEST_DURATION_MINUTES);

const blockSchema = z.strictObject({
  id: z.uuid(),
  questions: z.array(questionSchema).min(1).max(MAX_QUESTIONS_PER_BLOCK)
    .refine((questions) => new Set(questions.map(({ id }) => id)).size === questions.length),
});

export const testDraftSchema = z.strictObject({
  title: testTitleSchema,
  durationMinutes: testDurationSchema,
  showWordCloud: z.boolean(),
  blocks: z.array(blockSchema).min(1).max(MAX_TEST_BLOCKS)
    .refine((blocks) => new Set(blocks.map(({ id }) => id)).size === blocks.length),
});

export const savedTestSchema = testDraftSchema.extend({ id: z.uuid() });
