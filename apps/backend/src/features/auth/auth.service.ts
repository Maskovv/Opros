import { Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import * as argon2 from "argon2";
import { createHash, randomBytes } from "node:crypto";
import { apiError } from "../../common/api-error";
import { config } from "../../config/app.config";
import { PrismaService } from "../../infrastructure/prisma/prisma.service";
import { SESSION_SECONDS } from "./auth-input";

export type SessionUser = { id: string; role: "admin" | "user" };
const userFields = { id: true, role: true } as const;

function digest(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

async function newSession(
  database: Pick<Prisma.TransactionClient, "session">,
  user: SessionUser,
) {
  const token = randomBytes(32).toString("base64url");
  await database.session.create({
    data: {
      accountId: user.id,
      tokenHash: digest(token),
      expiresAt: new Date(Date.now() + SESSION_SECONDS * 1000),
    },
  });
  return { user, token };
}

@Injectable()
export class AuthService {
  private readonly fallbackHash = argon2.hash(
    "dummy password for absent accounts",
  );
  constructor(private readonly db: PrismaService) {}

  async register(input: {
    email: string;
    password: string;
    consentVersion: string;
  }) {
    if (
      !config.consent.version ||
      config.consent.version !== input.consentVersion
    ) {
      throw apiError(400, "CONSENT_VERSION_INVALID", {
        consentVersion: "INVALID",
      });
    }
    const passwordHash = await argon2.hash(input.password);
    try {
      return await this.db.$transaction(async (transaction) => {
        const user = await transaction.account.create({
          data: { email: input.email, passwordHash },
          select: userFields,
        });
        await transaction.accountConsent.create({
          data: { accountId: user.id, version: input.consentVersion },
        });
        return newSession(transaction, user);
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        throw apiError(409, "EMAIL_ALREADY_EXISTS", { email: "EXISTS" });
      }
      throw error;
    }
  }

  async login(input: { email: string; password: string }) {
    const account = await this.db.account.findUnique({
      where: { email: input.email },
    });
    const passwordHash = account?.passwordHash ?? (await this.fallbackHash);
    const matches = await argon2.verify(passwordHash, input.password);
    if (!account || !matches) throw apiError(401, "INVALID_CREDENTIALS");
    return newSession(this.db, { id: account.id, role: account.role });
  }

  async getUser(token?: string) {
    if (!token) return null;
    const session = await this.db.session.findFirst({
      where: { tokenHash: digest(token), expiresAt: { gt: new Date() } },
      select: { account: { select: userFields } },
    });
    return session?.account ?? null;
  }

  async logout(token?: string) {
    if (token)
      await this.db.session.deleteMany({ where: { tokenHash: digest(token) } });
  }
}
