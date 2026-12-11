import assert from "node:assert/strict";
import { test } from "node:test";
import { parseGuestSubmission } from "./guest-testing-domain";

void test("guest submission accepts closed answers and rejects any contact or free text", () => {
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
    { type: "open", value: "Текст" },
  ])
    assert.throws(() =>
      parseGuestSubmission({ ...payload, answers: [{ ...answer, ...extra }] }),
    );
});
