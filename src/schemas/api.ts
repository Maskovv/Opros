import { z } from "zod";

export const apiErrorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    fields: z.record(z.string(), z.string()).optional(),
  }),
});

const positiveIntegerSchema = z.int().positive();
const paginationParameterSchema = z.union([
  positiveIntegerSchema,
  z.string().regex(/^\d+$/).transform(Number).pipe(positiveIntegerSchema),
]);

export const paginationQuerySchema = z.object({
  page: paginationParameterSchema,
  pageSize: paginationParameterSchema,
});

export function paginatedResponseSchema<ItemSchema extends z.ZodType>(itemSchema: ItemSchema) {
  return z.object({
    items: z.array(itemSchema),
    total: z.int().nonnegative(),
    page: positiveIntegerSchema,
    pageSize: positiveIntegerSchema,
  });
}
