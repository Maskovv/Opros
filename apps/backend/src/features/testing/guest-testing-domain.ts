import { z } from "zod";
import { apiError } from "../../common/api-error";
import {
  HOST_FINISH_GRACE_SECONDS,
  MAX_TEST_ANSWERS,
  multipleChoiceValuesSchema,
} from "./testing-domain";

export const GUEST_RECEIPT_MS = 60 * 60 * 1000;
const MAX_GUEST_OPEN_ANSWER_LENGTH = 100;
const reference = { blockId: z.uuid(), questionId: z.uuid() };
const submission = z.strictObject({
  reason: z.enum(["manual", "expired", "host_finish"]),
  answers: z
    .array(
      z.discriminatedUnion("type", [
        z.strictObject({
          ...reference,
          type: z.literal("open"),
          value: z
            .string()
            .trim()
            .min(1)
            .max(MAX_GUEST_OPEN_ANSWER_LENGTH)
            .refine(
              (value) =>
                !value.includes("\0") && !/[\uD800-\uDFFF]/u.test(value),
            ),
        }),
        z.strictObject({
          ...reference,
          type: z.literal("single_choice"),
          value: z.uuid().transform((value) => value.toLowerCase()),
        }),
        z.strictObject({
          ...reference,
          type: z.literal("multiple_choice"),
          value: multipleChoiceValuesSchema,
        }),
        z.strictObject({
          ...reference,
          type: z.literal("yes_no"),
          value: z.enum(["yes", "no"]),
        }),
        z.strictObject({
          ...reference,
          type: z.literal("rating"),
          value: z.int().positive(),
        }),
      ]),
    )
    .max(MAX_TEST_ANSWERS),
});

export type GuestSubmission = z.infer<typeof submission>;

export function parseGuestSubmission(body: unknown): GuestSubmission {
  const parsed = submission.safeParse(body);
  if (!parsed.success) throw apiError(400, "VALIDATION_ERROR");
  return parsed.data;
}

export function assertGuestAttemptBody(body: unknown) {
  if (!z.strictObject({}).safeParse(body).success)
    throw apiError(400, "VALIDATION_ERROR");
}

export function guestSubmissionCloses(deadline: number, finishedAt?: number) {
  const grace = HOST_FINISH_GRACE_SECONDS * 1000;
  return finishedAt === undefined
    ? deadline + grace
    : Math.min(deadline, finishedAt + grace);
}

export function assertGuestTiming(
  received: number,
  deadline: number,
  reason: GuestSubmission["reason"],
  finishedAt?: number,
) {
  const matchingReason =
    finishedAt === undefined
      ? received < deadline
        ? reason === "manual"
        : reason === "expired"
      : reason !== "expired" &&
        (reason !== "host_finish" || received >= finishedAt);
  if (
    !matchingReason ||
    received >= guestSubmissionCloses(deadline, finishedAt)
  )
    throw apiError(409, "TEST_TIME_CONFLICT");
}
