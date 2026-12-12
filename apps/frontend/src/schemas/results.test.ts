import { expect, test } from "vitest";
import { aggregateQuestion } from "../lib/result-distribution";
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
test("counts multiple-choice percentages independently and keeps unchosen options", () => {
  const ids = [
    "c2dc89cb-9fef-45ef-b284-f5107c904f8b", "c2dc89cb-9fef-45ef-b284-f5107c904f8c",
    "c2dc89cb-9fef-45ef-b284-f5107c904f8d",
  ];
  const question = { id: "question", type: "multiple_choice" as const, text: "Формат", options: ids.map((id, i) => ({ id, label: String(i) })) };
  const answer = { blockId: "block", questionId: question.id, type: "multiple_choice" as const, value: ids.slice(0, 2) };
  const result = aggregateQuestion("block", question, [[answer], [{ ...answer, value: ids.slice(0, 1) }], []]);
  expect(questionResultSchema.parse(result).skipped).toBe(1);
  expect(result.categories.map(({ key, count, percent }) => [key, count, percent])).toEqual([
    [ids[0], 2, 100], [ids[1], 1, 50], [ids[2], 0, 0],
  ]);
  expect(aggregateQuestion("block", question, [[]]).categories.every(({ percent }) => percent === 0)).toBe(true);
});
