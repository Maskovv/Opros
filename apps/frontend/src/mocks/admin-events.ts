import { parseBody } from "../api/admin-request";
import { ApiError } from "../api/client";
import type { AdminEventsApi } from "../api/admin-events";
import { createBrowserUuid } from "../lib/browser-uuid";
import { adminEventListQuerySchema, adminEventListSchema, adminEventFormSchema, adminEventSchema, createAdminEventSchema, saveAdminEventFormSchema, updateAdminEventSchema } from "../schemas/admin-events";
import { compareListEntries, mockDelay, paginate } from "./admin-list";
import { eventStore, type EventStore } from "./event-store";

export function createMockAdminEvents(delay = 250, store: EventStore = eventStore): AdminEventsApi {
  async function lookup(id: string) {
    await mockDelay(delay);
    const entry = store.byId(id);
    if (!entry) throw new ApiError("EVENT_NOT_FOUND", 404);
    return entry;
  }
  function checkSlug(slug: string, id?: string) {
    const existing = store.bySlug(slug);
    if (existing && existing.event.id !== id) throw new ApiError("SLUG_ALREADY_EXISTS", 409, ["slug"]);
  }
  return {
    async list(input) {
      await mockDelay(delay);
      const query = parseBody(adminEventListQuerySchema, input);
      const term = query.search?.toLowerCase() ?? "";
      const items = store.all().map(({ event }) => event)
        .filter(({ title, slug, registrationStatus }) => (!query.registrationStatus || query.registrationStatus === registrationStatus)
          && (title.toLowerCase().includes(term) || slug.includes(term)))
        .sort((a, b) => compareListEntries(a.title, b.title, a.id, b.id, query.sort === "titleDesc"));
      return adminEventListSchema.parse(paginate(items, query));
    },
    async create(input) {
      await mockDelay(delay);
      const body = parseBody(createAdminEventSchema, input);
      checkSlug(body.slug);
      return adminEventSchema.parse(store.add({ ...body, id: createBrowserUuid(), registrationStatus: "closed" }).event);
    },
    async get(id) { return adminEventSchema.parse((await lookup(id)).event); },
    async update(id, input) {
      const entry = await lookup(id);
      const changes = parseBody(updateAdminEventSchema, input);
      if (changes.slug) checkSlug(changes.slug, id);
      if (changes.registrationStatus === "open" && !entry.form.fields.length) {
        throw new ApiError("FORM_REQUIRED", 409);
      }
      entry.event = adminEventSchema.parse({ ...entry.event, ...changes });
      return adminEventSchema.parse(entry.event);
    },
    async getForm(id) { return adminEventFormSchema.parse((await lookup(id)).form); },
    async saveForm(id, input) {
      const entry = await lookup(id);
      const body = parseBody(saveAdminEventFormSchema, input);
      if (body.version !== entry.form.version) throw new ApiError("FORM_VERSION_CONFLICT", 409);
      entry.form = { version: createBrowserUuid(), fields: body.fields };
      if (!body.fields.length) entry.event = { ...entry.event, registrationStatus: "closed" };
      for (const { key, label } of body.fields) entry.columns.set(key, label);
      return adminEventFormSchema.parse(entry.form);
    },
    async deleteForm(id, version) {
      const entry = await lookup(id);
      if (version !== entry.form.version) throw new ApiError("FORM_VERSION_CONFLICT", 409);
      entry.form = { version: createBrowserUuid(), fields: [] };
      entry.event = { ...entry.event, registrationStatus: "closed" };
      return adminEventFormSchema.parse(entry.form);
    },
    async exportRegistrations(id) {
      const entry = await lookup(id);
      const { mockRegistrationWorkbook } = await import("./registration-workbook");
      return mockRegistrationWorkbook(entry.columns, entry.registrations);
    },
  };
}
