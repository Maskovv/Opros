import type { AuthApi } from "../../api/auth";
import { registrationStartSchema } from "../../schemas/auth";

export function submitRegistration(
  fields: { email: string; consent: boolean; next?: string },
  consentVersion: string,
  register: AuthApi["startRegistration"],
) {
  return Promise.resolve().then(() => register(registrationStartSchema.parse({ ...fields, consentVersion })));
}
