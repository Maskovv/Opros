import { describe, expect, it } from "vitest";
import {
  eventRegistrationRequestSchema,
  eventRegistrationResponseSchema,
  registrationFormSchema,
} from "./registration";

const fields = [
  { key: "phone", label: "Телефон", type: "tel", required: false },
  { key: "name", label: "Имя", type: "text", required: true },
  { key: "email", label: "Электронная почта", type: "email", required: true },
];
const form = { title: "Лекция", fields };
const request = { values: { name: "Участник" }, consent: true, consentVersion: "v1" };

describe("формат публичной регистрации", () => {
  it("сохраняет порядок и обязательность полей из API", () => {
    expect(registrationFormSchema.parse(form)).toEqual(form);
  });

  it("отклоняет дубликаты ключей и неподдерживаемые типы полей", () => {
    expect(registrationFormSchema.safeParse({ ...form, fields: [...fields, fields[0]] }).success).toBe(false);
    expect(registrationFormSchema.safeParse({ ...form, fields: [{ ...fields[0], type: "unknown" }] }).success).toBe(false);
  });

  it("принимает строковые значения с явным согласием и версией", () => {
    expect(eventRegistrationRequestSchema.parse(request)).toEqual(request);
  });

  it.each([
    { consent: false },
    { consent: undefined },
    { consentVersion: undefined },
    { consentVersion: " " },
    { values: { name: 123 } },
  ])("отклоняет неверный запрос %j", (invalid) => {
    expect(eventRegistrationRequestSchema.safeParse({ ...request, ...invalid }).success).toBe(false);
  });

  it("проверяет форму минимального подтверждения", () => {
    expect(eventRegistrationResponseSchema.parse({ registered: true })).toEqual({ registered: true });
    expect(eventRegistrationResponseSchema.safeParse({ registered: false }).success).toBe(false);
    expect(eventRegistrationResponseSchema.safeParse({ registered: true, values: request.values }).success).toBe(false);
  });
});
