import { z } from "zod";
import { MAX_REGISTRATION_PASSWORD_LENGTH, MIN_REGISTRATION_PASSWORD_LENGTH } from "../config/limits";

export const roleSchema = z.enum(["admin", "user"]);

const emailSchema = z.string().trim().pipe(z.email());

export const loginRequestSchema = z.object({
  email: emailSchema,
  password: z.string().min(1),
});

export const registerRequestSchema = z.strictObject({
  email: emailSchema,
  password: z.string().min(MIN_REGISTRATION_PASSWORD_LENGTH).max(MAX_REGISTRATION_PASSWORD_LENGTH),
  consent: z.literal(true),
  consentVersion: z.string().regex(/\S/),
});

export const sessionResponseSchema = z.object({
  user: z.object({
    id: z.uuid(),
    role: roleSchema,
  }),
});

export const registerResponseSchema = z.object({
  user: sessionResponseSchema.shape.user.extend({ role: z.literal("user") }),
});
