import { z, type ZodType } from "zod";
import { apiPaths } from "../config/api-paths";
import { useAuthMocks } from "../config/auth";
import { createMockTestBuilder } from "../mocks/test-builder";
import { savedTestSchema, testDraftSchema } from "../schemas/test-builder";
import type { TestBuilderApi } from "../types/test-builder";
import { jsonRequest, parseBody } from "./admin-request";
import { readResponse, request } from "./client";

export function createTestBuilderApi(fetcher: typeof fetch = (...args) => fetch(...args)): TestBuilderApi {
  async function read<T>(path: string, options: RequestInit, status: number, schema: ZodType<T>) {
    return readResponse(await request(fetcher, path, options), status, schema);
  }
  return {
    list: () => read(apiPaths.adminTests, { method: "GET" }, 200, z.array(savedTestSchema)),
    get: (id) => read(apiPaths.adminTest(id), { method: "GET" }, 200, savedTestSchema),
    create: (input) => read(apiPaths.adminTests, jsonRequest("POST", parseBody(testDraftSchema, input)), 201, savedTestSchema),
    update: (id, input) => read(apiPaths.adminTest(id), jsonRequest("PUT", parseBody(testDraftSchema, input)), 200, savedTestSchema),
  };
}

export const testBuilderApi = useAuthMocks ? createMockTestBuilder() : createTestBuilderApi();
