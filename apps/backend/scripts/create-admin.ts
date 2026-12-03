import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import * as argon2 from "argon2";
import { config } from "../src/config/app.config";
import { registrationInput } from "../src/features/auth/auth-input";

async function createAdmin() {
  const credentials = registrationInput
    .pick({ email: true, password: true })
    .parse({
      email: process.env.WEBTEST_ADMIN_EMAIL,
      password: process.env.WEBTEST_ADMIN_PASSWORD,
    });
  if (!config.db.url) throw new Error("DATABASE_URL is required");
  const db = new PrismaClient({
    adapter: new PrismaPg({ connectionString: config.db.url }),
  });
  try {
    await db.account.create({
      data: {
        email: credentials.email,
        passwordHash: await argon2.hash(credentials.password),
        role: "admin",
      },
    });
    console.log("Учётная запись администратора создана.");
  } finally {
    await db.$disconnect();
  }
}

void createAdmin().catch(() => {
  console.error(
    "Не удалось создать администратора. Проверьте конфигурацию и наличие аккаунта.",
  );
  process.exitCode = 1;
});
