import { describe, expect, it } from "vitest";
import { loginRequestSchema, registrationStartSchema, registerRequestSchema, registerResponseSchema, sessionResponseSchema } from "./auth";

const email = "participant@example.test";
const registration = { email, consent: true, consentVersion: "v1" };
const confirmation = { code: "004219", password: "a".repeat(8) };
const id = "bde1d162-1b7e-465a-8ff9-a85ef4848796";

describe("вход", () => {
  it("удаляет внешние пробелы email и сохраняет короткий пароль посимвольно", () => {
    expect(loginRequestSchema.parse({ email: ` ${email} `, password: " a " })).toEqual({ email, password: " a " });
  });

  it.each([{ email: "invalid" }, { password: "" }])("отклоняет поля %j", (fields) => {
    expect(loginRequestSchema.safeParse({ email, password: "a", ...fields }).success).toBe(false);
  });
});

describe("регистрация", () => {
  it.each([8, 128])("принимает пароль длиной %i", (length) => {
    const input = { ...confirmation, password: "a".repeat(length) };
    expect(registerRequestSchema.parse(input)).toEqual(input);
  });

  it.each([7, 129])("отклоняет пароль длиной %i", (length) => {
    expect(registerRequestSchema.safeParse({ ...confirmation, password: "a".repeat(length) }).success).toBe(false);
  });

  it.each([
    { consent: undefined }, { consent: false }, { consentVersion: undefined },
    { consentVersion: "" }, { consentVersion: " " }, { role: "admin" },
  ])("отклоняет поля %j", (fields) => {
    expect(registrationStartSchema.safeParse({ ...registration, ...fields }).success).toBe(false);
  });

  it("сохраняет ведущие нули и отклоняет старое тело запроса без кода", () => {
    expect(registerRequestSchema.parse(confirmation).code).toBe("004219");
    expect(registerRequestSchema.safeParse({ ...registration, password: confirmation.password }).success).toBe(false);
    expect(registerRequestSchema.safeParse({ ...confirmation, code: "4219" }).success).toBe(false);
  });
});

describe("ответ авторизации", () => {
  it.each(["admin", "user"])("принимает сессию с ролью %s", (role) => {
    const response = { user: { id, role } };
    expect(sessionResponseSchema.parse(response)).toEqual(response);
  });

  it.each([{ role: "unknown" }, { id: "invalid" }])("отклоняет сессию с полями %j", (fields) => {
    expect(sessionResponseSchema.safeParse({ user: { id, role: "user", ...fields } }).success).toBe(false);
  });

  it("принимает при регистрации только роль user", () => {
    expect(registerResponseSchema.safeParse({ user: { id, role: "user" }, next: null }).success).toBe(true);
    expect(registerResponseSchema.safeParse({ user: { id, role: "admin" }, next: null }).success).toBe(false);
  });
});
