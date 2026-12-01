import { expect, it, vi } from "vitest";
import type { QuestionDraft } from "../../types/questions";
import type { TestDraft } from "../../types/test-builder";
import { createQuestionForBlock, moveBlock, moveQuestion } from "./test-builder-state";

function example(): TestDraft {
  const questions = ["Первый вопрос", "Второй вопрос", "Третий вопрос"].map((text) => ({
    id: crypto.randomUUID(), type: "open" as const, text,
  }));
  return { title: "Сценарий занятия", durationMinutes: 5, showWordCloud: false, blocks: [
    { id: crypto.randomUUID(), questions },
    { id: crypto.randomUUID(), questions: [...questions] },
    { id: crypto.randomUUID(), questions: [] },
  ] };
}

it("moves blocks both ways, preserves identities and does not mutate the draft", () => {
  const input = example();
  const [first, second, third] = input.blocks;
  const moved = moveBlock(input, 0, 2);
  expect(moved.blocks).toEqual([second, third, first]);
  expect(moved.blocks[2]).toBe(first);
  expect(moveBlock(moved, 2, 0).blocks).toEqual(input.blocks);
  expect(input.blocks).toEqual([first, second, third]);
  expect(moveBlock(input, 0, -1)).toBe(input);
  expect(moveBlock(input, 2, 3)).toBe(input);
  expect(moveBlock(input, 0, 0)).toBe(input);
});

it("moves only the selected block's questions and keeps the input order", () => {
  const input = example();
  const [first, second] = input.blocks;
  const [a, b, c] = first.questions;
  const moved = moveQuestion(input, first.id, 2, 0);
  expect(moved.blocks[0].id).toBe(first.id);
  expect(moved.blocks[0].questions).toEqual([c, a, b]);
  expect(moved.blocks[1]).toBe(second);
  expect(first.questions).toEqual([a, b, c]);
  expect(moveQuestion(moved, first.id, 0, 2).blocks[0].questions).toEqual(first.questions);
  expect(moveQuestion(input, second.id, 0, 4)).toBe(input);
  expect(moveQuestion(input, "missing", 0, 1)).toBe(input);
});

it.each<QuestionDraft>([
  { type: "open", text: "  Что запомнилось?  " },
  { type: "rating", text: "  Как прошло занятие?  ", scale: 10 },
  { type: "yes_no", text: "  Удобно ли расписание?  ", allowOther: true, allowExplanation: true },
])("creates a $type question through the bank with its settings", async (input) => {
  const draft = example();
  const normalized = { ...input, text: input.text.trim() };
  const saved = { ...normalized, id: crypto.randomUUID() };
  const create = vi.fn().mockResolvedValue(saved);

  await expect(createQuestionForBlock(draft, draft.blocks[0].id, input, create))
    .resolves.toEqual({ status: "created", question: saved });
  expect(create).toHaveBeenCalledExactlyOnceWith(normalized);
  expect(draft.blocks[0].questions).toHaveLength(3);
});

it("does not call the bank for invalid text or for a full or missing block", async () => {
  const draft = example();
  const full = draft.blocks[0];
  full.questions.push(...Array.from({ length: 2 }, () => ({
    id: crypto.randomUUID(), type: "open" as const, text: "Дополнительный вопрос",
  })));
  const question = { type: "open", text: "Что улучшить?" } as const;
  const create = vi.fn();

  await expect(createQuestionForBlock(draft, full.id, question, create)).resolves.toEqual({ status: "unavailable" });
  await expect(createQuestionForBlock(draft, "missing", question, create)).resolves.toEqual({ status: "unavailable" });
  await expect(createQuestionForBlock(draft, draft.blocks[1].id, { ...question, text: "  " }, create))
    .resolves.toEqual({ status: "invalid" });
  expect(create).not.toHaveBeenCalled();
});

it("leaves the test draft intact on bank failure and allows retry", async () => {
  const draft = example();
  const before = structuredClone(draft);
  const question = { type: "rating", text: "Как прошла встреча?", scale: 5 } as const;
  const saved = { ...question, id: crypto.randomUUID() };
  const failure = new Error("mock failure");
  const create = vi.fn().mockRejectedValueOnce(failure).mockResolvedValueOnce(saved);

  await expect(createQuestionForBlock(draft, draft.blocks[0].id, question, create)).rejects.toBe(failure);
  await expect(createQuestionForBlock(draft, draft.blocks[0].id, question, create))
    .resolves.toEqual({ status: "created", question: saved });
  expect(draft).toEqual(before);
});
