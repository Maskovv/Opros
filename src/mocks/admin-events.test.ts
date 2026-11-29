import { expect, it } from "vitest";
import { createMockAdminEvents } from "./admin-events";
import { createEventStore } from "./event-store";
import { createMockRegistrations, demoEventSlugs } from "./registrations";

it("shares saved form order and registration status with the public mock", async () => {
  const store = createEventStore();
  const admin = createMockAdminEvents(0, store);
  const publicApi = createMockRegistrations(0, store);
  const { items: [event] } = await admin.list({ registrationStatus: "open" });
  const initial = await admin.getForm(event.id);
  const fields = [...initial.fields].reverse();
  await admin.saveForm(event.id, { ...initial, fields });
  await expect(admin.saveForm(event.id, initial)).rejects.toMatchObject({ code: "FORM_VERSION_CONFLICT" });
  await expect(publicApi.getForm(demoEventSlugs.open)).resolves.toMatchObject({ fields });
  await admin.update(event.id, { registrationStatus: "closed" });
  await expect(publicApi.getForm(demoEventSlugs.open)).rejects.toMatchObject({ code: "REGISTRATION_CLOSED" });
});

it("creates closed events and rejects duplicate slugs", async () => {
  const api = createMockAdminEvents(0, createEventStore());
  const event = { title: "Семинар", slug: "new-event" };
  await expect(api.create(event)).resolves.toMatchObject({ ...event, registrationStatus: "closed" });
  await expect(api.create(event)).rejects.toMatchObject({ code: "SLUG_ALREADY_EXISTS" });
});
