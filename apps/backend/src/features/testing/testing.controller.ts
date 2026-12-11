import {
  Body,
  Controller,
  Get,
  Header,
  Headers,
  HttpCode,
  Param,
  Post,
  Put,
  Query,
  Req,
  Res,
  UseGuards,
} from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";
import { ApiCookieAuth, ApiTags } from "@nestjs/swagger";
import {
  AdminGuard,
  SessionGuard,
  type SessionRequest,
} from "../../common/guards/session.guard";
import { SESSION_COOKIE } from "../auth/auth-input";
import type { Response } from "express";
import { config } from "../../config/app.config";
import { validate } from "../../common/api-error";
import { questionListInput } from "../questions/questions-input";
import { guestCookie, guestToken } from "./guest-testing-cookie";
import {
  assertGuestAttemptBody,
  parseGuestSubmission,
} from "./guest-testing-domain";
import type { GuestTestingService } from "./guest-testing.service";
import { presentRun } from "./testing.service";
import {
  parseConsent,
  parseDraft,
  parseRespondentCode,
  parseSubmission,
} from "./testing-domain";
import { TestingCommand, TestingQuery } from "./testing.handlers";

const openAnswersPage = questionListInput
  .pick({ page: true, pageSize: true })
  .strict();

@ApiTags("admin tests")
@ApiCookieAuth(SESSION_COOKIE)
@UseGuards(AdminGuard)
@Controller("admin/tests")
export class AdminTestsController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  @Get()
  list() {
    return this.queries.execute(new TestingQuery({ kind: "list" }));
  }

  @Post()
  create(@Body() body: unknown) {
    return this.commands.execute(
      new TestingCommand({ kind: "create", draft: parseDraft(body) }),
    );
  }

  @Get(":id")
  get(@Param("id") id: string) {
    return this.queries.execute(new TestingQuery({ kind: "get", id }));
  }

  @Put(":id")
  update(@Param("id") id: string, @Body() body: unknown) {
    return this.commands.execute(
      new TestingCommand({ kind: "update", id, draft: parseDraft(body) }),
    );
  }

  @Post(":slug/runs")
  start(@Param("slug") slug: string) {
    return this.commands.execute(new TestingCommand({ kind: "start", slug }));
  }

  @Post(":slug/runs/:runId/finish")
  @HttpCode(200)
  finish(@Param("slug") slug: string, @Param("runId") runId: string) {
    return this.commands.execute(
      new TestingCommand({ kind: "finish", slug, runId }),
    );
  }

  @Get(":id/results")
  results(@Param("id") id: string) {
    return this.queries.execute(new TestingQuery({ kind: "results", id }));
  }

  @Get(":id/runs/:runId/blocks/:blockId/questions/:questionId/open-answers")
  @Header("Cache-Control", "no-store")
  guestOpenAnswers(
    @Param("id") id: string,
    @Param("runId") runId: string,
    @Param("blockId") blockId: string,
    @Param("questionId") questionId: string,
    @Query() query: unknown,
  ) {
    return this.queries.execute(
      new TestingQuery({
        kind: "guest-open-answers",
        id,
        runId,
        blockId,
        questionId,
        ...validate(openAnswersPage, query),
      }),
    );
  }
}

@ApiTags("tests")
@Controller("tests")
export class TestsController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  @Get(":slug")
  get(@Param("slug") slug: string, @Query("after") after?: string) {
    return this.queries.execute(
      new TestingQuery({ kind: "public", slug, after }),
    );
  }

  @Get(":slug/guest/run")
  @Header("Cache-Control", "no-store")
  guestRun(@Param("slug") slug: string, @Query("after") after?: string) {
    return this.queries.execute(
      new TestingQuery({ kind: "guest-run", slug, after }),
    );
  }

  @Post("guest/runs/:runId/attempt")
  @Header("Cache-Control", "no-store")
  async beginGuest(
    @Param("runId") runId: string,
    @Headers("cookie") cookie: string | undefined,
    @Body() body: unknown,
    @Res({ passthrough: true }) response: Response,
  ) {
    assertGuestAttemptBody(body);
    const result = await this.commands.execute<
      TestingCommand,
      Awaited<ReturnType<GuestTestingService["beginAttempt"]>>
    >(
      new TestingCommand({
        kind: "begin-guest",
        runId,
        token: guestToken(cookie),
      }),
    );
    if (result.status === "submitted") return result;
    response.setHeader(
      "Set-Cookie",
      guestCookie(runId, result.token, result.expiresAt, config.secureCookie),
    );
    return { status: result.status, run: presentRun(result.run, true) };
  }

  @Post("guest/runs/:runId/submission")
  @Header("Cache-Control", "no-store")
  @HttpCode(204)
  submitGuest(
    @Param("runId") runId: string,
    @Headers("cookie") cookie: string | undefined,
    @Body() body: unknown,
  ) {
    return this.commands.execute(
      new TestingCommand({
        kind: "submit-guest",
        runId,
        token: guestToken(cookie),
        submission: parseGuestSubmission(body),
      }),
    );
  }

  @Get(":slug/run")
  @ApiCookieAuth(SESSION_COOKIE)
  @UseGuards(SessionGuard)
  run(@Param("slug") slug: string, @Req() request: SessionRequest) {
    return this.queries.execute(
      new TestingQuery({
        kind: "run",
        slug,
        forHost: request.user.role === "admin",
      }),
    );
  }

  @Post("runs/:runId/attempts")
  @ApiCookieAuth(SESSION_COOKIE)
  @UseGuards(SessionGuard)
  begin(
    @Param("runId") runId: string,
    @Req() request: SessionRequest,
    @Body() body: unknown,
  ) {
    return this.commands.execute(
      new TestingCommand({
        kind: "begin",
        runId,
        accountId: request.user.id,
        version: parseConsent(body),
      }),
    );
  }

  @Post("submissions")
  @ApiCookieAuth(SESSION_COOKIE)
  @UseGuards(SessionGuard)
  @HttpCode(204)
  submit(@Req() request: SessionRequest, @Body() body: unknown) {
    return this.commands.execute(
      new TestingCommand({
        kind: "submit",
        accountId: request.user.id,
        submission: parseSubmission(body),
      }),
    );
  }
}

@ApiTags("admin respondents")
@ApiCookieAuth(SESSION_COOKIE)
@UseGuards(AdminGuard)
@Controller("admin/respondents")
export class RespondentsController {
  constructor(private readonly queries: QueryBus) {}

  @Get()
  list() {
    return this.queries.execute(new TestingQuery({ kind: "recent" }));
  }

  @Post("search")
  @HttpCode(200)
  search(@Body() body: unknown) {
    return this.queries.execute(
      new TestingQuery({ kind: "respondent", code: parseRespondentCode(body) }),
    );
  }
}

@ApiTags("dashboard")
@ApiCookieAuth(SESSION_COOKIE)
@UseGuards(SessionGuard)
@Controller("me")
export class DashboardController {
  constructor(private readonly queries: QueryBus) {}

  @Get("dashboard")
  get(@Req() request: SessionRequest) {
    return this.queries.execute(
      new TestingQuery({ kind: "dashboard", accountId: request.user.id }),
    );
  }
}
