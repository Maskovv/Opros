import { expect, test } from "vitest";
import { savedTestSchema, testBuilderEditorDraftSchema, testDraftSchema, testDurationSchema } from "./test-builder";

const block = {
  id: "77c00edb-45d7-420d-a684-dc29de467d90",
  questions: [{ id: "7d6fd0a5-98a8-4152-b14d-e2658feb14d4", type: "open", text: "Что запомнилось?" }],
};
const draft = { title: "Проверка опроса", durationMinutes: 5, showWordCloud: true, blocks: [block] };

test("guest mode accepts open questions without enabling the cloud or binary text fields", () => {
  expect(testDraftSchema.parse(draft).participationMode).toBe("account");
  const guest = { ...draft, showWordCloud: false, participationMode: "guest" };
  expect(testDraftSchema.safeParse(guest).success).toBe(true);
  expect(testDraftSchema.safeParse({ ...guest, showWordCloud: true }).success).toBe(false);
  expect(testDraftSchema.safeParse({
    ...guest, blocks: [{ ...block, questions: [
      { ...block.questions[0], type: "yes_no", allowExplanation: true, allowOther: false },
    ] }],
  }).success).toBe(false);
  expect(testDraftSchema.safeParse({
    ...guest, blocks: [{ ...block, questions: [
      { ...block.questions[0], type: "yes_no", allowExplanation: false, allowOther: false },
    ] }],
  }).success).toBe(true);
});

test("accepts only whole test durations from one to fifteen minutes", () => {
  for (const duration of [1, 5, 10, 15]) expect(testDurationSchema.parse(duration)).toBe(duration);
  for (const duration of [0, 1.5, 16]) expect(testDurationSchema.safeParse(duration).success).toBe(false);
});

test("an enabled cloud requires an explicit prompt when saving in the editor", () => {
  expect(testBuilderEditorDraftSchema.safeParse(draft).success).toBe(false);
  expect(testBuilderEditorDraftSchema.safeParse({ ...draft, wordCloud: { prompt: "  " } }).success).toBe(false);
  expect(testBuilderEditorDraftSchema.parse({ ...draft, wordCloud: { prompt: "  Как прошла встреча? " } }))
    .toMatchObject({ wordCloud: { prompt: "Как прошла встреча?" } });
  expect(testBuilderEditorDraftSchema.safeParse({ ...draft, showWordCloud: false }).success).toBe(true);
});

test("the final cloud question occupies one block and follows the enabled flag", () => {
  const blocks = Array.from({ length: 10 }, (_, index) => ({
    ...block, id: `77c00edb-45d7-420d-a684-dc29de467d9${index}`,
  }));
  const wordCloud = { prompt: "Как прошла встреча?" };
  expect(testDraftSchema.safeParse({ ...draft, blocks, wordCloud }).success).toBe(false);
  expect(testDraftSchema.safeParse({ ...draft, blocks: blocks.slice(1), wordCloud }).success).toBe(true);
  expect(testDraftSchema.safeParse({ ...draft, showWordCloud: false, wordCloud }).success).toBe(false);
});

test("a test saved before the separate cloud question remains readable", () => {
  expect(savedTestSchema.safeParse({ ...draft, id: "ac45bb69-480c-44ab-b2b3-4fdb667cabaa" }).success).toBe(true);
});
