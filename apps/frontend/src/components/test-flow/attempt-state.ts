import type { TestSubmission } from "../../types/test-flow";

export function getRemainingSeconds(deadlineMs: number, nowMs: number): number {
  return Math.max(0, Math.ceil((deadlineMs - nowMs) / 1000));
}

export function createAttemptSubmission<T extends Pick<TestSubmission, "reason">>(submit: (input: T) => Promise<void>) {
  let snapshot: T | undefined;
  let request: Promise<void> | undefined;
  return (input: T) => {
    const payload = snapshot ??= structuredClone(input);
    if (request) return request;
    if (input.reason !== "manual") payload.reason = input.reason;
    return request = Promise.resolve().then(() => submit(payload)).catch((error: unknown) => {
      request = undefined;
      throw error;
    });
  };
}
