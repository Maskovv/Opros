import type { z } from "zod";
import type { testAnswerSchema, testSubmissionSchema } from "../schemas/test-flow";
import type { TestBlock, TestDraft } from "./test-builder";

export interface PublicTest extends Pick<TestDraft, "title" | "durationMinutes"> {
  slug: string;
  blocks: TestBlock[];
}

export type TestAnswer = z.infer<typeof testAnswerSchema>;
export type TestSubmission = z.infer<typeof testSubmissionSchema>;
export type TestReceipt = { code: string };
export type RespondentResult = TestReceipt & { test: PublicTest; answers: TestAnswer[] };

export interface TestFlowApi {
  getTest(slug: string): Promise<PublicTest | null>;
  submit(input: TestSubmission): Promise<TestReceipt>;
  getReceipt(): TestReceipt | null;
  clearReceipt(): void;
  findRespondent(code: string): Promise<RespondentResult | null>;
}
