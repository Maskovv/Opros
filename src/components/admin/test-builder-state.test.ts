import { expect, it } from "vitest";
import type { TestDraft } from "../../types/test-builder";
import { moveBlock, moveQuestion } from "./test-builder-state";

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
