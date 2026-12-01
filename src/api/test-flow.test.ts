import { expect, test, vi } from "vitest";
import { createMockTestFlow } from "../mocks/test-flow";
import { DEMO_TEST_SLUG } from "../config/test-flow";
import { MOCK_CONSENT_VERSION } from "../config/auth";
import type { TestSubmission } from "../types/test-flow";

const input: TestSubmission = {
  slug: DEMO_TEST_SLUG, attemptId: "first", consent: true, consentVersion: MOCK_CONSENT_VERSION,
  reason: "expired", answers: [],
};

test("allowsEmptyExpiredAttempt and returnsSameCodeForRepeatedAttempt", async () => {
  const api = createMockTestFlow(null);
  await expect(api.getTest(DEMO_TEST_SLUG)).resolves.toMatchObject({ slug: DEMO_TEST_SLUG });
  await expect(api.getTest("missing")).resolves.toBeNull();
  const [receipt, repeat] = await Promise.all([api.submit(input), api.submit(input)]);
  expect(repeat).toEqual(receipt);
  expect(receipt.code).toMatch(/^R-[A-HJKMNP-Z2-9]{6}$/);
  expect(api.getReceipt()).toEqual(receipt);
  api.clearReceipt();
  expect(api.getReceipt()).toBeNull();
  await expect(api.findRespondent(receipt.code)).resolves.toMatchObject({ answers: [] });
  await expect(api.findRespondent("R-AAAAA")).resolves.toBeNull();
});

test("rejects unknown answers, outdated consent and incomplete manual attempts", async () => {
  const api = createMockTestFlow(null);
  await expect(api.submit({ ...input, consentVersion: "old" })).rejects.toMatchObject({ code: "CONSENT_VERSION_INVALID" });
  await expect(api.submit({ ...input, reason: "manual" })).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
  await expect(api.submit({
    ...input, answers: [{ blockId: "unknown", questionId: "unknown", type: "open", value: "Ответ" }],
  })).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
});

test("regenerates the respondent code after a collision", async () => {
  const generate = vi.fn().mockReturnValueOnce("R-AAAAAA").mockReturnValueOnce("R-AAAAAA").mockReturnValueOnce("R-BBBBBB");
  const api = createMockTestFlow(null, generate);
  await expect(api.submit(input)).resolves.toEqual({ code: "R-AAAAAA" });
  await expect(api.submit({ ...input, attemptId: "second" })).resolves.toEqual({ code: "R-BBBBBB" });
  expect(generate).toHaveBeenCalledTimes(3);
});
