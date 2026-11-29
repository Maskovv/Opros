import type { z } from "zod";
import type {
  loginRequestSchema,
  registerRequestSchema,
  registerResponseSchema,
  roleSchema,
  sessionResponseSchema,
} from "../schemas/auth";

export type LoginRequest = z.infer<typeof loginRequestSchema>;
export type RegisterRequest = z.infer<typeof registerRequestSchema>;
export type RegisterResponse = z.infer<typeof registerResponseSchema>;
export type Role = z.infer<typeof roleSchema>;
export type SessionResponse = z.infer<typeof sessionResponseSchema>;
