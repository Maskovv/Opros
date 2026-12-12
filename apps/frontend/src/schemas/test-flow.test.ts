import { expect, test } from "vitest";
import { guestSubmissionSchema, testSubmissionSchema, validateBlockAnswers } from "./test-flow";
import type { PublicTest, TestAnswer } from "../types/test-flow";

test("guest open answers keep line breaks and reject blank or oversized text", () => {
  const answer = { blockId: "block", questionId: "question", type: "open", value: "  Живой пример\nи разбор  " };
  const payload = { reason: "manual", answers: [answer] };
  expect(guestSubmissionSchema.parse(payload).answers).toEqual([{ ...answer, value: "Живой пример\nи разбор" }]);
  expect(guestSubmissionSchema.safeParse({ ...payload, answers: [{ ...answer, value: "я".repeat(100) }] }).success).toBe(true);
  for (const value of ["   ", "я".repeat(101), "текст\ud800"]) {
    expect(guestSubmissionSchema.safeParse({ ...payload, answers: [{ ...answer, value }] }).success).toBe(false);
  }
});

const rating = { id: "d833a997-72ef-48da-b912-d8f268a48052", type: "rating", text: "Оценка", scale: 5 } as const;
const testData: PublicTest = {
  slug: "demo", title: "Демо", durationMinutes: 5,
  blocks: [{ id: "first", questions: [rating] }, { id: "second", questions: [rating] }],
};
const ratingAnswer: TestAnswer = { blockId: "first", questionId: rating.id, type: "rating", value: 5 };

test("requires a single-choice value for manual progress", () => {
  const options = [
    { id: "c2dc89cb-9fef-45ef-b284-f5107c904f8d", label: "Очно" },
    { id: "c2dc89cb-9fef-45ef-b284-f5107c904f8e", label: "Онлайн" },
  ];
  const singleChoice = { id: rating.id, text: rating.text, type: "single_choice" as const, options };
  const run = { ...testData, blocks: [{ id: "first", questions: [singleChoice] }] };
  const answer = { blockId: "first", questionId: rating.id, type: "single_choice" as const, value: options[0].id };
  expect(validateBlockAnswers(run, "first", [])).toEqual([rating.id]);
  expect(guestSubmissionSchema.parse({ reason: "manual", answers: [answer] }).answers).toEqual([answer]);
  expect(validateBlockAnswers(run, "first", [answer])).toEqual([]);
  expect(validateBlockAnswers(run, "first", [{ ...answer, value: answer.value.toUpperCase() }])).toEqual([]);
  expect(validateBlockAnswers(run, "first", [{ ...answer, value: rating.id }])).toEqual([rating.id]);
  expect(guestSubmissionSchema.safeParse({ reason: "manual", answers: [{ ...answer, value: [answer.value] }] }).success).toBe(false);
});

test("keepsAnswersSeparateAcrossBlocks", () => {
  expect(validateBlockAnswers(testData, "first", [ratingAnswer])).toEqual([]);
  expect(validateBlockAnswers(testData, "second", [ratingAnswer])).toEqual([rating.id]);
  for (const value of [0, 5.5, 6]) {
    expect(validateBlockAnswers(testData, "first", [{ ...ratingAnswer, value }])).toEqual([rating.id]);
  }
});

test("rejectsInvalidConsentAndAnswers", () => {
  const input = { slug: "demo", runId: "run", attemptId: "attempt", consent: true, consentVersion: "mock-v1", reason: "manual", answers: [] };
  expect(testSubmissionSchema.safeParse(input).success).toBe(true);
  expect(testSubmissionSchema.safeParse({ ...input, consent: false }).success).toBe(false);
  expect(testSubmissionSchema.safeParse({ ...input, consentVersion: " " }).success).toBe(false);
  expect(testSubmissionSchema.safeParse({ ...input, answers: [ratingAnswer, ratingAnswer] }).success).toBe(false);
  const key = { blockId: "first", questionId: rating.id };
  for (const answer of [
    { ...key, type: "open", value: "  " },
    { ...key, type: "yes_no", value: "other", other: " " },
    { ...key, type: "yes_no", value: "yes", other: "лишнее" },
  ]) expect(testSubmissionSchema.safeParse({ ...input, answers: [answer] }).success).toBe(false);
  expect(testSubmissionSchema.safeParse({
    ...input, answers: [{ ...key, type: "yes_no", value: "no" }],
  }).success).toBe(true);
});

test("accepts one to three words and a host-finish submission", () => {
  const input = { slug: "demo", runId: "run", attemptId: "attempt", consent: true,
    consentVersion: "mock-v1", reason: "host_finish", answers: [] };
  expect(testSubmissionSchema.safeParse(input).success).toBe(true);
  expect(testSubmissionSchema.safeParse({ ...input, words: ["Опыт", "по-новому", "Практика"] }).success).toBe(true);
  for (const words of [[], ["два слова"], ["а".repeat(31)], ["а", "б", "в", "г"]]) {
    expect(testSubmissionSchema.safeParse({ ...input, words }).success).toBe(false);
  }
  expect(testSubmissionSchema.safeParse({ ...input, words: ["Огонь", " огонь "] }).success).toBe(false);
  expect(testSubmissionSchema.safeParse({ ...input, words: ["По-новому", "по‑новому"] }).success).toBe(false);
});
test("validates and requires at least one multiple-choice value in both modes", () => {
  const ids = ["c2dc89cb-9fef-45ef-b284-f5107c904f8b", "c2dc89cb-9fef-45ef-b284-f5107c904f8c"];
  const question = { id: "question", type: "multiple_choice" as const, text: "Формат", options: ids.map(id => ({ id, label: id })) };
  const fixture = { ...testData, blocks: [{ id: "block", questions: [question] }] };
  const answer = { blockId: "block", questionId: question.id, type: "multiple_choice" as const, value: ids };
  const guest = { reason: "manual", answers: [answer] };
  const account = { ...guest, slug: "demo", runId: "run", attemptId: "attempt", consent: true, consentVersion: "fixture" };
  expect(guestSubmissionSchema.parse(guest).answers).toEqual([answer]);
  expect(testSubmissionSchema.parse(account).answers).toEqual([answer]);
  for (const value of [[], [ids[0], ids[0].toUpperCase()], Array(11).fill(ids[0])]) {
    expect(guestSubmissionSchema.safeParse({ ...guest, answers: [{ ...answer, value }] }).success).toBe(false);
  }
  expect(validateBlockAnswers(fixture, "block", [answer])).toEqual([]);
  expect(validateBlockAnswers(fixture, "block", [{ ...answer, value: [crypto.randomUUID()] }])).toEqual([question.id]);
  expect(validateBlockAnswers(fixture, "block", [])).toEqual([question.id]);
  expect(guestSubmissionSchema.safeParse({ ...guest, reason: "expired", answers: [] }).success).toBe(true);
});
