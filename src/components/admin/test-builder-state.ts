import type { QuestionsApi } from "../../api/questions";
import { MAX_QUESTIONS_PER_BLOCK } from "../../config/limits";
import { questionDraftSchema } from "../../schemas/questions";
import type { Question, QuestionDraft } from "../../types/questions";
import type { TestDraft } from "../../types/test-builder";

export async function createQuestionForBlock(
  draft: TestDraft, blockId: string, question: QuestionDraft, create: QuestionsApi["create"],
): Promise<{ status: "created"; question: Question } | { status: "invalid" } | { status: "unavailable" }> {
  const block = draft.blocks.find(({ id }) => id === blockId);
  if (!block || block.questions.length >= MAX_QUESTIONS_PER_BLOCK) return { status: "unavailable" };

  const parsed = questionDraftSchema.safeParse({ ...question, text: question.text.trim() });
  if (!parsed.success) return { status: "invalid" };

  return { status: "created", question: await create(parsed.data) };
}

function move<T>(items: T[], from: number, to: number): T[] {
  if (!Number.isInteger(from) || !Number.isInteger(to) ||
      from < 0 || to < 0 || from >= items.length || to >= items.length || from === to) return items;

  const next = [...items];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

export function moveBlock(draft: TestDraft, from: number, to: number): TestDraft {
  const blocks = move(draft.blocks, from, to);
  return blocks === draft.blocks ? draft : { ...draft, blocks };
}

export function moveQuestion(draft: TestDraft, blockId: string, from: number, to: number): TestDraft {
  const block = draft.blocks.find(({ id }) => id === blockId);
  if (!block) return draft;
  const questions = move(block.questions, from, to);
  if (questions === block.questions) return draft;

  return { ...draft, blocks: draft.blocks.map((item) => item === block ? { ...item, questions } : item) };
}
