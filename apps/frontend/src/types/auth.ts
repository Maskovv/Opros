import type { z } from "zod";
import type {
  loginRequestSchema,
  registerRequestSchema,
  registerResponseSchema,
  registrationStartSchema,
  registrationStatusSchema,
  recoveryStartSchema,
  roleSchema,
  sessionResponseSchema,
} from "../schemas/auth";

export type LoginRequest = z.infer<typeof loginRequestSchema>;
export type RegisterRequest = z.infer<typeof registerRequestSchema>;
export type RegisterResponse = z.infer<typeof registerResponseSchema>;
export type RegistrationStart = z.infer<typeof registrationStartSchema>;
export type RegistrationStatus = z.infer<typeof registrationStatusSchema>;
export type RecoveryStart = z.infer<typeof recoveryStartSchema>;
export type Role = z.infer<typeof roleSchema>;
export type SessionResponse = z.infer<typeof sessionResponseSchema>;
