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
): string {
  return createHmac("sha256", secret)
    .update(`code:${requestId}:${code}`)
    .digest("hex");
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
