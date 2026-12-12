import assert from "node:assert/strict";
import { test } from "node:test";
import { parseGuestSubmission } from "./guest-testing-domain";

void test("guest submission rejects contact fields and free text attached to closed answers", () => {
  const answer = {
    blockId: "c2dc89cb-9fef-45ef-b284-f5107c904f8b",
    questionId: "c2dc89cb-9fef-45ef-b284-f5107c904f8c",
    type: "yes_no",
    value: "yes",
  };
  const payload = { reason: "manual", answers: [answer] };
  assert.deepEqual(parseGuestSubmission(payload), payload);
  for (const extra of [
    { email: "fixture@example.test" },
    { nickname: "Маяк" },
    { words: ["Маяк"] },
  ])
    assert.throws(() => parseGuestSubmission({ ...payload, ...extra }));
  for (const extra of [
    { explanation: "Текст" },
    { other: "Текст" },
    { value: "other" },
    { type: "open", value: "Текст", explanation: "Лишнее поле" },
  ])
    assert.throws(() =>
      parseGuestSubmission({ ...payload, answers: [{ ...answer, ...extra }] }),
    );
});

void test("guest submission accepts only well-formed nonblank open answers up to 100 characters", () => {
  const answer = {
    blockId: "c2dc89cb-9fef-45ef-b284-f5107c904f8b",
    questionId: "c2dc89cb-9fef-45ef-b284-f5107c904f8c",
    type: "open",
    value: "  Тема занятия\nи примеры  ",
  };
  const parse = (value: string) =>
    parseGuestSubmission({ reason: "manual", answers: [{ ...answer, value }] });
  assert.deepEqual(parse(answer.value).answers, [
    { ...answer, value: "Тема занятия\nи примеры" },
  ]);
  assert.doesNotThrow(() => parse("я".repeat(100)));
  assert.doesNotThrow(() => parse("Текст 🎉"));
  for (const invalid of ["  ", "я".repeat(101), "строка\0", "строка\ud800"])
    assert.throws(() => parse(invalid));
});
