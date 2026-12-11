import { Command, CommandHandler, Query, QueryHandler } from "@nestjs/cqrs";
import type { Submission, TestDraft } from "./testing-domain";
import { TestingService } from "./testing.service";
import { GuestTestingService } from "./guest-testing.service";
import type { GuestSubmission } from "./guest-testing-domain";

type TestMutation =
  | { kind: "create"; draft: TestDraft }
  | { kind: "update"; id: string; draft: TestDraft }
  | { kind: "start"; slug: string }
  | { kind: "finish"; slug: string; runId: string }
  | { kind: "begin"; runId: string; accountId: string; version: string }
  | { kind: "submit"; accountId: string; submission: Submission }
  | { kind: "begin-guest"; runId: string; token?: string }
  | {
      kind: "submit-guest";
      runId: string;
      token?: string;
      submission: GuestSubmission;
    };

export class TestingCommand extends Command<unknown> {
  constructor(readonly operation: TestMutation) {
    super();
  }
}

@CommandHandler(TestingCommand)
export class TestingCommandHandler {
  constructor(
    private readonly tests: TestingService,
    private readonly guests: GuestTestingService,
  ) {}

  execute({ operation }: TestingCommand) {
    switch (operation.kind) {
      case "create":
        return this.tests.createTest(operation.draft);
      case "update":
        return this.tests.updateTest(operation.id, operation.draft);
      case "start":
        return this.tests.startRun(operation.slug);
      case "finish":
        return this.tests.finishRun(operation.slug, operation.runId);
      case "begin":
        return this.tests.beginAttempt(
          operation.runId,
          operation.accountId,
          operation.version,
        );
      case "submit":
        return this.tests.submit(operation.accountId, operation.submission);
      case "begin-guest":
        return this.guests.beginAttempt(operation.runId, operation.token);
      case "submit-guest":
        return this.guests.submit(
          operation.runId,
          operation.token,
          operation.submission,
        );
    }
  }
}

type TestRead =
  | { kind: "list" }
  | { kind: "get"; id: string }
  | { kind: "public"; slug: string; after?: string }
  | { kind: "guest-run"; slug: string; after?: string }
  | { kind: "run"; slug: string; forHost: boolean }
  | { kind: "results"; id: string }
  | {
      kind: "guest-open-answers";
      id: string;
      runId: string;
      blockId: string;
      questionId: string;
      page: number;
      pageSize: number;
    }
  | { kind: "recent" }
  | { kind: "respondent"; code: string }
  | { kind: "dashboard"; accountId: string };

export class TestingQuery extends Query<unknown> {
  constructor(readonly operation: TestRead) {
    super();
  }
}

@QueryHandler(TestingQuery)
export class TestingQueryHandler {
  constructor(private readonly tests: TestingService) {}

  execute({ operation }: TestingQuery) {
    switch (operation.kind) {
      case "list":
        return this.tests.listTests();
      case "get":
        return this.tests.getTest(operation.id);
      case "public":
        return this.tests.getPublicTest(operation.slug, operation.after);
      case "guest-run":
        return this.tests.getGuestRun(operation.slug, operation.after);
      case "run":
        return this.tests.getRun(operation.slug, operation.forHost);
      case "results":
        return this.tests.results(operation.id);
      case "guest-open-answers":
        return this.tests.guestOpenAnswers(operation, operation);
      case "recent":
        return this.tests.recentRespondents();
      case "respondent":
        return this.tests.findRespondent(operation.code);
      case "dashboard":
        return this.tests.dashboard(operation.accountId);
    }
  }
}
