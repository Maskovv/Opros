import { z } from "zod";
import { adminListQuerySchema, paginatedResponseSchema } from "./api";
import { registrationFormSchema } from "./registration";

const eventTitleSchema = registrationFormSchema.shape.title;
const eventSlugSchema = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u);
const registrationStatusSchema = z.enum(["open", "closed"]);

export const adminEventListQuerySchema = adminListQuerySchema.extend({
  registrationStatus: registrationStatusSchema.optional(),
  sort: z.enum(["titleAsc", "titleDesc"]).optional(),
});

export const createAdminEventSchema = z.strictObject({
  title: eventTitleSchema,
  slug: eventSlugSchema,
});

export const updateAdminEventSchema = createAdminEventSchema.extend({
  registrationStatus: registrationStatusSchema,
}).partial().refine(
  (input) => Object.values(input).some((value) => value !== undefined),
  { message: "At least one event property is required" },
);

export const adminEventSchema = z.object({
  id: z.uuid(),
  title: eventTitleSchema,
  slug: eventSlugSchema,
  registrationStatus: registrationStatusSchema,
});

export const adminEventListSchema = paginatedResponseSchema(adminEventSchema);

export const adminEventFormSchema = z.object({
  version: z.string().regex(/\S/u),
  fields: registrationFormSchema.shape.fields,
});

export const saveAdminEventFormSchema = adminEventFormSchema.strict();
