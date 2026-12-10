import { createHmac, randomInt, timingSafeEqual } from "node:crypto";

export const REGISTRATION_CODE_MS = 15 * 60_000;
export const REGISTRATION_RETRY_SECONDS = 60;
export const REGISTRATION_MAX_ATTEMPTS = 5;

export function createRegistrationCode(): string {
  return String(randomInt(1_000_000)).padStart(6, "0");
}

export function digestRegistrationCode(
  secret: string,
  requestId: string,
  code: string,
  purpose: "code" | "password-recovery" = "code",
): string {
  return createHmac("sha256", secret)
    .update(`${purpose}:${requestId}:${code}`)
    .digest("hex");
}

export function emailCodeKey(
  header: string | undefined,
  cookie: string,
): string | undefined {
  const keys = header
    ?.split(";")
    .map((part) => part.trim())
    .filter((part) => part.startsWith(`${cookie}=`));
  const key = keys?.length === 1 ? keys[0].slice(cookie.length + 1) : "";
  return /^[\w-]{43}$/u.test(key) ? key : undefined;
}

export function emailCodeCookie(
  cookie: string,
  key: string,
  path: string,
  secure: boolean,
) {
  return `${cookie}=${key}; Path=${path}; Max-Age=${key ? REGISTRATION_CODE_MS / 1000 : 0}; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`;
}

export function matchesRegistrationCode(
  saved: string,
  candidate: string,
): boolean {
  return timingSafeEqual(
    Buffer.from(saved, "hex"),
    Buffer.from(candidate, "hex"),
  );
}

export function canCheckRegistrationCode(
  expiresAt: Date,
  attempts: number,
  now: Date,
): boolean {
  return expiresAt > now && attempts < REGISTRATION_MAX_ATTEMPTS;
}
