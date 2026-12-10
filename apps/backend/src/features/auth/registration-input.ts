import { z } from "zod";
import { emailCodeCookie, emailCodeKey } from "./registration-code";
import { registrationInput } from "./auth-input";

const nextPath =
  /^\/t\/[a-z0-9]+(?:-[a-z0-9]+)*(?:\?after=(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}))?$/u;
export const registrationStartInput = registrationInput
  .omit({ password: true })
  .extend({
    next: z.string().max(512).regex(nextPath).optional(),
  });
export const registrationCompleteInput = registrationInput
  .pick({ password: true })
  .extend({
    code: z.string().regex(/^[0-9]{6}$/u),
  });
export type RegistrationStart = z.infer<typeof registrationStartInput>;
export type RegistrationComplete = z.infer<typeof registrationCompleteInput>;

const cookie = "webtest_registration";

export function registrationKey(header?: string): string | undefined {
  return emailCodeKey(header, cookie);
}

export function registrationCookie(key: string, secure: boolean) {
  return emailCodeCookie(cookie, key, "/api/auth", secure);
}
