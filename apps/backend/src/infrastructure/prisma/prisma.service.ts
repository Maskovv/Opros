import { Injectable, OnModuleInit } from "@nestjs/common";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { config } from "../../config/app.config";

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit {
  constructor() {
    if (!config.db.url) throw new Error("DATABASE_URL is required");
    super({
      // The adapter normalizes timestamptz as UTC, so PostgreSQL must return UTC values.
      adapter: new PrismaPg({
        connectionString: config.db.url,
        options: "-c timezone=UTC",
      }),
    });
  }

  async onModuleInit() {
    await this.$connect();
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}
