import type { TestRunClock, TestSubmission } from "../../types/test-flow";

export function readClientClock() {
  return { wallTimeMs: Date.now(), elapsedMs: performance.now() };
}

export function currentTestTime(clock: TestRunClock | undefined, client = readClientClock()): number {
  return clock ? clock.serverTimeMs + Math.max(0, client.elapsedMs - clock.receivedAtMs) : client.wallTimeMs;
}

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
