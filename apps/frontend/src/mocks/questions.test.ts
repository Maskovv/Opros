import { expect, it } from "vitest";
import { createMockQuestions } from "./questions";
it("leaves the bank unchanged until the corrected set is confirmed", async () => {
  const api = createMockQuestions(0);
  const initial = await api.list({});
  const preview = await api.preview(new File(["fixture"], "survey.docx"));
  expect(preview.items.some(({ status }) => status === "needs_review")).toBe(true);
  expect((await api.list({})).total).toBe(initial.total);
  await expect(api.confirm({ questions: [] })).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
  expect((await api.list({})).total).toBe(initial.total);
  await api.confirm({ questions: [{ type: "open", text: "Новый вопрос" }] });
  expect((await api.list({})).total).toBe(initial.total + 1);
});
