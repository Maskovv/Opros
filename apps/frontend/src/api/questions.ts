import { z, type ZodType } from "zod";
import { useAuthMocks } from "../config/auth";
import { MAX_QUESTION_IMPORT_FILE_BYTES } from "../config/limits";
import { createMockQuestions } from "../mocks/questions";
import { importQuestionsConfirmationSchema, importQuestionsPreviewSchema, importQuestionsResultSchema, questionDraftSchema, questionListQuerySchema, questionListSchema, questionSchema } from "../schemas/questions";
import type { ImportQuestionsConfirmation, ImportQuestionsPreview, ImportQuestionsResult, Question, QuestionDraft, QuestionList, QuestionListQuery } from "../types/questions";
import { adminQueryString, jsonRequest, parseBody } from "./admin-request";
import { ApiError, readResponse, request } from "./client";

export interface QuestionsApi {
  list(query: QuestionListQuery): Promise<QuestionList>;
  create(input: QuestionDraft): Promise<Question>;
  update(id: string, input: QuestionDraft): Promise<Question>;
  preview(file: File): Promise<ImportQuestionsPreview>;
  confirm(input: ImportQuestionsConfirmation): Promise<ImportQuestionsResult>;
}

const base = "/api/admin/questions";
const questionIdSchema = z.uuid();

export function validateImportFile(file: File) {
  const extension = file.name.toLowerCase().split(".").pop();
  const expectedType = extension === "docx" ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    : extension === "pdf" ? "application/pdf" : null;
  if (!expectedType || (file.type && file.type !== expectedType)) throw new ApiError("UNSUPPORTED_FILE_TYPE", 415);
  if (file.size > MAX_QUESTION_IMPORT_FILE_BYTES) throw new ApiError("FILE_TOO_LARGE", 413);
  if (!file.size) throw new ApiError("DOCUMENT_UNREADABLE", 422);
}

export function createQuestionsApi(fetcher: typeof fetch = (...args) => fetch(...args)): QuestionsApi {
  async function read<T>(path: string, options: RequestInit, status: number, schema: ZodType<T>) {
    return readResponse(await request(fetcher, path, options), status, schema);
  }
  return {
    list: (query) => read(base + adminQueryString(parseBody(questionListQuerySchema, query)), { method: "GET" }, 200, questionListSchema),
    create: (input) => read(base, jsonRequest("POST", parseBody(questionDraftSchema, input)), 201, questionSchema),
    update: (id, input) => read(`${base}/${parseBody(questionIdSchema, id)}`, jsonRequest("PUT", parseBody(questionDraftSchema, input)), 200, questionSchema),
    async preview(file) {
      validateImportFile(file);
      const body = new FormData();
      body.set("file", file);
      return read(`${base}/import/preview`, { method: "POST", body }, 200, importQuestionsPreviewSchema);
    },
    confirm: (input) => read(`${base}/import/confirm`, jsonRequest("POST", parseBody(importQuestionsConfirmationSchema, input)), 201, importQuestionsResultSchema),
  };
}

export const questionsApi = useAuthMocks ? createMockQuestions() : createQuestionsApi();
