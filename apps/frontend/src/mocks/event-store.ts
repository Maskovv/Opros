import { createBrowserUuid } from "../lib/browser-uuid";
import type { AdminEvent, AdminEventForm } from "../types/admin-events";

export const demoEventSlugs = { open: "city-workshop", closed: "closed-workshop" } as const;

type Fields = AdminEventForm["fields"];
type Entry = {
  event: AdminEvent;
  form: AdminEventForm;
  columns: Map<string, string>;
  registrations: Record<string, string>[];
};

export function createEventStore() {
  const entries = new Map<string, Entry>();
  function add(event: AdminEvent, fields: Fields = [], registrations: Record<string, string>[] = []) {
    const entry = { event, form: { version: createBrowserUuid(), fields }, columns: new Map(fields.map(({ key, label }) => [key, label])), registrations };
    entries.set(event.id, entry);
    return entry;
  }
  add(
    { id: "6e72b714-8ad2-4308-9cbb-a08b5ccac5eb", title: "Встреча «Городские мастерские»", slug: demoEventSlugs.open, registrationStatus: "open" },
    [
      { key: "name", label: "Имя", type: "text", required: true },
      { key: "email", label: "Электронная почта", type: "email", required: true },
      { key: "phone", label: "Телефон", type: "tel", required: false },
    ],
    [{ name: "Тестовый участник", email: "participant@webtest.example" }],
  );
  add({ id: "8e9e60f4-7088-4983-86d5-66ad62b71516", title: "Завершённая встреча", slug: demoEventSlugs.closed, registrationStatus: "closed" });

  return {
    add,
    all: () => Array.from(entries.values()),
    byId: (id: string) => entries.get(id),
    bySlug: (slug: string) => Array.from(entries.values()).find(({ event }) => event.slug === slug),
  };
}

export type EventStore = ReturnType<typeof createEventStore>;
export const eventStore = createEventStore();
