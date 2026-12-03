import type { z } from "zod";
import type { apiErrorSchema, paginatedResponseSchema, paginationQuerySchema } from "../schemas/api";

export type ApiError = z.infer<typeof apiErrorSchema>;
export type PaginationQuery = z.infer<typeof paginationQuerySchema>;
export type PaginatedResponse<T> = z.infer<ReturnType<typeof paginatedResponseSchema<z.ZodType<T>>>>;
