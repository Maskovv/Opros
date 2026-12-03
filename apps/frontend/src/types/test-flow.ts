import type { z } from "zod";
import type { respondentResultSchema, testAnswerSchema, testSubmissionSchema } from "../schemas/test-flow";
import type { TestBlock, TestDraft } from "./test-builder";
import type { TestResults } from "./results";

export interface PublicTest extends Pick<TestDraft, "title" | "durationMinutes"> {
  slug: string;
  blocks: TestBlock[];
  wordCloud?: { prompt: string };
}

export type TestAnswer = z.infer<typeof testAnswerSchema>;
export type TestSubmission = z.infer<typeof testSubmissionSchema>;
export type RespondentResult = { code: string; test: PublicTest; answers: TestAnswer[] };
export type RespondentProfile = z.infer<typeof respondentResultSchema>;
export type TestRun = {
  id: string; slug: string; startedAtMs: number; deadlineMs: number; test: PublicTest; showWordCloud: boolean;
  finishRequestedAtMs?: number;
  submissionClosesAtMs?: number;
};
export type TestAttempt = { id: string; run: TestRun };
export type RecentRespondent = { runId: string | null; testTitle: string; code: string };

export interface TestFlowApi {
  getTest(slug: string): Promise<PublicTest | null>;
  getRun(slug: string): Promise<TestRun | null>;
  getResults(testId: string): Promise<TestResults | null>;
  startRun(slug: string): Promise<TestRun>;
  finishRun(slug: string, runId: string): Promise<TestRun>;
  beginAttempt(runId: string, consent: true, consentVersion: string): Promise<TestAttempt>;
  submit(input: TestSubmission): Promise<void>;
  hasReceipt(): boolean;
  clearReceipt(): void;
  findRespondent(code: string): Promise<RespondentResult | RespondentProfile | null>;
  listRecentRespondentCodes(): Promise<RecentRespondent[]>;
}
