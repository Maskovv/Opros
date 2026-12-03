import { INestApplication } from "@nestjs/common";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import { config } from "../../config/app.config";

/**
 * Машинописное описание API (Swagger UI + JSON).
 *
 * Строится из живых роутов: написанная руками спека разъедется с кодом на
 * первой же правке. DTO подхватываются плагином @nestjs/swagger (см. nest-cli.json:
 * классы из *.controller.ts и *.dto.ts, JSDoc-комментарии становятся описаниями).
 *
 * Выключается переменной OPENAPI_ENABLED=false.
 */
export function setupOpenApi(app: INestApplication): void {
  if (!config.openapi.enabled) return;

  const builder = new DocumentBuilder()
    .setTitle(`${config.meta.service} API`)
    .setDescription(
      [
        "Успешный ответ содержит данные операции.",
        "Ошибка: { error: { code, message, fields } }.",
        "",
        "POST /api/v1/auth/login устанавливает серверную сессию в HttpOnly cookie.",
      ].join("\n"),
    )
    .setVersion(config.meta.core)
    .addCookieAuth(
      "webtest_session",
      { type: "apiKey", in: "cookie" },
      "webtest_session",
    );

  const document = SwaggerModule.createDocument(app, builder.build());

  SwaggerModule.setup(config.openapi.path, app, document, {
    jsonDocumentUrl: `${config.openapi.path}/json`,
  });
}
