import { expect, it, vi } from "vitest";
import type { RegistrationForm } from "../../types/registration";
import { validateRegistration, submitEventRegistration } from "./validate-registration";

const fields: RegistrationForm["fields"] = [
  { key: "name", type: "text", label: "Имя", required: true },
  { key: "email", type: "email", label: "Почта", required: true },
  { key: "phone", type: "tel", label: "Телефон", required: false },
];

it("trims values and omits blank optional fields", () => {
  expect(validateRegistration(fields, { name: " Тест ", email: "demo@webtest.example", phone: " " })).toEqual({
    success: true, values: { name: "Тест", email: "demo@webtest.example" },
  });
});

it("reports required, email and phone errors by key", () => {
  expect(validateRegistration(fields, { name: " ", email: "invalid", phone: "qwerty" })).toEqual({
    success: false, errors: { name: "required", email: "email", phone: "tel" },
  });
});

it("rejects unknown keys, missing consent or an unavailable version before sending", async () => {
  const register = vi.fn();
  const values = { name: "Тест", email: "demo@webtest.example" };
  await expect(submitEventRegistration(fields, { ...values, unrelated: "test" }, true, "v1", register)).resolves.toMatchObject({ success: false });
  await expect(submitEventRegistration(fields, values, false, "v1", register)).resolves.toMatchObject({ success: false });
  await expect(submitEventRegistration(fields, values, true, " ", register)).resolves.toMatchObject({ success: false });
  expect(register).not.toHaveBeenCalled();
  await expect(submitEventRegistration(fields, values, true, "v1", register)).resolves.toEqual({ success: true });
  expect(register).toHaveBeenCalledWith({ values, consent: true, consentVersion: "v1" });
});
