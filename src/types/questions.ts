import type { z } from "zod";
import type {
  importQuestionsConfirmationSchema, importQuestionsPreviewSchema, importQuestionsResultSchema,
  questionDraftSchema, questionListQuerySchema, questionListSchema, questionSchema,
} from "../schemas/questions";

export type Question = z.infer<typeof questionSchema>;
export type QuestionDraft = z.infer<typeof questionDraftSchema>;
export type QuestionListQuery = z.infer<typeof questionListQuerySchema>;
export type QuestionList = z.infer<typeof questionListSchema>;
export type ImportQuestionsPreview = z.infer<typeof importQuestionsPreviewSchema>;
export type ImportQuestionsConfirmation = z.infer<typeof importQuestionsConfirmationSchema>;
export type ImportQuestionsResult = z.infer<typeof importQuestionsResultSchema>;
