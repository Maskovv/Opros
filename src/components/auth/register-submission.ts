import type { AuthApi } from "../../api/auth";
import { registerRequestSchema } from "../../schemas/auth";

export function submitRegistration(
  fields: { email: string; password: string; consent: boolean },
  consentVersion: string,
  register: AuthApi["register"],
) {
  return Promise.resolve().then(() => register(registerRequestSchema.parse({ ...fields, consentVersion })));
}
