import { Injectable } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import * as argon2 from "argon2";
import { createHash, randomBytes } from "node:crypto";
import { apiError } from "../../common/api-error";
import { PrismaService } from "../../infrastructure/prisma/prisma.service";
import { SESSION_SECONDS } from "./auth-input";

export type SessionUser = { id: string; role: "admin" | "user" };
const userFields = { id: true, role: true } as const;

export async function createRegisteredSession(
  transaction: Prisma.TransactionClient,
  input: {
    email: string;
    passwordHash: string;
    consentVersion: string;
    consentedAt: Date;
  },
) {
  const user = await transaction.account.create({
    data: { email: input.email, passwordHash: input.passwordHash },
    select: userFields,
  });
  await transaction.accountConsent.create({
    data: {
      accountId: user.id,
      version: input.consentVersion,
      consentedAt: input.consentedAt,
    },
  });
  await transaction.accountEmailVerification.create({
    data: { accountId: user.id, email: input.email },
  });
  return newSession(transaction, user);
}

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

  async login(input: { email: string; password: string }) {
    const account = await this.db.account.findUnique({
      where: { email: input.email },
    });
    const passwordHash = account?.passwordHash ?? (await this.fallbackHash);
    const matches = await argon2.verify(passwordHash, input.password);
    if (!account || !matches) throw apiError(401, "INVALID_CREDENTIALS");
    return this.db.$transaction(async (tx) => {
      const [current] = await tx.$queryRaw<
        {
          id: string;
          role: SessionUser["role"];
          passwordHash: string;
        }[]
      >`SELECT id, role, password_hash AS "passwordHash" FROM account WHERE id = ${account.id}::uuid FOR UPDATE`;
      if (!current || current.passwordHash !== passwordHash)
        throw apiError(401, "INVALID_CREDENTIALS");
      return newSession(tx, { id: current.id, role: current.role });
    });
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
