import { z } from "zod";
import { apiError, validate } from "../../common/api-error";
import {
  MAX_CHOICE_OPTIONS,
  singleChoiceOptionsSchema,
} from "../questions/questions-input";

const MAX_BLOCKS = 10;
const MAX_QUESTIONS_IN_BLOCK = 5;
export const MAX_TEST_ANSWERS = MAX_BLOCKS * MAX_QUESTIONS_IN_BLOCK;
const MIN_DURATION_MINUTES = 1;
const MAX_DURATION_MINUTES = 15;
const MAX_CLOUD_WORDS = 3;
const MAX_CLOUD_WORD_LENGTH = 30;
const RATING_SCALE_VALUES = [5, 10] as const;
export const HOST_FINISH_GRACE_SECONDS = 10;
export const RESPONDENT_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const RESPONDENT_CODE_LENGTH = 6;
export const RESPONDENT_CODE_PREFIX = "R-";
export const respondentCodePattern = new RegExp(
  "^" +
    RESPONDENT_CODE_PREFIX +
    "[" +
    RESPONDENT_CODE_ALPHABET +
    "]{" +
    RESPONDENT_CODE_LENGTH +
    "}$",
  "u",
);
export const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;

const id = z.uuid().transform((value) => value.toLowerCase());
const nonBlank = z
  .string()
  .regex(/\S/u)
  .refine((value) => !value.includes("\0"));
const text = nonBlank.transform((value) => value.trim());
const questionKey = { id, text: nonBlank };
const questionSchema = z.discriminatedUnion("type", [
  z.strictObject({ ...questionKey, type: z.literal("open") }),
  z.strictObject({
    ...questionKey,
    type: z.literal("single_choice"),
    options: singleChoiceOptionsSchema,
  }),
  z.strictObject({
    ...questionKey,
    type: z.literal("multiple_choice"),
    options: singleChoiceOptionsSchema,
  }),
  z.strictObject({
    ...questionKey,
    type: z.literal("rating"),
    scale: z.literal(RATING_SCALE_VALUES),
  }),
  z.strictObject({
    ...questionKey,
    type: z.literal("yes_no"),
    allowExplanation: z.boolean(),
    allowOther: z.boolean(),
  }),
]);

function uniqueIds(items: { id: string }[]) {
  return new Set(items.map((item) => item.id)).size === items.length;
}

const blockSchema = z.strictObject({
  id,
  questions: z
    .array(questionSchema)
    .min(1)
    .max(MAX_QUESTIONS_IN_BLOCK)
    .refine(uniqueIds),
});
const draftSchema = z
  .strictObject({
    title: text,
    durationMinutes: z
      .int()
      .min(MIN_DURATION_MINUTES)
      .max(MAX_DURATION_MINUTES),
    showWordCloud: z.boolean(),
    participationMode: z.enum(["account", "guest"]).default("account"),
    wordCloud: z.strictObject({ prompt: text }).optional(),
    blocks: z.array(blockSchema).min(1).max(MAX_BLOCKS).refine(uniqueIds),
  })
  .refine(
    ({ blocks, showWordCloud, wordCloud }) =>
      !wordCloud || (showWordCloud && blocks.length < MAX_BLOCKS),
  )
  .refine(
    ({ participationMode, showWordCloud, blocks }) =>
      participationMode !== "guest" ||
      (!showWordCloud &&
        blocks.every(({ questions }) =>
          questions.every(
            (question) =>
              question.type === "rating" ||
              question.type === "single_choice" ||
              question.type === "multiple_choice" ||
              question.type === "open" ||
              (question.type === "yes_no" &&
                !question.allowOther &&
                !question.allowExplanation),
          ),
        )),
  );

export type Question = z.infer<typeof questionSchema>;
export type TestBlock = z.infer<typeof blockSchema>;
export type TestDraft = z.input<typeof draftSchema>;
export type SavedTest = TestDraft & { id: string };
export type PublicTest = Omit<TestDraft, "showWordCloud"> & { slug: string };
export type TestRun = {
  id: string;
  slug: string;
  startedAtMs: number;
  deadlineMs: number;
  finishRequestedAtMs?: number;
  submissionClosesAtMs?: number;
  test: PublicTest;
  showWordCloud: boolean;
};

const answerKey = { blockId: id, questionId: id };
export const multipleChoiceValuesSchema = z
  .array(id)
  .min(1)
  .max(MAX_CHOICE_OPTIONS)
  .refine((values) => new Set(values).size === values.length)
  .transform((values) => values.toSorted());

const answerSchema = z
  .discriminatedUnion("type", [
    z.strictObject({ ...answerKey, type: z.literal("open"), value: text }),
    z.strictObject({
      ...answerKey,
      type: z.literal("single_choice"),
      value: id,
    }),
    z.strictObject({
      ...answerKey,
      type: z.literal("multiple_choice"),
      value: multipleChoiceValuesSchema,
    }),
    z.strictObject({
      ...answerKey,
      type: z.literal("rating"),
      value: z
        .int()
        .min(1)
        .max(Math.max(...RATING_SCALE_VALUES)),
    }),
    z.strictObject({
      ...answerKey,
      type: z.literal("yes_no"),
      value: z.enum(["yes", "no", "other"]),
      explanation: text.optional(),
      other: text.optional(),
    }),
  ])
  .refine(
    (answer) =>
      answer.type !== "yes_no" ||
      (answer.value === "other") === Boolean(answer.other),
  );

const consentSchema = z.strictObject({
  consent: z.literal(true),
  consentVersion: nonBlank,
});
function questionReference(blockId: string, questionId: string) {
  return `${blockId}/${questionId}`;
}

function normalizeCloudWord(word: string) {
  return word.trim().normalize("NFC").toLowerCase().replaceAll("‑", "-");
}

const submissionSchema = consentSchema.extend({
  slug: id,
  runId: id,
  attemptId: id,
  reason: z.enum(["manual", "expired", "host_finish"]),
  words: z
    .array(
      z
        .string()
        .trim()
        .max(MAX_CLOUD_WORD_LENGTH)
        .regex(/^\p{L}+(?:[-‑]\p{L}+)*$/u),
    )
    .min(1)
    .max(MAX_CLOUD_WORDS)
    .refine(
      (words) => new Set(words.map(normalizeCloudWord)).size === words.length,
    )
    .optional(),
  answers: z
    .array(answerSchema)
    .max(MAX_BLOCKS * MAX_QUESTIONS_IN_BLOCK)
    .refine(
      (answers) =>
        new Set(
          answers.map(({ blockId, questionId }) =>
            questionReference(blockId, questionId),
          ),
        ).size === answers.length,
    ),
});
const respondentSearchSchema = z.strictObject({ code: text });

export type TestAnswer = z.infer<typeof answerSchema>;
export type Submission = z.infer<typeof submissionSchema>;

export function parseDraft(input: unknown) {
  return validate(draftSchema, input);
}

export function parseConsent(input: unknown) {
  return validate(consentSchema, input).consentVersion;
}

export function parseSubmission(input: unknown) {
  return validate(submissionSchema, input);
}

export function parseRespondentCode(input: unknown) {
  return validate(respondentSearchSchema, input).code;
}

function validAnswer(question: Question, answer: TestAnswer) {
  if (question.type !== answer.type) return false;
  if (question.type === "rating" && answer.type === "rating")
    return answer.value <= question.scale;
  if (question.type === "single_choice" && answer.type === "single_choice")
    return question.options.some(({ id }) => id === answer.value);
  if (question.type === "multiple_choice" && answer.type === "multiple_choice")
    return answer.value.every((value) =>
      question.options.some(({ id }) => id === value),
    );
  if (question.type === "yes_no" && answer.type === "yes_no") {
    return (
      (answer.value !== "other" || question.allowOther) &&
      (!answer.explanation || question.allowExplanation)
    );
  }
  return true;
}

export function assertSubmissionAnswers(
  blocks: TestBlock[],
  answers: TestAnswer[],
  reason: Submission["reason"],
) {
  const questions = new Map<string, Question>(
    blocks.flatMap((block) =>
      block.questions.map(
        (question) =>
          [questionReference(block.id, question.id), question] as const,
      ),
    ),
  );
  for (const answer of answers) {
    const key = questionReference(answer.blockId, answer.questionId);
    const question = questions.get(key);
    if (!question || !validAnswer(question, answer))
      throw apiError(400, "VALIDATION_ERROR");
    questions.delete(key);
  }
  if (reason === "manual" && questions.size)
    throw apiError(400, "VALIDATION_ERROR");
}

export function assertSubmissionWords(
  snapshot: TestDraft,
  words: Submission["words"],
  reason: Submission["reason"],
) {
  if (
    (!snapshot.wordCloud && words) ||
    (snapshot.wordCloud && reason === "manual" && !words)
  ) {
    throw apiError(400, "VALIDATION_ERROR", { words: "INVALID" });
  }
}

function distribution(counts: number[]) {
  const total = counts.reduce((sum, count) => sum + count, 0);
  if (!total) return counts.map(() => 0);
  const percents = counts.map((count) => Math.floor((count * 100) / total));
  const order = counts
    .map((count, index) => ({ index, remainder: (count * 100) % total }))
    .sort((a, b) => b.remainder - a.remainder || a.index - b.index);
  const remaining = 100 - percents.reduce((sum, percent) => sum + percent, 0);
  for (const { index } of order.slice(0, remaining)) percents[index]++;
  return percents;
}

export function questionCategoryKeys(question: Question): string[] {
  switch (question.type) {
    case "open":
      return ["answered", "skipped"];
    case "rating":
      return Array.from({ length: question.scale }, (_, index) =>
        String(index + 1),
      );
    case "single_choice":
    case "multiple_choice":
      return question.options.map(({ id }) => id);
    case "yes_no":
      return question.allowOther ? ["yes", "no", "other"] : ["yes", "no"];
  }
}

export function answerCategoryKeys(answer: TestAnswer): string[] {
  if (answer.type === "multiple_choice") return answer.value;
  return [answer.type === "open" ? "answered" : String(answer.value)];
}

export function aggregateQuestion(
  blockId: string,
  question: Question,
  submissions: TestAnswer[][],
) {
  const { id, type } = question;
  const keys = questionCategoryKeys(question);
  const counts = keys.map(() => 0);
  let skipped = 0;
  for (const answers of submissions) {
    const answer = answers.find(
      (item) => item.blockId === blockId && item.questionId === id,
    );
    if (answer && validAnswer(question, answer)) {
      for (const key of answerCategoryKeys(answer)) counts[keys.indexOf(key)]++;
    } else {
      skipped++;
    }
  }
  if (type === "open") counts[1] = skipped;
  return presentQuestionTotals(
    question,
    keys,
    counts,
    skipped,
    submissions.length - skipped,
  );
}

export function presentQuestionTotals(
  question: Question,
  keys: string[],
  counts: number[],
  skipped: number,
  answered: number,
) {
  const { id, text, type } = question;
  const percents =
    type === "multiple_choice"
      ? counts.map((count) =>
          answered ? Math.round((count * 100) / answered) : 0,
        )
      : distribution(counts);
  if (
    question.type === "single_choice" ||
    question.type === "multiple_choice"
  ) {
    return {
      id,
      text,
      type: question.type,
      skipped,
      categories: question.options.map(({ id: key, label }, index) => ({
        key,
        label,
        count: counts[index],
        percent: percents[index],
      })),
    };
  }
  const categories = keys.map((key, index) => ({
    key,
    count: counts[index],
    percent: percents[index],
  }));
  const result = { id, text, type, skipped, categories };
  return type === "rating" ? { ...result, scale: question.scale } : result;
}

// Only vocabulary suitable for display is eligible for the projector.
const feedbackWords = new Set([
  "атмосфера",
  "ведущий",
  "ведущая",
  "весело",
  "впечатление",
  "встреча",
  "встречи",
  "выступление",
  "дискуссия",
  "доклад",
  "задание",
  "интересно",
  "команда",
  "комфортно",
  "лекция",
  "материалы",
  "мероприятие",
  "музыка",
  "неудобно",
  "общение",
  "обсуждение",
  "организация",
  "отлично",
  "понравилось",
  "понятно",
  "полезно",
  "практика",
  "презентация",
  "пример",
  "примеры",
  "программа",
  "регистрация",
  "скучно",
  "сложно",
  "спасибо",
  "супер",
  "тема",
  "тест",
  "удобно",
  "упражнение",
  "формат",
  "хорошо",
]);

export function wordFrequencies(submissions: TestAnswer[][]) {
  const eligible: string[] = [];
  for (const answers of submissions) {
    for (const answer of answers) {
      const fragments =
        answer.type === "open"
          ? [answer.value]
          : answer.type === "yes_no"
            ? [answer.explanation, answer.other]
            : [];
      for (const fragment of fragments) {
        const tokens =
          fragment?.normalize("NFKC").toLowerCase().split(/\s+/u) ?? [];
        for (const token of tokens) {
          if (/[@/\\\d]|\p{L}\.\p{L}/u.test(token)) continue;
          eligible.push(...(token.match(/[а-яё]+/gu) ?? []));
        }
      }
    }
  }
  return countWords(eligible.filter((word) => feedbackWords.has(word)));
}

export function cloudWordFrequencies(submissions: string[][]) {
  return countWords(
    submissions.flatMap((words) =>
      Array.from(new Set(words.map(normalizeCloudWord))),
    ),
  );
}

function countWords(words: string[]) {
  const frequencies = new Map<string, number>();
  for (const word of words) {
    frequencies.set(word, (frequencies.get(word) ?? 0) + 1);
  }
  return Array.from(frequencies, ([word, count]) => ({ word, count })).sort(
    (a, b) => b.count - a.count || a.word.localeCompare(b.word, "ru"),
  );
}
