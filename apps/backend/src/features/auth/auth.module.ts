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
  RegisterHandler,
} from "./auth.controller";
import { AuthService } from "./auth.service";

@Global()
@Module({
  imports: [CqrsModule],
  controllers: [AuthController],
  providers: [
    AuthService,
    SessionGuard,
    AdminGuard,
    OptionalSessionGuard,
    LoginHandler,
    LogoutHandler,
    RegisterHandler,
    MeHandler,
  ],
  exports: [AuthService, SessionGuard, AdminGuard, OptionalSessionGuard],
})
export class AuthModule {}
