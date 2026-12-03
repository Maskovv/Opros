import { expect, test, vi } from "vitest";

test("opens administration and creates records without crypto.randomUUID", async () => {
  vi.stubGlobal("crypto", { getRandomValues: crypto.getRandomValues.bind(crypto) });
  try {
    const { createEventStore } = await import("./event-store");
    const { createMockAdminEvents } = await import("./admin-events");
    const { createMockQuestions } = await import("./questions");
    const { createMockTestBuilder } = await import("./test-builder");
    const { nextField } = await import("../components/admin/form-fields");
    const events = createMockAdminEvents(0, createEventStore());
    const event = await events.create({ title: "Проверка локальной сети", slug: "local-http" });
    const form = await events.getForm(event.id);
    const saved = await events.saveForm(event.id, {
      version: form.version,
      fields: [{ ...nextField(), label: "Группа" }],
    });
    expect(saved.version).not.toBe(form.version);
    expect((await events.deleteForm(event.id, saved.version)).fields).toEqual([]);

    const question = await createMockQuestions(0).create({ type: "open", text: "Что запомнилось?" });
    const testDraft = await createMockTestBuilder().create({
      title: "Проверка опроса",
      durationMinutes: 5,
      showWordCloud: false,
      blocks: [{ id: "77c00edb-45d7-420d-a684-dc29de467d90", questions: [question] }],
    });
    expect(testDraft.id).toMatch(/^[a-f0-9-]{36}$/u);
  } finally {
    vi.unstubAllGlobals();
  }
});
