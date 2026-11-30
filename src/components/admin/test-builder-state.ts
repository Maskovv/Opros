import type { TestDraft } from "../../types/test-builder";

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
