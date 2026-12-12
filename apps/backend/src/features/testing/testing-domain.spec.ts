import assert from "node:assert/strict";
import { test } from "node:test";
import { parseGuestSubmission } from "./guest-testing-domain";
import {
  aggregateQuestion,
  assertSubmissionAnswers,
  assertSubmissionWords,
  cloudWordFrequencies,
  parseDraft,
  parseSubmission,
  wordFrequencies,
} from "./testing-domain";

void test("counts all valid dedicated cloud words across submissions and combines case variants", () => {
  assert.deepEqual(
    cloudWordFrequencies([
      ["Открытость", "Вдохновение", "Новаторство"],
      ["открытость", "Смелость", "взаимопомощь"],
    ]),
    [
      { word: "открытость", count: 2 },
      { word: "вдохновение", count: 1 },
      { word: "взаимопомощь", count: 1 },
      { word: "новаторство", count: 1 },
      { word: "смелость", count: 1 },
    ],
  );
});

void test("a historic response with repeated words contributes once per word", () => {
  assert.deepEqual(
    cloudWordFrequencies([["Огонь", "огонь", "Лёд"], ["ОГОНЬ"]]),
    [
      { word: "огонь", count: 2 },
      { word: "лёд", count: 1 },
    ],
  );
});

const blockId = "c2dc89cb-9fef-45ef-b284-f5107c904f8b";
const questionId = "c2dc89cb-9fef-45ef-b284-f5107c904f8c";
const options = [
  { id: "c2dc89cb-9fef-45ef-b284-f5107c904f8d", label: "Очно" },
  { id: "c2dc89cb-9fef-45ef-b284-f5107c904f8e", label: "Онлайн" },
  { id: "c2dc89cb-9fef-45ef-b284-f5107c904f8f", label: "Смешанно" },
];
const singleChoiceDraft = {
  title: "Формат встречи",
  durationMinutes: 3,
  showWordCloud: false,
  blocks: [
    {
      id: blockId,
      questions: [
        {
          id: questionId,
          type: "single_choice",
          text: "Как удобнее?",
          options,
        },
      ],
    },
  ],
};

const multiQuestion = {
  id: questionId,
  type: "multiple_choice",
  text: "Какие форматы подходят?",
  options,
};
const multiAnswer = {
  type: "multiple_choice",
  blockId,
  questionId,
  value: options.map(({ id }) => id),
};

void test("validates multiple-choice answers against the snapshot in both modes", () => {
  const accountPayload = {
    slug: blockId,
    runId: blockId,
    attemptId: questionId,
    consent: true,
    consentVersion: "test-v1",
    reason: "manual",
  };
  for (const participationMode of ["account", "guest"]) {
    const { blocks } = parseDraft({
      ...singleChoiceDraft,
      participationMode,
      blocks: [{ id: blockId, questions: [multiQuestion] }],
    });
    const parse = (answers: unknown[]) =>
      participationMode === "guest"
        ? parseGuestSubmission({ reason: "manual", answers }).answers
        : parseSubmission({ ...accountPayload, answers }).answers;
    assert.deepEqual(parse([multiAnswer])[0], multiAnswer);
    assert.doesNotThrow(() =>
      assertSubmissionAnswers(blocks, parse([multiAnswer]), "manual"),
    );
    assert.throws(() => parse([{ ...multiAnswer, value: [] }]));
    assert.throws(() =>
      parse([
        { ...multiAnswer, value: [options[0].id, options[0].id.toUpperCase()] },
      ]),
    );
    assert.throws(() =>
      assertSubmissionAnswers(
        blocks,
        parse([{ ...multiAnswer, value: [blockId] }]),
        "manual",
      ),
    );
    assert.throws(() => assertSubmissionAnswers(blocks, [], "manual"));
    assert.doesNotThrow(() => assertSubmissionAnswers(blocks, [], "expired"));
  }
});

void test("multiple-choice statistics count each participant once in the denominator", () => {
  const { blocks } = parseDraft({
    ...singleChoiceDraft,
    blocks: [{ id: blockId, questions: [multiQuestion] }],
  });
  const answer = { ...multiAnswer, type: "multiple_choice" as const };
  const [question] = blocks[0].questions;
  const result = aggregateQuestion(blockId, question, [
    [answer],
    [{ ...answer, value: [options[0].id] }],
    [],
  ]);
  assert.equal(result.skipped, 1);
  assert.deepEqual(
    result.categories.map(({ count, percent }) => [count, percent]),
    [
      [2, 100],
      [1, 50],
      [1, 50],
    ],
  );
  assert.deepEqual(
    aggregateQuestion(blockId, question, [[]]).categories.map(
      ({ percent }) => percent,
    ),
    [0, 0, 0],
  );
});

void test("keeps single-choice options in account and guest snapshots", () => {
  for (const participationMode of ["account", "guest"]) {
    assert.deepEqual(
      parseDraft({ ...singleChoiceDraft, participationMode }).blocks,
      singleChoiceDraft.blocks,
    );
  }
});

void test("counts single-choice votes and excluded skips", () => {
  const { blocks } = parseDraft(singleChoiceDraft);
  const answer = {
    type: "single_choice" as const,
    blockId,
    questionId,
    value: options[0].id,
  };
  const question = blocks[0].questions[0];
  const result = aggregateQuestion(blockId, question, [
    [answer],
    [answer],
    [{ ...answer, value: options[1].id }],
    [],
  ]);
  assert.equal(result.skipped, 1);
  assert.deepEqual(result.categories, [
    { key: options[0].id, label: "Очно", count: 2, percent: 67 },
    { key: options[1].id, label: "Онлайн", count: 1, percent: 33 },
    { key: options[2].id, label: "Смешанно", count: 0, percent: 0 },
  ]);
  assert.deepEqual(
    aggregateQuestion(blockId, question, [[]]).categories.map(
      ({ percent }) => percent,
    ),
    [0, 0, 0],
  );
});

void test("rejects a choice outside the question snapshot", () => {
  const { blocks } = parseDraft(singleChoiceDraft);
  const answer = {
    type: "single_choice" as const,
    blockId,
    questionId,
    value: options[0].id,
  };
  const parseAccount = (answers: unknown[]) =>
    parseSubmission({
      slug: blockId,
      runId: blockId,
      attemptId: questionId,
      consent: true,
      consentVersion: "test-v1",
      reason: "manual",
      answers,
    }).answers;
  const parseGuest = (answers: unknown[]) =>
    parseGuestSubmission({ reason: "manual", answers }).answers;
  for (const parse of [parseAccount, parseGuest]) {
    assert.doesNotThrow(() =>
      assertSubmissionAnswers(blocks, parse([answer]), "manual"),
    );
    assert.throws(() => parse([{ ...answer, value: [answer.value] }]));
    assert.throws(() =>
      assertSubmissionAnswers(
        blocks,
        parse([{ ...answer, value: questionId }]),
        "manual",
      ),
    );
    assert.throws(() =>
      assertSubmissionAnswers(blocks, parse([answer, answer]), "manual"),
    );
  }
  assert.throws(() => assertSubmissionAnswers(blocks, [], "manual"));
  assert.doesNotThrow(() => assertSubmissionAnswers(blocks, [], "expired"));
});
void test("guest drafts accept only closed questions and historical drafts default to accounts", () => {
  const closed = {
    title: "Опрос",
    durationMinutes: 5,
    showWordCloud: false,
    blocks: [
      {
        id: blockId,
        questions: [
          {
            id: questionId,
            type: "yes_no",
            text: "Готовы?",
            allowOther: false,
            allowExplanation: false,
          },
        ],
      },
    ],
  };
  assert.equal(parseDraft(closed).participationMode, "account");
  assert.equal(
    parseDraft({ ...closed, participationMode: "guest" }).participationMode,
    "guest",
  );
  assert.throws(() =>
    parseDraft({ ...closed, participationMode: "guest", showWordCloud: true }),
  );
  for (const flags of [{ allowOther: true }, { allowExplanation: true }]) {
    const [block] = closed.blocks;
    assert.throws(() =>
      parseDraft({
        ...closed,
        participationMode: "guest",
        blocks: [
          { ...block, questions: [{ ...block.questions[0], ...flags }] },
        ],
      }),
    );
  }
});
const draft = {
  title: "Отзыв",
  durationMinutes: 5,
  showWordCloud: true,
  blocks: [
    {
      id: blockId,
      questions: [
        { id: questionId, type: "rating", scale: 5, text: "Оцените встречу" },
      ],
    },
  ],
};

void test("accepts only whole test durations from one to fifteen minutes", () => {
  for (const durationMinutes of [1, 5, 10, 15]) {
    assert.equal(
      parseDraft({ ...draft, durationMinutes }).durationMinutes,
      durationMinutes,
    );
  }
  for (const durationMinutes of [0, 1.5, 16]) {
    assert.throws(() => parseDraft({ ...draft, durationMinutes }));
  }
});

void test("enforces draft limits and disallows duplicate question identifiers in one block", () => {
  assert.throws(() =>
    parseDraft({
      ...draft,
      blocks: [
        {
          ...draft.blocks[0],
          questions: Array.from(
            { length: 6 },
            () => draft.blocks[0].questions[0],
          ),
        },
      ],
    }),
  );
  assert.throws(() =>
    parseDraft({
      ...draft,
      blocks: [
        {
          ...draft.blocks[0],
          questions: [
            draft.blocks[0].questions[0],
            draft.blocks[0].questions[0],
          ],
        },
      ],
    }),
  );
  assert.equal(parseDraft(draft).durationMinutes, 5);
});

void test("manual submission requires an answer while expiry accepts a partial set", () => {
  const { blocks } = parseDraft(draft);
  assert.throws(() => assertSubmissionAnswers(blocks, [], "manual"));
  assert.doesNotThrow(() => assertSubmissionAnswers(blocks, [], "expired"));
  assert.throws(() =>
    assertSubmissionAnswers(
      blocks,
      [
        {
          blockId,
          questionId,
          type: "rating",
          value: 6,
        },
      ],
      "expired",
    ),
  );
});

void test("submission rejects duplicate answers before checking for prior receipt", () => {
  const answer = { blockId, questionId, type: "rating", value: 5 };
  assert.throws(() =>
    parseSubmission({
      slug: blockId,
      runId: blockId,
      attemptId: questionId,
      consent: true,
      consentVersion: "integration-v1",
      reason: "manual",
      answers: [answer, answer],
    }),
  );
});

void test("validates one to three words and counts the cloud as a final block", () => {
  const wordCloud = { prompt: "Опишите встречу одним словом" };
  const snapshot = parseDraft({ ...draft, wordCloud });
  assert.deepEqual(snapshot.wordCloud, wordCloud);
  assert.throws(() => parseDraft({ ...draft, wordCloud: { prompt: " " } }));
  const blocks = Array.from({ length: 10 }, (_, index) => ({
    ...draft.blocks[0],
    id: `c2dc89cb-9fef-45ef-b284-f5107c904f${String(index).padStart(2, "0")}`,
  }));
  assert.throws(() => parseDraft({ ...draft, blocks, wordCloud }));
  assert.doesNotThrow(() =>
    parseDraft({ ...draft, blocks: blocks.slice(1), wordCloud }),
  );
  const submission = {
    slug: blockId,
    runId: blockId,
    attemptId: questionId,
    consent: true,
    consentVersion: "integration-v1",
    reason: "host_finish",
    answers: [],
  };
  for (const words of [
    ["Практика"],
    ["Практика", "Примеры"],
    ["Практика", "Примеры", "Команда"],
  ]) {
    assert.deepEqual(parseSubmission({ ...submission, words }).words, words);
  }
  for (const words of [
    [],
    ["а", "б", "в", "г"],
    ["я".repeat(31)],
    ["два слова"],
    [" "],
    ["Огонь", " огонь "],
    ["По-новому", "по‑новому"],
  ]) {
    assert.throws(() => parseSubmission({ ...submission, words }));
  }
  assert.doesNotThrow(() =>
    assertSubmissionWords(snapshot, undefined, "host_finish"),
  );
  assert.throws(() => assertSubmissionWords(snapshot, undefined, "manual"));
  assert.throws(() =>
    assertSubmissionWords(parseDraft(draft), ["Практика"], "host_finish"),
  );
});

void test("aggregates answered versus skipped and resolves equal remainders in option order", () => {
  const { blocks } = parseDraft(draft);
  const result = aggregateQuestion(blockId, blocks[0].questions[0], [
    [{ blockId, questionId, type: "rating", value: 1 }],
    [{ blockId, questionId, type: "rating", value: 2 }],
    [{ blockId, questionId, type: "rating", value: 3 }],
    [{ blockId: "different-block", questionId, type: "rating", value: 3 }],
  ]);
  assert.equal(result.skipped, 1);
  assert.deepEqual(
    result.categories.map(({ percent }) => percent),
    [34, 33, 33, 0, 0],
  );
});

void test("word frequencies omit names, identifiers and words inside links and contacts", () => {
  assert.deepEqual(
    wordFrequencies([
      [
        {
          blockId,
          questionId,
          type: "open",
          value:
            "Встреча встреча Иванов @встреча встреча@пример.рф https://встреча.рф 12345",
        },
      ],
      [{ blockId, questionId, type: "open", value: "Встреча." }],
    ]),
    [{ word: "встреча", count: 3 }],
  );
});
