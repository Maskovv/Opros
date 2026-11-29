import { expect, it } from "vitest";
import { confirmationPayload, importRows } from "./import-draft";
const question = { type: "open" as const, text: "Как улучшить занятие?" };
it("requires each ambiguous item to be resolved or excluded", () => {
  const rows = importRows({ items: [
    { status: "ready", question },
    { status: "needs_review", source: "Выберите варианты", reason: "UNSUPPORTED_TYPE" },
  ] });
  expect(confirmationPayload(rows)).toBeNull();
  expect(confirmationPayload([rows[0]])).toEqual({ questions: [question] });
  expect(confirmationPayload([rows[0], { ...rows[1], question: { ...question, text: "Новый текст" } }]))
    .toEqual({ questions: [question, { ...question, text: "Новый текст" }] });
  expect(confirmationPayload([])).toBeNull();
});
