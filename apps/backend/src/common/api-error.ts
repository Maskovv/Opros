import { HttpException } from "@nestjs/common";
import { z } from "zod";

export function apiError(
  status: number,
  code: string,
  fields?: Record<string, string>,
) {
  return new HttpException(
    { error: { code, message: code, ...(fields && { fields }) } },
    status,
  );
}

export function validate<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  const fields = Object.fromEntries(
    result.error.issues.flatMap(({ path }) =>
      typeof path[0] === "string" ? [[path[0], "INVALID"]] : [],
    ),
  );
  throw apiError(400, "VALIDATION_ERROR", fields);
}
