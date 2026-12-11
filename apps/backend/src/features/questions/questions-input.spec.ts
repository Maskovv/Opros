import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { questionDraft } from "./questions-input";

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
