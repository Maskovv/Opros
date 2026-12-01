import { expect, test, vi } from "vitest";
import type { TestSubmission } from "../../types/test-flow";
import { createAttemptSubmission, getRemainingSeconds } from "./attempt-state";

test("calculatesRemainingTimeFromDeadline", () => {
  expect(getRemainingSeconds(5000, 0)).toBe(5);
  expect(getRemainingSeconds(5000, 4999)).toBe(1);
  expect(getRemainingSeconds(5000, 5000)).toBe(0);
  expect(getRemainingSeconds(5000, 16000)).toBe(0);
});

test("retriesFrozenSubmissionWithoutDuplicate", async () => {
  const payload: TestSubmission = {
    slug: "demo", attemptId: "attempt", consent: true, consentVersion: "mock-v1", reason: "manual", answers: [],
  };
  const mock = vi.fn()
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce({ code: "R-AAAAAA" });
  const send = createAttemptSubmission(mock);
  const manual = send(payload);
  expect(send({ ...payload, reason: "expired" })).toBe(manual);
  await expect(manual).rejects.toThrow("offline");
  payload.answers.push({ blockId: "block", questionId: "question", type: "open", value: "Ответ" });
  await expect(send({ ...payload, reason: "expired" })).resolves.toEqual({ code: "R-AAAAAA" });
  expect(mock).toHaveBeenLastCalledWith({ ...payload, answers: [] });
  await expect(send(payload)).resolves.toEqual({ code: "R-AAAAAA" });
  expect(mock).toHaveBeenCalledTimes(2);
});
