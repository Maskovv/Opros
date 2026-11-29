import { ApiError } from "../api/client";
import type { RegistrationsApi } from "../api/registrations";
import { validateRegistration } from "../components/registration/validate-registration";
import { MOCK_CONSENT_VERSION } from "../config/auth";
import { eventRegistrationRequestSchema, eventRegistrationResponseSchema, registrationFormSchema } from "../schemas/registration";

export const demoEventSlugs = { open: "city-workshop", closed: "closed-workshop" } as const;

const demoForm = {
  title: "Встреча «Городские мастерские»",
  fields: [
    { key: "name", label: "Имя", type: "text", required: true },
    { key: "email", label: "Электронная почта", type: "email", required: true },
    { key: "phone", label: "Телефон", type: "tel", required: false },
  ],
};

export function createMockRegistrations(delay = 250): RegistrationsApi {
  async function formFor(slug: string) {
    await new Promise<void>((resolve) => setTimeout(resolve, delay));
    if (slug === demoEventSlugs.closed) throw new ApiError("REGISTRATION_CLOSED", 409);
    if (slug !== demoEventSlugs.open) throw new ApiError("EVENT_NOT_FOUND", 404);
    return registrationFormSchema.parse(demoForm);
  }

  return {
    getForm: formFor,
    async register(slug, input) {
      const form = await formFor(slug);
      const body = eventRegistrationRequestSchema.safeParse(input);
      if (!body.success) throw new ApiError("VALIDATION_ERROR", 400);
      if (body.data.consentVersion !== MOCK_CONSENT_VERSION) throw new ApiError("CONSENT_VERSION_INVALID", 400);
      const result = validateRegistration(form.fields, body.data.values);
      if (!result.success) throw new ApiError("VALIDATION_ERROR", 400, Object.keys(result.errors));
      return eventRegistrationResponseSchema.parse({ registered: true });
    },
  };
}
