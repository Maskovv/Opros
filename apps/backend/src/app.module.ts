import { Controller, Get, Module } from "@nestjs/common";
import { APP_FILTER } from "@nestjs/core";
import { CqrsModule } from "@nestjs/cqrs";
import { ApiErrorFilter } from "./common/api-error.filter";
import { AuthModule } from "./features/auth/auth.module";
import { EventsModule } from "./features/events/events.module";
import { QuestionsModule } from "./features/questions/questions.module";
import { TestingModule } from "./features/testing/testing.module";
import { PrismaModule } from "./infrastructure/prisma/prisma.module";

@Controller()
class HealthController {
  @Get()
  get() {
    return { status: "ok" };
  }
}

@Module({
  imports: [
    CqrsModule.forRoot(),
    PrismaModule,
    AuthModule,
    EventsModule,
    QuestionsModule,
    TestingModule,
  ],
  controllers: [HealthController],
  providers: [{ provide: APP_FILTER, useClass: ApiErrorFilter }],
})
export class AppModule {}
