import { z } from "zod";
import { REGISTRATION_CODE_MS } from "./registration-code";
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
  const keys = header
    ?.split(";")
    .map((part) => part.trim())
    .filter((part) => part.startsWith(`${cookie}=`));
  const key = keys?.length === 1 ? keys[0].slice(cookie.length + 1) : "";
  return /^[\w-]{43}$/u.test(key) ? key : undefined;
}

export function registrationCookie(key: string, secure: boolean) {
  return `${cookie}=${key}; Path=/api/auth; Max-Age=${key ? REGISTRATION_CODE_MS / 1000 : 0}; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`;
}
