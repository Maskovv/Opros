import { z } from "zod";
import { MAX_REGISTRATION_PASSWORD_LENGTH, MIN_REGISTRATION_PASSWORD_LENGTH } from "../config/limits";

export const roleSchema = z.enum(["admin", "user"]);

const emailSchema = z.string().trim().pipe(z.email());

export const loginRequestSchema = z.object({
  email: emailSchema,
  password: z.string().min(1),
});

export const registrationStartSchema = z.strictObject({
  email: emailSchema,
  consent: z.literal(true),
  consentVersion: z.string().regex(/\S/),
  next: z.string().max(512).optional(),
});

export const registerRequestSchema = z.strictObject({
  code: z.string().regex(/^[0-9]{6}$/u),
  password: z.string().min(MIN_REGISTRATION_PASSWORD_LENGTH).max(MAX_REGISTRATION_PASSWORD_LENGTH),
});

export const registrationStatusSchema = z.strictObject({
  pending: z.boolean(),
  retryAfterSeconds: z.number().int().nonnegative(),
});
export const registrationAcceptedSchema = z.strictObject({ accepted: z.literal(true) });
export const recoveryStartSchema = registrationStartSchema.omit({ next: true });

export const sessionResponseSchema = z.object({
  user: z.object({
    id: z.uuid(),
    role: roleSchema,
  }),
});

export const registerResponseSchema = z.object({
  user: sessionResponseSchema.shape.user.extend({ role: z.literal("user") }),
  next: z.string().nullable(),
});
