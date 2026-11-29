import { ApiError } from "../api/client";
import type { RegistrationsApi } from "../api/registrations";
import { validateRegistration } from "../components/registration/validate-registration";
import { MOCK_CONSENT_VERSION } from "../config/auth";
import { eventRegistrationRequestSchema, eventRegistrationResponseSchema, registrationFormSchema } from "../schemas/registration";
import { demoEventSlugs, eventStore, type EventStore } from "./event-store";

export { demoEventSlugs };

export function createMockRegistrations(delay = 250, store: EventStore = eventStore): RegistrationsApi {
  async function entryFor(slug: string) {
    await new Promise<void>((resolve) => setTimeout(resolve, delay));
    const entry = store.bySlug(slug);
    if (!entry) throw new ApiError("EVENT_NOT_FOUND", 404);
    if (entry.event.registrationStatus === "closed") throw new ApiError("REGISTRATION_CLOSED", 409);
    return entry;
  }

  return {
    async getForm(slug) {
      const { event, form } = await entryFor(slug);
      return registrationFormSchema.parse({ title: event.title, fields: form.fields });
    },
    async register(slug, input) {
      const entry = await entryFor(slug);
      const body = eventRegistrationRequestSchema.safeParse(input);
      if (!body.success) throw new ApiError("VALIDATION_ERROR", 400);
      if (body.data.consentVersion !== MOCK_CONSENT_VERSION) throw new ApiError("CONSENT_VERSION_INVALID", 400);
      const result = validateRegistration(entry.form.fields, body.data.values);
      if (!result.success) throw new ApiError("VALIDATION_ERROR", 400, Object.keys(result.errors));
      entry.registrations.push(result.values);
      return eventRegistrationResponseSchema.parse({ registered: true });
    },
  };
}
