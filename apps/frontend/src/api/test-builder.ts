import { z, type ZodType } from "zod";
import { apiPaths } from "../config/api-paths";
import { useAuthMocks } from "../config/auth";
import { createMockTestBuilder } from "../mocks/test-builder";
import { savedTestSchema, testDraftSchema } from "../schemas/test-builder";
import type { TestBuilderApi, TestDraft } from "../types/test-builder";
import { jsonRequest, parseBody } from "./admin-request";
import { readResponse, request } from "./client";

export function createTestBuilderApi(fetcher: typeof fetch = (...args) => fetch(...args)): TestBuilderApi {
  async function read<T>(path: string, options: RequestInit, status: number, schema: ZodType<T>) {
    return readResponse(await request(fetcher, path, options), status, schema);
  }
  function write(method: "POST" | "PUT", input: TestDraft) {
    const { participationMode, ...draft } = parseBody(testDraftSchema, input);
    return jsonRequest(method, participationMode === "guest" ? { ...draft, participationMode } : draft);
  }
  return {
    list: () => read(apiPaths.adminTests, { method: "GET" }, 200, z.array(savedTestSchema)),
    get: (id) => read(apiPaths.adminTest(id), { method: "GET" }, 200, savedTestSchema),
    create: (input) => read(apiPaths.adminTests, write("POST", input), 201, savedTestSchema),
    update: (id, input) => read(apiPaths.adminTest(id), write("PUT", input), 200, savedTestSchema),
  };
}

export const testBuilderApi = useAuthMocks ? createMockTestBuilder() : createTestBuilderApi();
