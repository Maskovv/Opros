import "dotenv/config";

const production = process.env.NODE_ENV === "production";

const mailMode = process.env.REGISTRATION_MAIL_MODE;
const fixture = process.env.NODE_ENV === "test" && mailMode === "fixture";
const codeSecret =
  process.env.REGISTRATION_CODE_SECRET ??
  (fixture ? "synthetic-registration-code-secret" : "");
const smtpHost = process.env.SMTP_HOST?.trim() ?? "";
const smtpPort = Number(process.env.SMTP_PORT ?? 465);
const smtpUser = process.env.SMTP_USER?.trim() ?? "";
const smtpPassword = process.env.SMTP_PASSWORD ?? "";
const smtpFrom = process.env.SMTP_FROM?.trim() ?? "";
const configuredSmtp =
  mailMode === "smtp" &&
  codeSecret.length >= 32 &&
  smtpHost &&
  Number.isInteger(smtpPort) &&
  smtpPort > 0 &&
  smtpPort <= 65535 &&
  smtpUser &&
  smtpPassword &&
  smtpFrom;
const configuredIpLimit = Number(process.env.REGISTRATION_IP_PER_MINUTE ?? 120);
const configuredDailyLimit = Number(
  process.env.REGISTRATION_DAILY_LIMIT ?? 1400,
);

export const config = {
  bindHost: process.env.BIND_HOST ?? "127.0.0.1",
  port: Number(process.env.PORT ?? 3000),
  db: { url: process.env.DATABASE_URL },
  consent: { version: process.env.CONSENT_VERSION?.trim() ?? "" },
  registration: {
    mode: fixture ? "fixture" : configuredSmtp ? "smtp" : "disabled",
    codeSecret,
    dailyLimit:
      Number.isSafeInteger(configuredDailyLimit) && configuredDailyLimit > 0
        ? configuredDailyLimit
        : 1400,
    ipPerMinute:
      Number.isSafeInteger(configuredIpLimit) && configuredIpLimit > 0
        ? configuredIpLimit
        : 120,
    smtpHost,
    smtpPort,
    smtpUser,
    smtpPassword,
    smtpFrom,
  },
  secureCookie: production,
  openapi: {
    enabled: process.env.OPENAPI_ENABLED === "true",
    path: "api/v1/docs",
  },
  meta: { service: "webtest", core: "1.0.0" },
} as const;
