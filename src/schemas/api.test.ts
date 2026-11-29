import { describe, expect, it } from "vitest";
import { z } from "zod";
import { apiErrorSchema, paginatedResponseSchema, paginationQuerySchema } from "./api";

describe("формат ошибки API", () => {
  const error = { code: "VALIDATION_ERROR", message: "Проверьте поля" };

  it("принимает ошибку с полями и без них", () => {
    expect(apiErrorSchema.parse({ error })).toEqual({ error });
    const withFields = { error: { ...error, fields: { email: "Проверьте адрес" } } };
    expect(apiErrorSchema.parse(withFields)).toEqual(withFields);
  });

  it("отклоняет нестроковое сообщение поля", () => {
    expect(apiErrorSchema.safeParse({ error: { ...error, fields: { email: 1 } } }).success).toBe(false);
  });
});

describe("запрос списка", () => {
  it("преобразует параметры URL в числа", () => {
    expect(paginationQuerySchema.parse({ page: "1", pageSize: "10" })).toEqual({ page: 1, pageSize: 10 });
  });

  it.each(["", " ", "0", "1.5", "1e2", "9007199254740993"])("отклоняет номер страницы %j", (page) => {
    expect(paginationQuerySchema.safeParse({ page, pageSize: "10" }).success).toBe(false);
  });
});

describe("ответ списка", () => {
  const emptyPage = { items: [], total: 0, page: 1, pageSize: 10 };

  it("принимает пустой список", () => {
    expect(paginatedResponseSchema(z.string()).parse(emptyPage)).toEqual(emptyPage);
  });

  it.each([{ total: -1 }, { page: "1" }, { items: [123] }])("отклоняет поля %j", (fields) => {
    expect(paginatedResponseSchema(z.string()).safeParse({ ...emptyPage, ...fields }).success).toBe(false);
  });
});
