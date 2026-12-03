import { NestFactory } from "@nestjs/core";
import type { NextFunction, Request, Response } from "express";
import { AppModule } from "./app.module";
import { config } from "./config/app.config";
import { setupOpenApi } from "./infrastructure/openapi/openapi.setup";

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    logger: ["error", "warn"],
  });
  app.enableShutdownHooks();
  app.setGlobalPrefix("api/v1", { exclude: ["/"] });
  app.use((_request: Request, response: Response, next: NextFunction) => {
    response.setHeader("Cache-Control", "no-store");
    next();
  });
  setupOpenApi(app);
  await app.listen(config.port, config.bindHost);
  console.log(`webtest API listening on ${config.bindHost}:${config.port}`);
}

void bootstrap();
