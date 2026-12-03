import { z } from "zod";

const email = z
  .string()
  .trim()
  .pipe(z.email())
  .transform((value) => value.toLowerCase());
const password = z.string().min(1).max(128);
export const loginInput = z.strictObject({ email, password });
export const registrationInput = z.strictObject({
  email,
  password: password.min(8),
  consent: z.literal(true),
  consentVersion: z.string().min(1),
});

export const SESSION_COOKIE = "webtest_session";
export const SESSION_SECONDS = 24 * 60 * 60;

export function tokenFromCookie(header?: string) {
  const tokens = (header ?? "")
    .split(";")
    .map((part) => part.trim())
    .filter((part) => part.startsWith(`${SESSION_COOKIE}=`));
  if (tokens.length !== 1) return undefined;
  const token = tokens[0].slice(SESSION_COOKIE.length + 1);
  return /^[\w-]{43}$/u.test(token) ? token : undefined;
}

export function sessionCookie(token: string, secure: boolean) {
  return `${SESSION_COOKIE}=${token}; Path=/; Max-Age=${token ? SESSION_SECONDS : 0}; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`;
}
