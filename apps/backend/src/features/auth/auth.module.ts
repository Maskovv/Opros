import { Global, Module } from "@nestjs/common";
import { CqrsModule } from "@nestjs/cqrs";
import {
  AdminGuard,
  OptionalSessionGuard,
  SessionGuard,
} from "../../common/guards/session.guard";
import {
  AuthController,
  LoginHandler,
  LogoutHandler,
  MeHandler,
} from "./auth.controller";
import { AuthService } from "./auth.service";
import {
  CompleteRegistrationHandler,
  RegistrationController,
  ResendRegistrationHandler,
  StartRegistrationHandler,
} from "./registration.controller";
import { RegistrationMailer } from "./registration-mailer";
import { RegistrationService } from "./registration.service";

@Global()
@Module({
  imports: [CqrsModule],
  controllers: [AuthController, RegistrationController],
  providers: [
    AuthService,
    SessionGuard,
    AdminGuard,
    OptionalSessionGuard,
    LoginHandler,
    LogoutHandler,
    RegistrationService,
    RegistrationMailer,
    StartRegistrationHandler,
    ResendRegistrationHandler,
    CompleteRegistrationHandler,
    MeHandler,
  ],
  exports: [AuthService, SessionGuard, AdminGuard, OptionalSessionGuard],
})
export class AuthModule {}
