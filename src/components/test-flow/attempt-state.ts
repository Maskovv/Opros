import type { TestReceipt, TestSubmission } from "../../types/test-flow";

export function getRemainingSeconds(deadlineMs: number, nowMs: number): number {
  return Math.max(0, Math.ceil((deadlineMs - nowMs) / 1000));
}

export function createAttemptSubmission(submit: (input: TestSubmission) => Promise<TestReceipt>) {
  let snapshot: TestSubmission | undefined;
  let request: Promise<TestReceipt> | undefined;
  return (input: TestSubmission) => {
    const payload = snapshot ??= structuredClone(input);
    return request ??= Promise.resolve().then(() => submit(payload)).catch((error: unknown) => {
      request = undefined;
      throw error;
    });
  };
}
