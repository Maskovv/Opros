import "dotenv/config";

const production = process.env.NODE_ENV === "production";

export const config = {
  bindHost: process.env.BIND_HOST ?? "127.0.0.1",
  port: Number(process.env.PORT ?? 3000),
  db: { url: process.env.DATABASE_URL },
  consent: { version: process.env.CONSENT_VERSION?.trim() ?? "" },
  secureCookie: production,
  openapi: {
    enabled: process.env.OPENAPI_ENABLED === "true",
    path: "api/v1/docs",
  },
  meta: { service: "webtest", core: "1.0.0" },
} as const;
