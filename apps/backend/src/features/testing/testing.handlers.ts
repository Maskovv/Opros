import { Command, CommandHandler, Query, QueryHandler } from "@nestjs/cqrs";
import type { Submission, TestDraft } from "./testing-domain";
import { TestingService } from "./testing.service";

type TestMutation =
  | { kind: "create"; draft: TestDraft }
  | { kind: "update"; id: string; draft: TestDraft }
  | { kind: "start"; slug: string }
  | { kind: "finish"; slug: string; runId: string }
  | { kind: "begin"; runId: string; accountId: string; version: string }
  | { kind: "submit"; accountId: string; submission: Submission };

export class TestingCommand extends Command<unknown> {
  constructor(readonly operation: TestMutation) {
    super();
  }
}

@CommandHandler(TestingCommand)
export class TestingCommandHandler {
  constructor(private readonly tests: TestingService) {}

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
    }
  }
}

type TestRead =
  | { kind: "list" }
  | { kind: "get"; id: string }
  | { kind: "public"; slug: string }
  | { kind: "run"; slug: string }
  | { kind: "results"; id: string }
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
        return this.tests.getPublicTest(operation.slug);
      case "run":
        return this.tests.getRun(operation.slug);
      case "results":
        return this.tests.results(operation.id);
      case "recent":
        return this.tests.recentRespondents();
      case "respondent":
        return this.tests.findRespondent(operation.code);
      case "dashboard":
        return this.tests.dashboard(operation.accountId);
    }
  }
}
