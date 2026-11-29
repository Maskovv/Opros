import type { z } from "zod";
import type {
  eventRegistrationRequestSchema,
  eventRegistrationResponseSchema,
  registrationFormSchema,
} from "../schemas/registration";

export type RegistrationForm = z.infer<typeof registrationFormSchema>;
export type EventRegistrationRequest = z.infer<typeof eventRegistrationRequestSchema>;
export type EventRegistrationResponse = z.infer<typeof eventRegistrationResponseSchema>;
