import { createBrowserUuid } from "../../lib/browser-uuid";
import type { AdminEventForm } from "../../types/admin-events";

type Field = AdminEventForm["fields"][number];

export function moveField(fields: Field[], from: number, to: number) {
  if (from < 0 || from >= fields.length || to < 0 || to >= fields.length || from === to) return fields;
  const next = [...fields];
  const [field] = next.splice(from, 1);
  next.splice(to, 0, field);
  return next;
}

export function nextField(): Field {
  return { key: `field-${createBrowserUuid()}`, label: "", type: "text", required: false };
}
