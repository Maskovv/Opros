import type { z } from "zod";
import type { CHART_KINDS } from "../config/results";
import type { questionResultSchema, testResultsSchema, wordFrequencySchema } from "../schemas/results";

export type QuestionResult = z.infer<typeof questionResultSchema>;
export type TestResults = z.infer<typeof testResultsSchema>;
export type FinishedResults = Extract<TestResults, { status: "finished" }>;
export type WordFrequency = z.infer<typeof wordFrequencySchema>;
export type ChartKind = (typeof CHART_KINDS)[number];
