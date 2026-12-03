import { useAuthMocks } from "../config/auth";
import { createMockRegistrations } from "../mocks/registrations";
import { eventRegistrationRequestSchema, eventRegistrationResponseSchema, registrationFormSchema } from "../schemas/registration";
import type { EventRegistrationRequest, EventRegistrationResponse, RegistrationForm } from "../types/registration";
import { ApiError, readResponse, request } from "./client";

export interface RegistrationsApi {
  getForm(slug: string): Promise<RegistrationForm>;
  register(slug: string, input: EventRegistrationRequest): Promise<EventRegistrationResponse>;
}

function eventPath(slug: string) {
  if (!slug.trim() || slug === "." || slug === "..") throw new ApiError("EVENT_NOT_FOUND", 404);
  return `/api/events/${encodeURIComponent(slug)}`;
}

export function createRegistrationsApi(fetcher: typeof fetch = (...args) => fetch(...args)): RegistrationsApi {
  return {
    async getForm(slug) {
      const response = await request(fetcher, `${eventPath(slug)}/registration-form`, { method: "GET" });
      return readResponse(response, 200, registrationFormSchema);
    },
    async register(slug, input) {
      const payload = eventRegistrationRequestSchema.safeParse(input);
      if (!payload.success) throw new ApiError("VALIDATION_ERROR", 400);
      const response = await request(fetcher, `${eventPath(slug)}/registrations`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload.data),
      });
      return readResponse(response, 201, eventRegistrationResponseSchema);
    },
  };
}

export const registrationsApi = useAuthMocks ? createMockRegistrations() : createRegistrationsApi();
