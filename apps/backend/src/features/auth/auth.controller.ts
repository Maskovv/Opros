import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Req,
  Res,
  UseGuards,
} from "@nestjs/common";
import {
  Command,
  CommandBus,
  CommandHandler,
  Query,
  QueryBus,
  QueryHandler,
} from "@nestjs/cqrs";
import { ApiBody, ApiCookieAuth, ApiTags } from "@nestjs/swagger";
import type { Request, Response } from "express";
import { validate } from "../../common/api-error";
import {
  SessionGuard,
  type SessionRequest,
} from "../../common/guards/session.guard";
import { config } from "../../config/app.config";
import {
  loginInput,
  registrationInput,
  SESSION_COOKIE,
  sessionCookie,
  tokenFromCookie,
} from "./auth-input";
import { AuthService, type SessionUser } from "./auth.service";
import { LoginDto, RegistrationDto } from "./auth.dto";

type Credentials = { email: string; password: string };
type Registration = Credentials & { consentVersion: string };
type Session = { user: SessionUser; token: string };

export class LoginCommand extends Command<Session> {
  constructor(readonly input: Credentials) {
    super();
  }
}
export class RegisterCommand extends Command<Session> {
  constructor(readonly input: Registration) {
    super();
  }
}
export class LogoutCommand extends Command<void> {
  constructor(readonly token?: string) {
    super();
  }
}
export class MeQuery extends Query<{ user: SessionUser }> {
  constructor(readonly user: SessionUser) {
    super();
  }
}

@CommandHandler(LoginCommand)
export class LoginHandler {
  constructor(private readonly auth: AuthService) {}
  execute({ input }: LoginCommand) {
    return this.auth.login(input);
  }
}

@CommandHandler(RegisterCommand)
export class RegisterHandler {
  constructor(private readonly auth: AuthService) {}
  execute({ input }: RegisterCommand) {
    return this.auth.register(input);
  }
}

@CommandHandler(LogoutCommand)
export class LogoutHandler {
  constructor(private readonly auth: AuthService) {}
  execute({ token }: LogoutCommand) {
    return this.auth.logout(token);
  }
}

@QueryHandler(MeQuery)
export class MeHandler {
  execute({ user }: MeQuery) {
    return { user };
  }
}

@ApiTags("auth")
@Controller("auth")
export class AuthController {
  constructor(
    private readonly commandBus: CommandBus,
    private readonly queryBus: QueryBus,
  ) {}

  @Post("login")
  @HttpCode(200)
  @ApiBody({ type: LoginDto })
  async login(
    @Body() body: unknown,
    @Res({ passthrough: true }) response: Response,
  ) {
    const { user, token } = await this.commandBus.execute(
      new LoginCommand(validate(loginInput, body)),
    );
    response.setHeader("Set-Cookie", sessionCookie(token, config.secureCookie));
    return { user };
  }

  @Post("register")
  @ApiBody({ type: RegistrationDto })
  async register(
    @Body() body: unknown,
    @Res({ passthrough: true }) response: Response,
  ) {
    const { user, token } = await this.commandBus.execute(
      new RegisterCommand(validate(registrationInput, body)),
    );
    response.setHeader("Set-Cookie", sessionCookie(token, config.secureCookie));
    return { user };
  }

  @Get("me")
  @ApiCookieAuth(SESSION_COOKIE)
  @UseGuards(SessionGuard)
  me(@Req() request: SessionRequest) {
    return this.queryBus.execute(new MeQuery(request.user));
  }

  @Post("logout")
  @HttpCode(204)
  async logout(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    await this.commandBus.execute(
      new LogoutCommand(tokenFromCookie(request.headers.cookie)),
    );
    response.setHeader("Set-Cookie", sessionCookie("", config.secureCookie));
  }
}
