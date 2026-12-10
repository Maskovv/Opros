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
import { ApiTags } from "@nestjs/swagger";
import type { Response } from "express";
import { apiError, validate } from "../../common/api-error";
import {
  OptionalSessionGuard,
  type SessionRequest,
} from "../../common/guards/session.guard";
import { config } from "../../config/app.config";
import { emailRequestIp, RegistrationRateLimit } from "./email-requests-quota";
import {
  recoveryCompleteInput,
  recoveryCookie,
  recoveryKey,
  recoveryStartInput,
  type RecoveryComplete,
  type RecoveryStart,
} from "./password-recovery-input";
import { PasswordRecoveryService } from "./password-recovery.service";

class StartRecovery extends Command<string> {
  constructor(
    readonly input: RecoveryStart,
    readonly ip: string,
  ) {
    super();
  }
}

class ResendRecovery extends Command<void> {
  constructor(
    readonly key: string | undefined,
    readonly ip: string,
  ) {
    super();
  }
}

class CompleteRecovery extends Command<void> {
  constructor(
    readonly key: string | undefined,
    readonly input: RecoveryComplete,
  ) {
    super();
  }
}

@CommandHandler(StartRecovery)
export class StartRecoveryHandler {
  constructor(private readonly service: PasswordRecoveryService) {}
  execute({ input, ip }: StartRecovery) {
    return this.service.start(input, ip);
  }
}

@CommandHandler(ResendRecovery)
export class ResendRecoveryHandler {
  constructor(private readonly service: PasswordRecoveryService) {}
  execute({ key, ip }: ResendRecovery) {
    return this.service.resend(key, ip);
  }
}

@CommandHandler(CompleteRecovery)
export class CompleteRecoveryHandler {
  constructor(private readonly service: PasswordRecoveryService) {}
  execute({ key, input }: CompleteRecovery) {
    return this.service.complete(key, input.code, input.password);
  }
}

function ensureSignedOut(request: SessionRequest) {
  if (request.user) throw apiError(409, "PASSWORD_RECOVERY_SESSION_ACTIVE");
}

function writeRetryAfter(error: unknown, response: Response) {
  if (error instanceof RegistrationRateLimit)
    response.setHeader("Retry-After", String(error.retryAfterSeconds));
}

@ApiTags("auth")
@Controller("auth/password-recovery")
@UseGuards(OptionalSessionGuard)
export class PasswordRecoveryController {
  constructor(
    private readonly commands: CommandBus,
    private readonly service: PasswordRecoveryService,
  ) {}

  @Post("start")
  @HttpCode(202)
  async start(
    @Body() body: unknown,
    @Req() request: SessionRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    ensureSignedOut(request);
    try {
      const key = await this.commands.execute(
        new StartRecovery(
          validate(recoveryStartInput, body),
          emailRequestIp(request),
        ),
      );
      response.setHeader(
        "Set-Cookie",
        recoveryCookie(key, config.secureCookie),
      );
      return { accepted: true };
    } catch (error) {
      writeRetryAfter(error, response);
      throw error;
    }
  }

  @Get()
  status(@Req() request: SessionRequest) {
    if (request.user) return { pending: false, retryAfterSeconds: 0 };
    return this.service.status(recoveryKey(request.headers.cookie));
  }

  @Post("resend")
  @HttpCode(202)
  async resend(
    @Req() request: SessionRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    ensureSignedOut(request);
    const key = recoveryKey(request.headers.cookie);
    try {
      await this.commands.execute(
        new ResendRecovery(key, emailRequestIp(request)),
      );
      if (key)
        response.setHeader(
          "Set-Cookie",
          recoveryCookie(key, config.secureCookie),
        );
      return { accepted: true };
    } catch (error) {
      writeRetryAfter(error, response);
      throw error;
    }
  }

  @Delete()
  @HttpCode(204)
  async cancel(
    @Req() request: SessionRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    await this.service.cancel(recoveryKey(request.headers.cookie));
    response.setHeader("Set-Cookie", recoveryCookie("", config.secureCookie));
  }

  @Post("complete")
  @HttpCode(204)
  async complete(
    @Body() body: unknown,
    @Req() request: SessionRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    ensureSignedOut(request);
    await this.commands.execute(
      new CompleteRecovery(
        recoveryKey(request.headers.cookie),
        validate(recoveryCompleteInput, body),
      ),
    );
    response.setHeader("Set-Cookie", recoveryCookie("", config.secureCookie));
  }
}
