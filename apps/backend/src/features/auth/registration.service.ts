import {
  HttpException,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import * as argon2 from "argon2";
import { createHash, createHmac, randomBytes } from "node:crypto";
import { apiError } from "../../common/api-error";
import { config } from "../../config/app.config";
import { PrismaService } from "../../infrastructure/prisma/prisma.service";
import { createRegisteredSession } from "./auth.service";
import type { RegistrationStart } from "./registration-input";
import {
  canCheckRegistrationCode,
  createRegistrationCode,
  digestRegistrationCode,
  matchesRegistrationCode,
  REGISTRATION_CODE_MS,
  REGISTRATION_RETRY_SECONDS,
} from "./registration-code";
import { RegistrationMailer } from "./registration-mailer";

type Tx = Prisma.TransactionClient;
type RequestData = {
  email: string;
  consentVersion: string;
  consentedAt: Date;
  nextPath: string | null;
};
const minute = 60_000;
const hour = 60 * minute;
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

function requestDigest(key: string) {
  return createHash("sha256").update(key).digest("hex");
}

function retryAfter(sentAt: Date, now: Date) {
  return Math.max(
    0,
    Math.ceil((+sentAt + REGISTRATION_RETRY_SECONDS * 1000 - +now) / 1000),
  );
}

function checkAvailability() {
  if (config.registration.mode === "disabled")
    throw apiError(503, "REGISTRATION_UNAVAILABLE");
}

function checkConsent(version: string) {
  if (!config.consent.version || version !== config.consent.version) {
    throw apiError(400, "CONSENT_VERSION_INVALID", {
      consentVersion: "INVALID",
    });
  }
}

function invalidCode() {
  return apiError(400, "REGISTRATION_CODE_INVALID");
}

async function lockEmail(tx: Tx, email: string) {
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

@Injectable()
export class RegistrationService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RegistrationService.name);
  private cleanup?: NodeJS.Timeout;

  constructor(
    private readonly db: PrismaService,
    private readonly mailer: RegistrationMailer,
  ) {}

  onModuleInit() {
    if (config.registration.mode === "disabled") return;
    this.cleanup = setInterval(() => {
      const expired = { expiresAt: { lte: new Date() } };
      void this.db
        .$transaction([
          this.db.registrationRequest.deleteMany({ where: expired }),
          this.db.registrationQuota.deleteMany({ where: expired }),
        ])
        .catch(() => this.logger.warn("Registration cleanup failed"));
    }, minute).unref();
  }

  onModuleDestroy() {
    clearInterval(this.cleanup);
  }

  async start(input: RegistrationStart, ip: string): Promise<string> {
    checkAvailability();
    checkConsent(input.consentVersion);
    const key = randomBytes(32).toString("base64url");
    const data = {
      email: input.email,
      consentVersion: input.consentVersion,
      consentedAt: new Date(),
      nextPath: input.next ?? null,
    };
    await this.issue(key, data, ip, false);
    return key;
  }

  async status(key?: string) {
    if (!key || config.registration.mode === "disabled")
      return { pending: false, retryAfterSeconds: 0 };
    const now = new Date();
    const pending = await this.db.registrationRequest.findFirst({
      where: { id: requestDigest(key), expiresAt: { gt: now } },
    });
    return pending
      ? { pending: true, retryAfterSeconds: retryAfter(pending.sentAt, now) }
      : { pending: false, retryAfterSeconds: 0 };
  }

  async resend(key: string | undefined, ip: string) {
    checkAvailability();
    const pending =
      key &&
      (await this.db.registrationRequest.findUnique({
        where: { id: requestDigest(key) },
      }));
    if (!key || !pending) throw invalidCode();
    checkConsent(pending.consentVersion);
    await this.issue(key, pending, ip, true);
  }

  async cancel(key?: string) {
    if (!key || config.registration.mode === "disabled") return;
    const id = requestDigest(key);
    const request = await this.db.registrationRequest.findUnique({
      where: { id },
      select: { email: true },
    });
    if (!request) return;
    await this.db.$transaction(async (tx) => {
      await lockEmail(tx, request.email);
      await tx.registrationRequest.updateMany({
        where: { id },
        // Keep sentAt until expiry so canceling cannot reset the resend cooldown.
        data: {
          id: requestDigest(randomBytes(32).toString("base64url")),
          codeDigest: null,
        },
      });
    });
  }

  private async issue(
    key: string,
    data: RequestData,
    ip: string,
    resend: boolean,
  ) {
    const id = requestDigest(key);
    const { email, consentVersion, consentedAt, nextPath } = data;
    const delivery = await this.db.$transaction(async (tx) => {
      await lockEmail(tx, email);
      const now = new Date();
      const existing = await tx.registrationRequest.findUnique({
        where: { email },
      });
      if (
        resend &&
        (!existing || existing.id !== id || existing.expiresAt <= now)
      )
        throw invalidCode();
      const wait = existing ? retryAfter(existing.sentAt, now) : 0;
      if (wait) throw new RegistrationRateLimit(wait);
      await debitQuota(
        tx,
        `ip:${ip}`,
        now,
        minute,
        config.registration.ipPerMinute,
      );
      await debitQuota(tx, `email:${email}`, now, hour, 5);
      const account = await tx.account.findUnique({
        where: { email },
        select: { id: true },
      });
      if (account) return "occupied" as const;
      await debitQuota(
        tx,
        "delivery",
        now,
        day,
        config.registration.dailyLimit,
      );

      const digest = (code: string) =>
        digestRegistrationCode(config.registration.codeSecret, id, code);
      const fixture = config.registration.mode === "fixture";
      let code = fixture ? "004219" : createRegistrationCode();
      if (fixture && existing?.codeDigest === digest(code)) code = "004220";
      while (!fixture && existing?.codeDigest === digest(code))
        code = createRegistrationCode();
      const codeDigest =
        fixture && !email.endsWith("@webtest.example") ? null : digest(code);
      const values = {
        id,
        email,
        codeDigest,
        sentAt: now,
        expiresAt: new Date(+now + REGISTRATION_CODE_MS),
        attempts: 0,
        consentVersion,
        consentedAt,
        nextPath,
      };
      await tx.registrationRequest.upsert({
        where: { email },
        create: values,
        update: values,
      });
      return codeDigest ? { code, codeDigest } : null;
    });
    if (delivery === "occupied") throw apiError(409, "EMAIL_ALREADY_EXISTS");
    if (delivery) {
      void this.mailer.sendCode(email, delivery.code).catch(async () => {
        this.logger.warn("Registration email delivery failed");
        await this.db.registrationRequest
          .updateMany({
            where: { id, codeDigest: delivery.codeDigest },
            data: { codeDigest: null },
          })
          .catch(() =>
            this.logger.warn(
              "Failed to expire an undelivered registration code",
            ),
          );
      });
    }
  }

  async complete(key: string | undefined, code: string, password: string) {
    checkAvailability();
    if (!key) throw invalidCode();
    const id = requestDigest(key);
    const request = await this.db.registrationRequest.findUnique({
      where: { id },
    });
    if (!request) throw invalidCode();
    try {
      const result = await this.db.$transaction(async (tx) => {
        await lockEmail(tx, request.email);
        const pending = await tx.registrationRequest.findUnique({
          where: { id },
        });
        if (
          !pending ||
          !pending.codeDigest ||
          !canCheckRegistrationCode(
            pending.expiresAt,
            pending.attempts,
            new Date(),
          )
        )
          return null;
        checkConsent(pending.consentVersion);
        if (
          !matchesRegistrationCode(
            pending.codeDigest,
            digestRegistrationCode(config.registration.codeSecret, id, code),
          )
        ) {
          await tx.registrationRequest.update({
            where: { id },
            data: { attempts: { increment: 1 } },
          });
          return null;
        }
        const passwordHash = await argon2.hash(password);
        const session = await createRegisteredSession(tx, {
          ...pending,
          passwordHash,
        });
        await tx.registrationRequest.delete({ where: { id } });
        return { ...session, next: pending.nextPath };
      });
      if (!result) throw invalidCode();
      return result;
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      )
        throw invalidCode();
      throw error;
    }
  }
}
