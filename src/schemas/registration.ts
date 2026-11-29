import { z } from "zod";

const fieldKeySchema = z.string().regex(/^[A-Za-z][A-Za-z0-9_-]*$/u);
const nonBlankText = z.string().regex(/\S/u);

const registrationFieldSchema = z.object({
  key: fieldKeySchema,
  label: nonBlankText,
  type: z.enum(["text", "email", "tel"]),
  required: z.boolean(),
});

export const registrationFormSchema = z.object({
  title: nonBlankText,
  fields: z.array(registrationFieldSchema).refine(
    (fields) => new Set(fields.map(({ key }) => key)).size === fields.length,
    { message: "Duplicate registration field key" },
  ),
});

export const eventRegistrationRequestSchema = z.strictObject({
  values: z.record(fieldKeySchema, z.string()),
  consent: z.literal(true),
  consentVersion: nonBlankText,
});

export const eventRegistrationResponseSchema = z.strictObject({
  registered: z.literal(true),
});
