import { expect, test } from "vitest";
import { aggregateQuestion, roundDistribution } from "./result-distribution";
import type { Question } from "../types/questions";
import type { TestAnswer } from "../types/test-flow";

test("rounds to 100 and keeps original order for equal remainders", () => {
  expect(roundDistribution([1, 1, 1])).toEqual([34, 33, 33]);
  expect(roundDistribution([0, 0])).toEqual([0, 0]);
  expect(roundDistribution([0, 8, 0])).toEqual([0, 100, 0]);
});

test("counts only answers to the question in this block and keeps empty choices", () => {
  const question: Question = { id: "q", type: "yes_no", text: "Продолжим?", allowOther: true, allowExplanation: true };
  const submissions: TestAnswer[][] = [
    [{ blockId: "a", questionId: "q", type: "yes_no", value: "yes", explanation: "Частный текст" }],
    [{ blockId: "a", questionId: "q", type: "yes_no", value: "other", other: "Свой текст" }],
    [{ blockId: "b", questionId: "q", type: "yes_no", value: "no" }],
  ];
  const chart = aggregateQuestion("a", question, submissions);
  expect(chart.skipped).toBe(1);
  expect(chart.categories).toEqual([
    { key: "yes", count: 1, percent: 50 }, { key: "no", count: 0, percent: 0 }, { key: "other", count: 1, percent: 50 },
  ]);
  expect(JSON.stringify(chart)).not.toMatch(/Частный|Свой/);
});

test("counts presence only for open answers, including empty auto-submissions", () => {
  const question: Question = { id: "q", type: "open", text: "Что запомнилось?" };
  const submissions: TestAnswer[][] = [
    [{ blockId: "a", questionId: "q", type: "open", value: "Вопросы" }],
    [{ blockId: "a", questionId: "q", type: "open", value: "  " }],
    [],
  ];
  expect(aggregateQuestion("a", question, submissions)).toMatchObject({
    skipped: 2, categories: [{ key: "answered", count: 1, percent: 33 }, { key: "skipped", count: 2, percent: 67 }],
  });
});
