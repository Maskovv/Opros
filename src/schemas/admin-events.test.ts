import { expect, it } from "vitest";
import { adminEventFormSchema, adminEventListQuerySchema, adminEventListSchema, saveAdminEventFormSchema, updateAdminEventSchema } from "./admin-events";

const event = { id: "bde1d162-1b7e-465a-8ff9-a85ef4848796", title: "Городские мастерские", slug: "city-workshop", registrationStatus: "open" };
const field = { key: "email", label: "Почта", type: "email", required: true };

it("validates pagination, event status and sort values", () => {
  expect(adminEventListQuerySchema.parse({ page: "2", pageSize: "20", registrationStatus: "closed", sort: "titleDesc" })).toEqual({
    page: 2, pageSize: 20, registrationStatus: "closed", sort: "titleDesc",
  });
  expect(adminEventListQuerySchema.safeParse({ pageSize: "101" }).success).toBe(false);
  expect(adminEventListQuerySchema.safeParse({ registrationStatus: "draft" }).success).toBe(false);
  expect(adminEventListSchema.parse({ items: [event], total: 1, page: 1, pageSize: 20 }).items).toEqual([event]);
});

it("allows changing event status and rejects empty edits and malformed slugs", () => {
  expect(updateAdminEventSchema.parse({ registrationStatus: "closed" })).toEqual({ registrationStatus: "closed" });
  expect(updateAdminEventSchema.safeParse({}).success).toBe(false);
  expect(updateAdminEventSchema.safeParse({ slug: "a/b" }).success).toBe(false);
});

it("requires the version and preserves order while rejecting duplicate keys", () => {
  const form = { version: "v1", fields: [field, { ...field, key: "backupEmail" }] };
  expect(adminEventFormSchema.parse(form)).toEqual(form);
  expect(saveAdminEventFormSchema.safeParse({ fields: [field] }).success).toBe(false);
  expect(saveAdminEventFormSchema.safeParse({ version: " ", fields: [field] }).success).toBe(false);
  expect(saveAdminEventFormSchema.safeParse({ version: "v1", fields: [field, field] }).success).toBe(false);
});
