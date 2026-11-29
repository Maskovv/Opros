import { z } from "zod";

export const roleSchema = z.enum(["admin", "user"]);

const emailSchema = z.string().trim().pipe(z.email());

export const loginRequestSchema = z.object({
  email: emailSchema,
  password: z.string().min(1),
});

export const registerRequestSchema = z.strictObject({
  email: emailSchema,
  password: z.string().min(12).max(128),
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
