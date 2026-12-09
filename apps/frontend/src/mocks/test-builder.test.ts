import { describe, expect, it } from "vitest";
import { createMockTestBuilder } from "./test-builder";
import type { TestBlock, TestDraft } from "../types/test-builder";

function block(length = 1): TestBlock {
  return {
    id: crypto.randomUUID(),
    questions: Array.from({ length }, (_, index) => ({
      id: crypto.randomUUID(), type: "open", text: `Что запомнилось на занятии ${index + 1}?`,
    })),
  };
}

function draft(overrides: Partial<TestDraft> = {}): TestDraft {
  return { title: "Обратная связь о занятии", durationMinutes: 5, showWordCloud: true, blocks: [block()], ...overrides };
}

describe("mock test builder", () => {
  it.each([5, 10])("accepts %i minutes and a test at both size limits", async (durationMinutes) => {
    const api = createMockTestBuilder();
    const input = draft({ durationMinutes, blocks: Array.from({ length: 10 }, () => block(5)) });
    await expect(api.create(input)).resolves.toMatchObject(input);
  });

  it.each([0, 16, 5.5])("rejects duration %i", async (durationMinutes) => {
    const api = createMockTestBuilder();
    await expect(api.create(draft({ durationMinutes }))).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
  });

  it("rejects excessive size, empty content and duplicates in a block", async () => {
    const api = createMockTestBuilder();
    const repeated = block();
    repeated.questions.push(repeated.questions[0]);
    const unique = block();
    const duplicateBlock = { ...block(), id: unique.id };
    for (const input of [
      draft({ title: "  " }), draft({ blocks: [] }), draft({ blocks: [block(), block(0), block()] }),
      draft({ blocks: [block(6)] }), draft({ blocks: [repeated] }), draft({ blocks: [unique, duplicateBlock] }),
      draft({ blocks: Array.from({ length: 11 }, () => block()) }),
    ]) {
      await expect(api.create(input)).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    }
    await expect(api.list()).resolves.toEqual([]);
  });

  it("retains order and snapshots, supports repeated questions across blocks and updates atomically", async () => {
    const api = createMockTestBuilder();
    const first = block(2);
    const second = block();
    second.questions[0] = first.questions[0];
    const input = draft({ blocks: [first, second] });
    const saved = await api.create(input);
    const expected = structuredClone(saved);
    first.questions[0].text = "Изменённый текст в банке";
    const returned = await api.get(saved.id);
    returned.blocks.reverse();
    saved.blocks[0].questions.reverse();
    await expect(api.update(saved.id, draft({ blocks: [block(0)] }))).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    await expect(api.get(saved.id)).resolves.toEqual(expected);
    await expect(api.list()).resolves.toEqual([expected]);
    const blocks = [{ ...expected.blocks[1] }, { ...expected.blocks[0], questions: [...expected.blocks[0].questions].reverse() }];
    const updated = await api.update(saved.id, { ...input, blocks, showWordCloud: false });
    expect(updated).toMatchObject({ id: saved.id, blocks, showWordCloud: false });
    await expect(api.get(updated.id)).resolves.toEqual(updated);
  });

  it("does not include a missing resource identifier in its error", async () => {
    const api = createMockTestBuilder();
    const missing = crypto.randomUUID();
    await expect(api.get(missing)).rejects.toMatchObject({ status: 404, message: expect.not.stringContaining(missing) });
  });
});
