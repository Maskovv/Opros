import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Post,
  Req,
  Res,
  UseGuards,
} from "@nestjs/common";
import { Command, CommandBus, CommandHandler } from "@nestjs/cqrs";
import { ApiBody, ApiTags } from "@nestjs/swagger";
import type { Request, Response } from "express";
import { isIP } from "node:net";
import { apiError, validate } from "../../common/api-error";
import {
  OptionalSessionGuard,
  type SessionRequest,
} from "../../common/guards/session.guard";
import { config } from "../../config/app.config";
import { sessionCookie } from "./auth-input";
import { RegistrationCompleteDto, RegistrationStartDto } from "./auth.dto";
import {
  registrationCompleteInput,
  registrationCookie,
  registrationKey,
  registrationStartInput,
  type RegistrationComplete,
  type RegistrationStart,
} from "./registration-input";
import {
  RegistrationRateLimit,
  RegistrationService,
} from "./registration.service";

function clientIp(request: Request) {
  const ip = config.secureCookie
    ? request.get("x-opros-client-ip")
    : request.socket.remoteAddress;
  if (!ip || !isIP(ip)) throw apiError(503, "REGISTRATION_UNAVAILABLE");
  return ip;
}

function ensureSignedOut(request: SessionRequest) {
  if (request.user) throw apiError(409, "REGISTRATION_SESSION_ACTIVE");
}

class StartRegistration extends Command<string> {
  constructor(
    readonly input: RegistrationStart,
    readonly ip: string,
  ) {
    super();
  }
}

class ResendRegistration extends Command<void> {
  constructor(
    readonly key: string | undefined,
    readonly ip: string,
  ) {
    super();
  }
}

class CompleteRegistration extends Command<
  Awaited<ReturnType<RegistrationService["complete"]>>
> {
  constructor(
    readonly key: string | undefined,
    readonly input: RegistrationComplete,
  ) {
    super();
  }
}

@CommandHandler(StartRegistration)
export class StartRegistrationHandler {
  constructor(private readonly service: RegistrationService) {}
  execute({ input, ip }: StartRegistration) {
    return this.service.start(input, ip);
  }
}

@CommandHandler(ResendRegistration)
export class ResendRegistrationHandler {
  constructor(private readonly service: RegistrationService) {}
  execute({ key, ip }: ResendRegistration) {
    return this.service.resend(key, ip);
  }
}

@CommandHandler(CompleteRegistration)
export class CompleteRegistrationHandler {
  constructor(private readonly service: RegistrationService) {}
  execute({ key, input }: CompleteRegistration) {
    return this.service.complete(key, input.code, input.password);
  }
}

@ApiTags("auth")
@Controller("auth")
@UseGuards(OptionalSessionGuard)
export class RegistrationController {
  constructor(
    private readonly commands: CommandBus,
    private readonly service: RegistrationService,
  ) {}

  @Post("registration/start")
  @HttpCode(202)
  @ApiBody({ type: RegistrationStartDto })
  async start(
    @Body() body: unknown,
    @Req() request: SessionRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    ensureSignedOut(request);
    try {
      const key = await this.commands.execute(
        new StartRegistration(
          validate(registrationStartInput, body),
          clientIp(request),
        ),
      );
      response.setHeader(
        "Set-Cookie",
        registrationCookie(key, config.secureCookie),
      );
      return { accepted: true };
    } catch (error) {
      if (error instanceof RegistrationRateLimit)
        response.setHeader("Retry-After", String(error.retryAfterSeconds));
      throw error;
    }
  }

  @Get("registration")
  status(@Req() request: SessionRequest) {
    if (request.user) return { pending: false, retryAfterSeconds: 0 };
    return this.service.status(registrationKey(request.headers.cookie));
  }

  @Delete("registration")
  @HttpCode(204)
  async cancel(
    @Req() request: SessionRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    await this.service.cancel(registrationKey(request.headers.cookie));
    response.setHeader(
      "Set-Cookie",
      registrationCookie("", config.secureCookie),
    );
  }

  @Post("registration/resend")
  @HttpCode(202)
  async resend(
    @Req() request: SessionRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    ensureSignedOut(request);
    const key = registrationKey(request.headers.cookie);
    try {
      await this.commands.execute(
        new ResendRegistration(key, clientIp(request)),
      );
      if (key)
        response.setHeader(
          "Set-Cookie",
          registrationCookie(key, config.secureCookie),
        );
      return { accepted: true };
    } catch (error) {
      if (error instanceof RegistrationRateLimit)
        response.setHeader("Retry-After", String(error.retryAfterSeconds));
      throw error;
    }
  }

  @Post("register")
  @ApiBody({ type: RegistrationCompleteDto })
  async register(
    @Body() body: unknown,
    @Req() request: SessionRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    ensureSignedOut(request);
    const result = await this.commands.execute(
      new CompleteRegistration(
        registrationKey(request.headers.cookie),
        validate(registrationCompleteInput, body),
      ),
    );
    response.setHeader("Set-Cookie", [
      sessionCookie(result.token, config.secureCookie),
      registrationCookie("", config.secureCookie),
    ]);
    return { user: result.user, next: result.next };
  }
}
