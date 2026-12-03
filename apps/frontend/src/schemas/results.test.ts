import { expect, test } from "vitest";
import { testResultsSchema } from "./results";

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
