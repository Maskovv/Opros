import type { z } from "zod";
import type { guestOpenAnswersSchema } from "../schemas/results";
import type { guestRunSchema, guestSubmissionSchema, respondentResultSchema, testAnswerSchema, testSubmissionSchema } from "../schemas/test-flow";
import type { TestBlock, TestDraft } from "./test-builder";
import type { TestResults } from "./results";

export interface PublicTest extends Pick<TestDraft, "title" | "durationMinutes" | "participationMode"> {
  slug: string;
  blocks: TestBlock[];
  wordCloud?: { prompt: string };
}

export type TestAnswer = z.infer<typeof testAnswerSchema>;
export type TestSubmission = z.infer<typeof testSubmissionSchema>;
export type RespondentResult = { code: string; test: PublicTest; answers: TestAnswer[] };
export type RespondentProfile = z.infer<typeof respondentResultSchema>;
export type TestRunClock = { serverTimeMs: number; receivedAtMs: number };
export type TestRun = {
  id: string; slug: string; startedAtMs: number; deadlineMs: number; test: PublicTest; showWordCloud: boolean;
  finishRequestedAtMs?: number;
  submissionClosesAtMs?: number;
  clock?: TestRunClock;
};
export type TestAttempt = { id: string; run: TestRun };
export type GuestRun = z.infer<typeof guestRunSchema> & { clock?: TestRunClock };
export type GuestAttempt = { status: "ready"; run: TestRun } | { status: "submitted" };
export type GuestSubmission = z.infer<typeof guestSubmissionSchema>;
export type RecentRespondent = { runId: string | null; testTitle: string; code: string };
export type GuestOpenAnswersQuery = { id: string; runId: string; blockId: string; questionId: string; page: number };
export type GuestOpenAnswers = z.infer<typeof guestOpenAnswersSchema>;

export interface TestFlowApi {
  getTest(slug: string, after?: string): Promise<PublicTest | null>;
  getGuestRun(slug: string, after?: string): Promise<GuestRun>;
  beginGuestAttempt(runId: string): Promise<GuestAttempt>;
  submitGuest(runId: string, input: GuestSubmission): Promise<void>;
  hasGuestReceipt(): boolean;
  getRun(slug: string): Promise<TestRun | null>;
  getResults(testId: string): Promise<TestResults | null>;
  getGuestOpenAnswers(query: GuestOpenAnswersQuery): Promise<GuestOpenAnswers>;
  startRun(slug: string): Promise<TestRun>;
  finishRun(slug: string, runId: string): Promise<TestRun>;
  beginAttempt(runId: string, consent: true, consentVersion: string): Promise<TestAttempt>;
  submit(input: TestSubmission): Promise<void>;
  hasReceipt(): boolean;
  clearReceipt(): void;
  findRespondent(code: string): Promise<RespondentResult | RespondentProfile | null>;
  listRecentRespondentCodes(): Promise<RecentRespondent[]>;
}
