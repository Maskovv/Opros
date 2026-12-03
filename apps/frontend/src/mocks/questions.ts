import { parseBody } from "../api/admin-request";
import { ApiError } from "../api/client";
import { validateImportFile, type QuestionsApi } from "../api/questions";
import { createBrowserUuid } from "../lib/browser-uuid";
import { importQuestionsConfirmationSchema, importQuestionsPreviewSchema, importQuestionsResultSchema, questionDraftSchema, questionListQuerySchema, questionListSchema, questionSchema } from "../schemas/questions";
import type { QuestionDraft } from "../types/questions";
import { compareListEntries, mockDelay, paginate } from "./admin-list";

const initialQuestions: QuestionDraft[] = [
  { type: "rating", text: "Оцените удобство расписания занятий", scale: 5 },
  { type: "open", text: "Какие темы вы хотели бы разобрать на следующей встрече?" },
  { type: "yes_no", text: "Удобно ли вам работать в группе?", allowExplanation: true, allowOther: false },
];

export function createMockQuestions(delay = 250): QuestionsApi {
  function newQuestion(question: QuestionDraft) {
    return questionSchema.parse({ ...question, id: createBrowserUuid() });
  }
  const questions = initialQuestions.map(newQuestion);
  return {
    async list(input) {
      await mockDelay(delay);
      const query = parseBody(questionListQuerySchema, input);
      const term = query.search?.toLowerCase() ?? "";
      const items = questions.filter(({ text, type }) => (!query.type || type === query.type) && text.toLowerCase().includes(term))
        .sort((a, b) => compareListEntries(a.text, b.text, a.id, b.id, query.sort === "textDesc"));
      return questionListSchema.parse(paginate(items, query));
    },
    async create(input) {
      await mockDelay(delay);
      const question = newQuestion(parseBody(questionDraftSchema, input));
      questions.push(question);
      return question;
    },
    async update(id, input) {
      await mockDelay(delay);
      const index = questions.findIndex((item) => item.id === id);
      if (index === -1) throw new ApiError("QUESTION_NOT_FOUND", 404);
      const question = questionSchema.parse({ ...parseBody(questionDraftSchema, input), id });
      questions[index] = question;
      return question;
    },
    async preview(file) {
      validateImportFile(file);
      await mockDelay(delay);
      return importQuestionsPreviewSchema.parse({ items: [
        { status: "ready", question: { type: "open", text: "Что вам запомнилось на встрече?" } },
        { status: "ready", question: { type: "rating", text: "Оцените понятность объяснений", scale: 5 } },
        { status: "needs_review", source: "Какие занятия вам хотелось бы посетить? Отметьте все подходящие варианты.", reason: "UNSUPPORTED_TYPE" },
      ] });
    },
    async confirm(input) {
      await mockDelay(delay);
      const body = parseBody(importQuestionsConfirmationSchema, input);
      const items = body.questions.map(newQuestion);
      const result = importQuestionsResultSchema.parse({ items });
      questions.push(...items);
      return result;
    },
  };
}
