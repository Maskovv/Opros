import { expect, it } from "vitest";
import {
  importQuestionsConfirmationSchema, importQuestionsPreviewSchema,
  questionDraftSchema, questionListQuerySchema,
} from "./questions";

const open = { type: "open", text: "Что стоит улучшить?" };
const binary = { type: "yes_no", text: "Удобно ли расписание?", allowExplanation: true, allowOther: false };

it("accepts the supported question types and requires explicit binary settings", () => {
  expect(questionDraftSchema.parse(open)).toEqual(open);
  expect(questionDraftSchema.parse(binary)).toEqual(binary);
  expect(questionDraftSchema.safeParse({ ...binary, allowOther: undefined }).success).toBe(false);
  for (const scale of [5, 10]) expect(questionDraftSchema.safeParse({ type: "rating", text: "Оцените занятие", scale }).success).toBe(true);
  expect(questionDraftSchema.safeParse({ type: "rating", text: "Оцените занятие", scale: 7 }).success).toBe(false);
  expect(questionDraftSchema.safeParse({ type: "multiple_choice", text: "Выберите вариант" }).success).toBe(false);
  expect(questionListQuerySchema.parse({ type: "open", page: "1" })).toEqual({ type: "open", page: 1 });
});

it("distinguishes ready items from source fragments and validates confirmation separately", () => {
  const ready = { status: "ready", question: open };
  const review = { status: "needs_review", source: "Выберите несколько вариантов.", reason: "UNSUPPORTED_TYPE" };
  expect(importQuestionsPreviewSchema.parse({ items: [ready, review] })).toEqual({ items: [ready, review] });
  expect(importQuestionsPreviewSchema.safeParse({ items: [{ ...review, source: " " }] }).success).toBe(false);
  expect(importQuestionsPreviewSchema.parse({ items: [] })).toEqual({ items: [] });
  expect(importQuestionsPreviewSchema.safeParse({ items: Array.from({ length: 101 }, () => ready) }).success).toBe(false);
  expect(importQuestionsConfirmationSchema.parse({ questions: [open, binary] })).toEqual({ questions: [open, binary] });
  expect(importQuestionsConfirmationSchema.safeParse({ questions: [review] }).success).toBe(false);
  expect(importQuestionsConfirmationSchema.safeParse({ questions: [] }).success).toBe(false);
  expect(importQuestionsConfirmationSchema.safeParse({ questions: Array.from({ length: 101 }, () => open) }).success).toBe(false);
});
it("validates single-choice labels", () => {
  const options = [
    { id: "c2dc89cb-9fef-45ef-b284-f5107c904f8d", label: "Очно" },
    { id: "c2dc89cb-9fef-45ef-b284-f5107c904f8e", label: "  По   видеосвязи " },
  ];
  const draft = { type: "single_choice", text: "Как удобнее?", options };
  expect(questionDraftSchema.parse(draft)).toMatchObject({ options: [
    options[0], { ...options[1], label: "По видеосвязи" },
  ] });
  expect(questionDraftSchema.safeParse({ ...draft, options: [options[0], { ...options[1], label: "  ОЧНО " }] }).success).toBe(false);
});
it("keeps the same option identities when changing the choice mode", () => {
  const options = [
    { id: "c2dc89cb-9fef-45ef-b284-f5107c904f8b", label: "Очно" },
    { id: "c2dc89cb-9fef-45ef-b284-f5107c904f8c", label: "Онлайн" },
  ];
  for (const type of ["single_choice", "multiple_choice"]) {
    expect(questionDraftSchema.parse({ type, text: "Формат", options })).toEqual({ type, text: "Формат", options });
  }
});
