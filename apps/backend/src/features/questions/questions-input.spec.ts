import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { questionDraft, questionListInput } from "./questions-input";

void test("accepts two to ten bounded options for multiple choice and filters the type", () => {
  const draft = (count: number) => ({
    type: "multiple_choice",
    text: "Какие форматы подходят?",
    options: Array.from({ length: count }, (_, index) => ({
      id: randomUUID(),
      label: `Формат ${index}`,
    })),
  });
  for (const count of [2, 10])
    assert.equal(questionDraft.safeParse(draft(count)).success, true);
  for (const count of [1, 11])
    assert.equal(questionDraft.safeParse(draft(count)).success, false);
  const tooLong = draft(2);
  tooLong.options[0].label = "я".repeat(121);
  assert.equal(questionDraft.safeParse(tooLong).success, false);
  assert.equal(
    questionListInput.parse({ type: "multiple_choice" }).type,
    "multiple_choice",
  );
});

void test("accepts bounded single-choice lists and rejects invalid options", () => {
  const options = Array.from({ length: 11 }, (_, i) => ({
    id: randomUUID(),
    label: `Пункт ${i + 1}`,
  }));
  const parse = (input: unknown) =>
    questionDraft.safeParse({
      type: "single_choice",
      text: "Какой формат?",
      options: input,
    });
  assert.equal(parse(options.slice(0, 2)).success, true);
  assert.equal(parse(options.slice(0, 10)).success, true);
  for (const invalid of [
    options.slice(0, 1),
    options,
    [options[0], { ...options[1], label: "  " }],
    [options[0], { ...options[1], label: "я".repeat(121) }],
    [options[0], { ...options[1], id: options[0].id.toUpperCase() }],
    [
      { ...options[0], label: "Очно утром" },
      { ...options[1], label: " очно  УТРОМ " },
    ],
  ])
    assert.equal(parse(invalid).success, false);
});
