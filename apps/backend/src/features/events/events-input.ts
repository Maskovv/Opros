import { z } from "zod";

export const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 100;
const positiveInt = z.int().positive();
const paginationParam = z
  .string()
  .regex(/^\d+$/u)
  .transform(Number)
  .pipe(positiveInt);
export const eventSlug = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u);
const storedString = z.string().refine((value) => !value.includes("\0"));
const nonBlank = z.string().regex(/\S/u).pipe(storedString);
const status = z.enum(["open", "closed"]);
const fieldKey = z.string().regex(/^[A-Za-z][A-Za-z0-9_-]*$/u);
const formField = z.object({
  key: fieldKey,
  label: nonBlank,
  type: z.enum(["text", "email", "tel"]),
  required: z.boolean(),
});
const formFields = z
  .array(formField)
  .refine(
    (fields) =>
      new Set(fields.map((field) => field.key)).size === fields.length,
  );

export const eventId = z.uuid();
export const eventListInput = z.object({
  page: paginationParam.default(1),
  pageSize: paginationParam
    .pipe(positiveInt.max(MAX_PAGE_SIZE))
    .default(DEFAULT_PAGE_SIZE),
  search: z.string().trim().pipe(storedString).default(""),
  registrationStatus: status.optional(),
  sort: z.enum(["titleAsc", "titleDesc"]).default("titleAsc"),
});
export const createEventInput = z.strictObject({
  title: nonBlank,
  slug: eventSlug,
});
export const updateEventInput = createEventInput
  .extend({ registrationStatus: status })
  .partial()
  .refine((input) => Object.keys(input).length > 0);
export const saveFormInput = z.strictObject({
  version: nonBlank,
  fields: formFields,
});
export const deleteFormInput = z.object({ version: nonBlank });
export const registrationInput = z.strictObject({
  values: z.record(fieldKey, storedString),
  consent: z.literal(true),
  consentVersion: nonBlank,
});

export type FormField = z.infer<typeof formField>;
export type RegistrationStatus = z.infer<typeof status>;

const emailFormat = z.email();
const phoneFormat = /^\+?[\d ().-]+$/u;

export function registrationValues(
  fields: FormField[],
  input: Record<string, string>,
): { values: Record<string, string> } | { fields: Record<string, string> } {
  const keys = new Set(fields.map(({ key }) => key));
  if (Object.keys(input).some((key) => !keys.has(key))) return { fields: {} };

  const values = new Map<string, string>();
  const errors = new Map<string, string>();
  for (const { key, required, type } of fields) {
    const value = Object.hasOwn(input, key) ? input[key].trim() : "";
    if (!value) {
      if (required) errors.set(key, "Заполните поле.");
      continue;
    }

    if (type === "email" && !emailFormat.safeParse(value).success) {
      errors.set(key, "Введите корректную электронную почту.");
    } else if (
      type === "tel" &&
      (!phoneFormat.test(value) || !/\d/u.test(value))
    ) {
      errors.set(key, "Введите корректный телефон.");
    } else {
      values.set(key, value);
    }
  }

  return errors.size
    ? { fields: Object.fromEntries(errors) }
    : { values: Object.fromEntries(values) };
}
