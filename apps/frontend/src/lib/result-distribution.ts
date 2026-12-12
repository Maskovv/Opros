import { isValidTestAnswer } from "../schemas/test-flow";
import type { Question } from "../types/questions";
import type { QuestionResult } from "../types/results";
import type { TestAnswer } from "../types/test-flow";

export function roundDistribution(counts: readonly number[]): number[] {
  const total = counts.reduce((sum, count) => sum + count, 0);
  if (!total) return counts.map(() => 0);
  const percentages = counts.map((count) => Math.floor(count * 100 / total));
  const order = counts.map((count, index) => ({ index, remainder: count * 100 % total }))
    .sort((a, b) => b.remainder - a.remainder || a.index - b.index);
  const remaining = 100 - percentages.reduce((sum, percent) => sum + percent, 0);
  for (const { index } of order.slice(0, remaining)) percentages[index]++;
  return percentages;
}

export function categoryKeys(question: Question): readonly string[] {
  if (question.type === "open") return ["answered", "skipped"];
  if (question.type === "rating") return Array.from({ length: question.scale }, (_, index) => String(index + 1));
  if (question.type === "single_choice" || question.type === "multiple_choice") return question.options.map(({ id }) => id);
  return question.allowOther ? ["yes", "no", "other"] : ["yes", "no"];
}

export function summarizeQuestion(question: Question, counts: readonly number[], skipped: number, answered: number): QuestionResult {
  const percentages = question.type === "multiple_choice"
    ? counts.map((count) => answered ? Math.round(count * 100 / answered) : 0)
    : roundDistribution(counts);
  if (question.type === "single_choice" || question.type === "multiple_choice") return {
    id: question.id, text: question.text, skipped, type: question.type,
    categories: question.options.map(({ id: key, label }, index) => ({
      key, label, count: counts[index], percent: percentages[index],
    })),
  };
  const categories = categoryKeys(question).map((key, index) => ({
    key, count: counts[index], percent: percentages[index],
  }));
  const result = { id: question.id, text: question.text, skipped, categories };
  if (question.type === "rating") return { ...result, type: "rating", scale: question.scale };
  return { ...result, type: question.type };
}

export function answerCategoryKeys(answer: TestAnswer): string[] {
  if (answer.type === "multiple_choice") return answer.value.map((value) => value.toLowerCase());
  if (answer.type === "single_choice") return [answer.value.toLowerCase()];
  return [answer.type === "open" ? "answered" : String(answer.value)];
}

export function aggregateQuestion(
  blockId: string,
  question: Question,
  submissions: readonly (readonly TestAnswer[])[],
): QuestionResult {
  const counts = new Map(categoryKeys(question).map((key) => [key, 0]));
  let skipped = 0;
  for (const answers of submissions) {
    const answer = answers.find((item) => item.blockId === blockId && item.questionId === question.id);
    if (!answer || !isValidTestAnswer(question, answer)) {
      skipped++;
      continue;
    }
    for (const key of answerCategoryKeys(answer)) counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  if (question.type === "open") counts.set("skipped", skipped);
  return summarizeQuestion(question, [...counts.values()], skipped, submissions.length - skipped);
}
