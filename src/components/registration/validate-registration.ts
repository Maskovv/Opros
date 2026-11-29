import { z } from "zod";
import { eventRegistrationRequestSchema } from "../../schemas/registration";
import type { EventRegistrationRequest, EventRegistrationResponse, RegistrationForm } from "../../types/registration";

type FieldError = "required" | "email" | "tel";
type Validation =
  | { success: true; values: Record<string, string> }
  | { success: false; errors: Record<string, FieldError> };

const emailSchema = z.email();
const phoneFormat = /^\+?[\d ().-]+$/u;

export function validateRegistration(fields: RegistrationForm["fields"], input: Record<string, string>): Validation {
  const keys = new Set(fields.map(({ key }) => key));
  if (Object.keys(input).some((key) => !keys.has(key))) return { success: false, errors: {} };

  const values = new Map<string, string>();
  const errors = new Map<string, FieldError>();
  for (const { key, required, type } of fields) {
    const value = Object.hasOwn(input, key) ? input[key].trim() : "";
    if (!value) {
      if (required) errors.set(key, "required");
      continue;
    }
    if (type === "email" && !emailSchema.safeParse(value).success) errors.set(key, "email");
    else if (type === "tel" && (!phoneFormat.test(value) || !/\d/u.test(value))) errors.set(key, "tel");
    else values.set(key, value);
  }
  if (errors.size) return { success: false, errors: Object.fromEntries(errors) };
  return { success: true, values: Object.fromEntries(values) };
}

export async function submitEventRegistration(
  fields: RegistrationForm["fields"],
  values: Record<string, string>,
  consent: boolean,
  consentVersion: string,
  register: (input: EventRegistrationRequest) => Promise<EventRegistrationResponse>,
) {
  const validated = validateRegistration(fields, values);
  if (!validated.success) return validated;
  const payload = eventRegistrationRequestSchema.safeParse({ values: validated.values, consent, consentVersion });
  if (!payload.success) return { success: false as const, errors: {} };
  await register(payload.data);
  return { success: true as const };
}
