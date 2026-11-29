import { expect, it } from "vitest";
import { moveField, nextField } from "./form-fields";
const fields = [{ key: "field-1", label: "Имя", type: "text", required: true }, { key: "field-3", label: "Почта", type: "email", required: false }] as const;
it("reorders rows without changing stable keys or mutating the original", () => {
  expect(moveField([...fields], 0, 1).map(({ key }) => key)).toEqual(["field-3", "field-1"]);
  expect(moveField([...fields], 0, -1)).toEqual(fields);
});
it("assigns distinct stable keys across editing sessions", () => {
  const first = nextField();
  const second = nextField();
  expect(first.key).toMatch(/^field-[a-f0-9-]+$/);
  expect(second.key).not.toBe(first.key);
});
