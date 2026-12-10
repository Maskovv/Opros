import { HttpException } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import type { Request } from "express";
import { createHash, createHmac } from "node:crypto";
import { isIP } from "node:net";
import { apiError } from "../../common/api-error";
import { config } from "../../config/app.config";
import { REGISTRATION_RETRY_SECONDS } from "./registration-code";

type Tx = Prisma.TransactionClient;
export const emailRequestMinute = 60_000;
const hour = 60 * emailRequestMinute;
const day = 24 * hour;

export class RegistrationRateLimit extends HttpException {
  constructor(readonly retryAfterSeconds: number) {
    super(
      {
        error: {
          code: "REGISTRATION_RATE_LIMITED",
          message: "REGISTRATION_RATE_LIMITED",
        },
      },
      429,
    );
  }
}

export function emailRequestIp(request: Request) {
  const ip = config.secureCookie
    ? request.get("x-opros-client-ip")
    : request.socket.remoteAddress;
  if (!ip || !isIP(ip)) throw apiError(503, "REGISTRATION_UNAVAILABLE");
  return ip;
}

export function requestDigest(key: string) {
  return createHash("sha256").update(key).digest("hex");
}

export function retryAfter(sentAt: Date, now: Date) {
  return Math.max(
    0,
    Math.ceil((+sentAt + REGISTRATION_RETRY_SECONDS * 1000 - +now) / 1000),
  );
}

export function checkConsent(version: string) {
  if (!config.consent.version || version !== config.consent.version) {
    throw apiError(400, "CONSENT_VERSION_INVALID", {
      consentVersion: "INVALID",
    });
  }
}

export async function lockEmail(tx: Tx, email: string) {
  const key = createHmac("sha256", config.registration.codeSecret)
    .update(`lock:${email}`)
    .digest("hex");
  await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))::text`;
}

async function debitQuota(
  tx: Tx,
  identifier: string,
  now: Date,
  windowMs: number,
  max: number,
) {
  const expiresAt = new Date((Math.floor(+now / windowMs) + 1) * windowMs);
  const bucket = createHmac("sha256", config.registration.codeSecret)
    .update(`${identifier}:${+expiresAt}`)
    .digest("hex");
  const updated = await tx.$queryRaw<{ count: number }[]>`
    INSERT INTO registration_quota (bucket, count, expires_at) VALUES (${bucket}, 1, ${expiresAt})
    ON CONFLICT (bucket) DO UPDATE SET count = registration_quota.count + 1
      WHERE registration_quota.count < ${max}
    RETURNING count
  `;
  if (!updated.length)
    throw new RegistrationRateLimit(Math.ceil((+expiresAt - +now) / 1000));
}

export async function debitEmailRequest(
  tx: Tx,
  email: string,
  ip: string,
  now: Date,
) {
  await debitQuota(
    tx,
    `ip:${ip}`,
    now,
    emailRequestMinute,
    config.registration.ipPerMinute,
  );
  await debitQuota(tx, `email:${email}`, now, hour, 5);
}

export function debitDelivery(tx: Tx, now: Date) {
  return debitQuota(tx, "delivery", now, day, config.registration.dailyLimit);
}

export async function debitEmailCooldown(tx: Tx, email: string, now: Date) {
  const bucket = createHmac("sha256", config.registration.codeSecret)
    .update(`email-cooldown:${email}`)
    .digest("hex");
  const expiresAt = new Date(+now + REGISTRATION_RETRY_SECONDS * 1000);
  const updated = await tx.$queryRaw<{ bucket: string }[]>`
    INSERT INTO registration_quota (bucket, count, expires_at) VALUES (${bucket}, 1, ${expiresAt})
    ON CONFLICT (bucket) DO UPDATE SET expires_at = EXCLUDED.expires_at
      WHERE registration_quota.expires_at <= ${now}
    RETURNING bucket
  `;
  if (!updated.length) {
    const active = await tx.registrationQuota.findUniqueOrThrow({
      where: { bucket },
    });
    throw new RegistrationRateLimit(
      Math.max(1, Math.ceil((+active.expiresAt - +now) / 1000)),
    );
  }
}
