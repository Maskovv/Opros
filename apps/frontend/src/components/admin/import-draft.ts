import { importQuestionsConfirmationSchema } from "../../schemas/questions";
import type { ImportQuestionsPreview, QuestionDraft } from "../../types/questions";

type Review = Extract<ImportQuestionsPreview["items"][number], { status: "needs_review" }>;
export type ImportRow = { key: number; question: QuestionDraft | null; review?: Review };

export function importRows(preview: ImportQuestionsPreview): ImportRow[] {
  return preview.items.map((item, key) => item.status === "ready"
    ? { key, question: item.question }
    : { key, question: null, review: item });
}

export function confirmationPayload(rows: ImportRow[]) {
  const result = importQuestionsConfirmationSchema.safeParse({ questions: rows.map(({ question }) => question) });
  return result.success ? result.data : null;
}
