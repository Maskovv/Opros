import { expect, test } from "vitest";
import { questionResultSchema, testResultsSchema } from "./results";

test("keeps zero-vote categories in snapshot order", () => {
  const categories = [
    { key: "c2dc89cb-9fef-45ef-b284-f5107c904f8d", label: "Очно", count: 0, percent: 0 },
    { key: "c2dc89cb-9fef-45ef-b284-f5107c904f8e", label: "Онлайн", count: 1, percent: 100 },
  ];
  const question = { id: "question", type: "single_choice", text: "Как удобнее?", skipped: 2, categories };
  expect(questionResultSchema.parse(question).categories).toEqual(categories);
});

test("accepts known result states and rejects negative counts, loose data and invalid percentages", () => {
  const test = { id: "test", title: "Тест", demo: false };
  expect(testResultsSchema.safeParse({ ...test, status: "running", deadlineMs: 1000 }).success).toBe(true);
  const finished = {
    ...test, status: "finished", submitted: 1, showWordCloud: false, words: [], codes: [],
    blocks: [{ id: "block", questions: [{ id: "question", type: "open", text: "Что запомнилось?", skipped: 0,
      categories: [{ key: "answered", count: 1, percent: 100 }, { key: "skipped", count: 0, percent: 0 }] }] }],
  };
  expect(testResultsSchema.safeParse(finished).success).toBe(true);
  expect(testResultsSchema.safeParse({ ...finished, submitted: -1 }).success).toBe(false);
  expect(testResultsSchema.safeParse({ ...finished, answers: ["текст"] }).success).toBe(false);
  finished.blocks[0].questions[0].categories[0].percent = 101;
  expect(testResultsSchema.safeParse(finished).success).toBe(false);
});
