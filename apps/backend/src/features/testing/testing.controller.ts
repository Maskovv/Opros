import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
  Req,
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
import {
  parseConsent,
  parseDraft,
  parseRespondentCode,
  parseSubmission,
} from "./testing-domain";
import { TestingCommand, TestingQuery } from "./testing.handlers";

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
}

@ApiTags("tests")
@Controller("tests")
export class TestsController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  @Get(":slug")
  get(@Param("slug") slug: string) {
    return this.queries.execute(new TestingQuery({ kind: "public", slug }));
  }

  @Get(":slug/run")
  @ApiCookieAuth(SESSION_COOKIE)
  @UseGuards(SessionGuard)
  run(@Param("slug") slug: string) {
    return this.queries.execute(new TestingQuery({ kind: "run", slug }));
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
