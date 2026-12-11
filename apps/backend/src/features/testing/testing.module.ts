import { Module } from "@nestjs/common";
import { CqrsModule } from "@nestjs/cqrs";
import {
  AdminTestsController,
  DashboardController,
  RespondentsController,
  TestsController,
} from "./testing.controller";
import { TestingCommandHandler, TestingQueryHandler } from "./testing.handlers";
import { TestingService } from "./testing.service";
import { GuestTestingService } from "./guest-testing.service";

@Module({
  imports: [CqrsModule],
  controllers: [
    AdminTestsController,
    TestsController,
    RespondentsController,
    DashboardController,
  ],
  providers: [
    TestingService,
    GuestTestingService,
    TestingCommandHandler,
    TestingQueryHandler,
  ],
})
export class TestingModule {}
