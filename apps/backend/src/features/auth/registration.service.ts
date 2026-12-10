import {
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import * as argon2 from "argon2";
import { randomBytes } from "node:crypto";
import { apiError } from "../../common/api-error";
import { config } from "../../config/app.config";
import { PrismaService } from "../../infrastructure/prisma/prisma.service";
import { createRegisteredSession } from "./auth.service";
import {
  checkConsent,
  debitDelivery,
  debitEmailCooldown,
  debitEmailRequest,
  emailRequestMinute,
  lockEmail,
  RegistrationRateLimit,
  requestDigest,
  retryAfter,
} from "./email-requests-quota";
import type { RegistrationStart } from "./registration-input";
import {
  canCheckRegistrationCode,
  createRegistrationCode,
  digestRegistrationCode,
  matchesRegistrationCode,
  REGISTRATION_CODE_MS,
} from "./registration-code";
import { RegistrationMailer } from "./registration-mailer";
import { mailDeliveryError } from "./mail-delivery-error";

type RequestData = {
  email: string;
  consentVersion: string;
  consentedAt: Date;
  nextPath: string | null;
};

function checkAvailability() {
  if (config.registration.mode === "disabled")
    throw apiError(503, "REGISTRATION_UNAVAILABLE");
}

function invalidCode() {
  return apiError(400, "REGISTRATION_CODE_INVALID");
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
    this.cleanup = setInterval(() => {
      const expired = { expiresAt: { lte: new Date() } };
      void this.db
        .$transaction([
          this.db.registrationRequest.deleteMany({ where: expired }),
          this.db.passwordRecoveryRequest.deleteMany({ where: expired }),
          this.db.registrationQuota.deleteMany({ where: expired }),
        ])
        .catch(() => this.logger.warn("Registration cleanup failed"));
    }, emailRequestMinute).unref();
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
      await debitEmailRequest(tx, email, ip, now);
      const account = await tx.account.findUnique({
        where: { email },
        select: { id: true },
      });
      if (account) return "occupied" as const;
      await debitEmailCooldown(tx, email, now);
      await debitDelivery(tx, now);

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
      void this.mailer
        .sendCode(email, delivery.code)
        .catch(async (error: unknown) => {
          this.logger.warn(
            `Registration email delivery failed (${mailDeliveryError(error)})`,
          );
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
