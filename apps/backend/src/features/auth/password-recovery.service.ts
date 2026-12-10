import { Injectable, Logger } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import * as argon2 from "argon2";
import { randomBytes } from "node:crypto";
import { apiError } from "../../common/api-error";
import { config } from "../../config/app.config";
import { PrismaService } from "../../infrastructure/prisma/prisma.service";
import {
  checkConsent,
  debitDelivery,
  debitEmailCooldown,
  debitEmailRequest,
  lockEmail,
  RegistrationRateLimit,
  requestDigest,
  retryAfter,
} from "./email-requests-quota";
import type { RecoveryStart } from "./password-recovery-input";
import {
  canCheckRegistrationCode,
  createRegistrationCode,
  digestRegistrationCode,
  matchesRegistrationCode,
  REGISTRATION_CODE_MS,
} from "./registration-code";
import { RegistrationMailer } from "./registration-mailer";
import { mailDeliveryError } from "./mail-delivery-error";

const invalidCode = () => apiError(400, "PASSWORD_RECOVERY_CODE_INVALID");

function checkAvailability() {
  if (config.registration.mode === "disabled")
    throw apiError(503, "PASSWORD_RECOVERY_UNAVAILABLE");
}

function codeDigest(id: string, code: string) {
  return digestRegistrationCode(
    config.registration.codeSecret,
    id,
    code,
    "password-recovery",
  );
}

async function eligibleAccount(
  tx: Prisma.TransactionClient,
  email: string,
  lock = false,
) {
  const [account] = await tx.$queryRaw<{ id: string }[]>`
    SELECT a.id FROM account a
    JOIN account_email_verification v ON v.account_id = a.id AND v.email = a.email
    WHERE a.email = ${email} AND a.role = 'user'
    ${lock ? Prisma.sql`FOR UPDATE OF a` : Prisma.empty}
  `;
  return account;
}

@Injectable()
export class PasswordRecoveryService {
  private readonly logger = new Logger(PasswordRecoveryService.name);

  constructor(
    private readonly db: PrismaService,
    private readonly mailer: RegistrationMailer,
  ) {}

  async start(input: RecoveryStart, ip: string) {
    checkAvailability();
    checkConsent(input.consentVersion);
    const key = randomBytes(32).toString("base64url");
    await this.issue(key, input.email, input.consentVersion, ip, false);
    return key;
  }

  async status(key?: string) {
    const now = new Date();
    const pending =
      key &&
      config.registration.mode !== "disabled" &&
      (await this.db.passwordRecoveryRequest.findFirst({
        where: { id: requestDigest(key), expiresAt: { gt: now } },
        select: { sentAt: true },
      }));
    return pending
      ? { pending: true, retryAfterSeconds: retryAfter(pending.sentAt, now) }
      : { pending: false, retryAfterSeconds: 0 };
  }

  async resend(key: string | undefined, ip: string) {
    checkAvailability();
    const pending =
      key &&
      (await this.db.passwordRecoveryRequest.findUnique({
        where: { id: requestDigest(key) },
      }));
    if (!key || !pending) throw invalidCode();
    checkConsent(pending.consentVersion);
    await this.issue(key, pending.email, pending.consentVersion, ip, true);
  }

  async cancel(key?: string) {
    if (!key || config.registration.mode === "disabled") return;
    const id = requestDigest(key);
    const pending = await this.db.passwordRecoveryRequest.findUnique({
      where: { id },
      select: { email: true },
    });
    if (!pending) return;
    await this.db.$transaction(async (tx) => {
      await lockEmail(tx, pending.email);
      await tx.passwordRecoveryRequest.updateMany({
        where: { id },
        data: {
          id: requestDigest(randomBytes(32).toString("base64url")),
          codeDigest: null,
        },
      });
    });
  }

  private async issue(
    key: string,
    email: string,
    consentVersion: string,
    ip: string,
    resend: boolean,
  ) {
    const id = requestDigest(key);
    const delivery = await this.db.$transaction(async (tx) => {
      await lockEmail(tx, email);
      const now = new Date();
      const previous = await tx.passwordRecoveryRequest.findUnique({
        where: { email },
      });
      if (
        resend &&
        (!previous || previous.id !== id || previous.expiresAt <= now)
      )
        throw invalidCode();
      const wait = previous ? retryAfter(previous.sentAt, now) : 0;
      if (wait) throw new RegistrationRateLimit(wait);
      await debitEmailRequest(tx, email, ip, now);
      await debitEmailCooldown(tx, email, now);
      await debitDelivery(tx, now);
      const account = await eligibleAccount(tx, email);
      const fixture = config.registration.mode === "fixture";
      let code = fixture ? "004231" : createRegistrationCode();
      const reused = (value: string) =>
        !!previous && previous.codeDigest === codeDigest(previous.id, value);
      if (fixture && reused(code)) code = "004232";
      while (!fixture && reused(code)) code = createRegistrationCode();
      const digest =
        account && (!fixture || email.endsWith("@webtest.example"))
          ? codeDigest(id, code)
          : null;
      const values = {
        id,
        email,
        accountId: account?.id ?? null,
        codeDigest: digest,
        attempts: 0,
        sentAt: now,
        expiresAt: new Date(+now + REGISTRATION_CODE_MS),
        consentVersion,
      };
      await tx.passwordRecoveryRequest.upsert({
        where: { email },
        create: values,
        update: values,
      });
      return digest && { code, digest };
    });
    if (delivery) {
      void this.mailer
        .sendRecoveryCode(email, delivery.code)
        .catch(async (error: unknown) => {
          this.logger.warn(
            `Password recovery email delivery failed (${mailDeliveryError(error)})`,
          );
          await this.db.passwordRecoveryRequest
            .updateMany({
              where: { id, codeDigest: delivery.digest },
              data: { codeDigest: null },
            })
            .catch(() =>
              this.logger.warn(
                "Failed to expire an undelivered password recovery code",
              ),
            );
        });
    }
  }

  async complete(key: string | undefined, code: string, password: string) {
    checkAvailability();
    if (!key) throw invalidCode();
    const id = requestDigest(key);
    const request = await this.db.passwordRecoveryRequest.findUnique({
      where: { id },
      select: { email: true },
    });
    if (!request) throw invalidCode();

    const changed = await this.db.$transaction(async (tx) => {
      await lockEmail(tx, request.email);
      const pending = await tx.passwordRecoveryRequest.findUnique({
        where: { id },
      });
      if (
        !pending ||
        !canCheckRegistrationCode(
          pending.expiresAt,
          pending.attempts,
          new Date(),
        )
      )
        return false;
      checkConsent(pending.consentVersion);
      if (
        !pending.codeDigest ||
        !matchesRegistrationCode(pending.codeDigest, codeDigest(id, code))
      ) {
        await tx.passwordRecoveryRequest.update({
          where: { id },
          data: { attempts: { increment: 1 } },
        });
        return false;
      }
      const account = await eligibleAccount(tx, pending.email, true);
      if (!account || account.id !== pending.accountId) return false;
      const passwordHash = await argon2.hash(password);
      await tx.account.update({
        where: { id: account.id },
        data: { passwordHash },
      });
      await tx.session.deleteMany({ where: { accountId: account.id } });
      await tx.passwordRecoveryRequest.delete({ where: { id } });
      return true;
    });
    if (!changed) throw invalidCode();
  }
}
