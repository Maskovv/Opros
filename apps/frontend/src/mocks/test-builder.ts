import { parseBody } from "../api/admin-request";
import { ApiError } from "../api/client";
import { createBrowserUuid } from "../lib/browser-uuid";
import { savedTestSchema } from "../schemas/test-builder";
import type { SavedTest, TestBuilderApi, TestDraft } from "../types/test-builder";

export function createMockTestBuilder(): TestBuilderApi {
  const tests = new Map<string, SavedTest>();

  function read(id: string) {
    const test = tests.get(id);
    if (!test) throw new ApiError("TEST_NOT_FOUND", 404);
    return test;
  }

  function save(id: string, input: TestDraft) {
    const test = parseBody(savedTestSchema, { ...input, id });
    const copy = structuredClone(test);
    tests.set(id, test);
    return copy;
  }

  return {
    async list() { return Array.from(tests.values(), (test) => structuredClone(test)); },
    async get(id) { return structuredClone(read(id)); },
    async create(input) { return save(createBrowserUuid(), input); },
    async update(id, input) {
      read(id);
      return save(id, input);
    },
  };
}
