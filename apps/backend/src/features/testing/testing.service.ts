import { randomInt, randomUUID } from "node:crypto";
import { Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { apiError } from "../../common/api-error";
import { config } from "../../config/app.config";
import { PrismaService } from "../../infrastructure/prisma/prisma.service";
import {
  aggregateQuestion,
  assertSubmissionAnswers,
  assertSubmissionWords,
  cloudWordFrequencies,
  HOST_FINISH_GRACE_SECONDS,
  RESPONDENT_CODE_ALPHABET,
  RESPONDENT_CODE_LENGTH,
  RESPONDENT_CODE_PREFIX,
  respondentCodePattern,
  parseDraft,
  presentQuestionTotals,
  questionCategoryKeys,
  uuidPattern,
  wordFrequencies,
} from "./testing-domain";
import {
  GUEST_RECEIPT_MS,
  guestSubmissionCloses,
} from "./guest-testing-domain";
import type {
  PublicTest,
  SavedTest,
  Submission,
  TestAnswer,
  TestDraft,
  TestRun,
} from "./testing-domain";

type TestRow = { id: string; draft: TestDraft };
type RunRow = {
  id: string;
  test_id: string;
  snapshot: TestDraft;
  started_at: Date;
  deadline_at: Date;
  finish_requested_at: Date | null;
};
type SubmissionRow = {
  respondent_code: string;
  answers: TestAnswer[];
  words: string[] | null;
};
type Database = Pick<PrismaService, "$queryRaw" | "$executeRaw">;
type RegistrationRow = {
  event_title: string;
  fields: { key: string; label: string; type: "text" | "email" | "tel" }[];
  values: Record<string, string>;
};

function missingTest(): never {
  throw apiError(404, "TEST_NOT_FOUND");
}

// Prisma's raw timestamp parser expects a UTC wall-clock value.
const runColumns = Prisma.sql`id, test_id, snapshot,
  started_at AT TIME ZONE 'UTC' AS started_at,
  deadline_at AT TIME ZONE 'UTC' AS deadline_at,
  finish_requested_at AT TIME ZONE 'UTC' AS finish_requested_at`;

function submissionClosesAtMs(
  run: Pick<RunRow, "deadline_at" | "finish_requested_at">,
) {
  return Math.min(
    run.deadline_at.getTime(),
    (run.finish_requested_at?.getTime() ?? Infinity) +
      HOST_FINISH_GRACE_SECONDS * 1000,
  );
}

function publicTest(
  slug: string,
  draft: TestDraft,
  showQuestions: boolean,
): PublicTest {
  return {
    slug,
    title: draft.title,
    durationMinutes: draft.durationMinutes,
    ...(draft.participationMode === "guest"
      ? { participationMode: "guest" as const }
      : {}),
    blocks: showQuestions ? draft.blocks : [],
    ...(showQuestions && draft.wordCloud ? { wordCloud: draft.wordCloud } : {}),
  };
}

export function presentRun(run: RunRow, showQuestions: boolean): TestRun {
  const { id, test_id, started_at, deadline_at, snapshot } = run;
  return {
    id,
    slug: test_id,
    startedAtMs: started_at.getTime(),
    deadlineMs: deadline_at.getTime(),
    ...(run.finish_requested_at
      ? {
          finishRequestedAtMs: run.finish_requested_at.getTime(),
          submissionClosesAtMs: submissionClosesAtMs(run),
        }
      : {}),
    test: publicTest(test_id, snapshot, showQuestions),
    showWordCloud: snapshot.showWordCloud,
  };
}

async function latestRun(
  db: Database,
  slug: string,
): Promise<(RunRow & { active: boolean }) | undefined> {
  const [run] = await db.$queryRaw<(RunRow & { active: boolean })[]>`
    SELECT ${runColumns}, clock_timestamp() < LEAST(deadline_at,
      finish_requested_at + make_interval(secs => ${HOST_FINISH_GRACE_SECONDS}::integer)) AS active
    FROM test_runs WHERE test_id = ${slug}::uuid
    ORDER BY test_runs.started_at DESC, id DESC LIMIT 1
  `;
  return run;
}

async function respondentCode(
  db: Database,
  accountId: string,
): Promise<string> {
  for (;;) {
    const [existing] = await db.$queryRaw<{ code: string }[]>`
      SELECT code FROM respondent_identity WHERE account_id = ${accountId}::uuid
    `;
    if (existing) return existing.code;
    const candidate =
      RESPONDENT_CODE_PREFIX +
      Array.from(
        { length: RESPONDENT_CODE_LENGTH },
        () =>
          RESPONDENT_CODE_ALPHABET[randomInt(RESPONDENT_CODE_ALPHABET.length)],
      ).join("");
    const [created] = await db.$queryRaw<{ code: string }[]>`
      INSERT INTO respondent_identity (account_id, code) VALUES (${accountId}::uuid, ${candidate})
      ON CONFLICT DO NOTHING RETURNING code
    `;
    if (created) return created.code;
  }
}

@Injectable()
export class TestingService {
  constructor(private readonly db: PrismaService) {}

  async listTests(): Promise<SavedTest[]> {
    const rows = await this.db.$queryRaw<TestRow[]>`
      SELECT id, draft FROM test_definitions ORDER BY created_at, id
    `;
    return rows.map(({ id, draft }) => ({ id, ...draft }));
  }

  async getTest(id: string): Promise<SavedTest> {
    if (!uuidPattern.test(id)) return missingTest();
    const [row] = await this.db.$queryRaw<TestRow[]>`
      SELECT id, draft FROM test_definitions WHERE id = ${id}::uuid
    `;
    return row ? { id: row.id, ...row.draft } : missingTest();
  }

  async createTest(draft: TestDraft): Promise<SavedTest> {
    const id = randomUUID();
    await this.db.$executeRaw`
      INSERT INTO test_definitions (id, draft) VALUES (${id}::uuid, ${JSON.stringify(draft)}::jsonb)
    `;
    return { id, ...draft };
  }

  async updateTest(id: string, draft: TestDraft): Promise<SavedTest> {
    if (!uuidPattern.test(id)) return missingTest();
    const [row] = await this.db.$queryRaw<{ id: string }[]>`
      UPDATE test_definitions SET draft = ${JSON.stringify(draft)}::jsonb
      WHERE id = ${id}::uuid RETURNING id
    `;
    if (!row) return missingTest();
    return { id: row.id, ...draft };
  }

  async getPublicTest(slug: string, after?: string): Promise<PublicTest> {
    if (!uuidPattern.test(slug)) return missingTest();
    const run = await latestRun(this.db, slug);
    if (
      run &&
      run.id !== after &&
      (run.active || run.snapshot.participationMode === "guest")
    )
      return publicTest(run.test_id, run.snapshot, false);
    const { id, ...draft } = await this.getTest(slug);
    if (run && run.id !== after && draft.participationMode === "guest")
      return publicTest(run.test_id, run.snapshot, false);
    return publicTest(id, draft, false);
  }

  async getGuestRun(slug: string, after?: string) {
    if (!uuidPattern.test(slug)) return missingTest();
    const run = await latestRun(this.db, slug);
    if (!run || run.id === after) {
      if ((await this.getTest(slug)).participationMode !== "guest")
        throw apiError(409, "TEST_ACCESS_MODE_MISMATCH");
      return { status: "waiting" as const };
    }
    if (run.snapshot.participationMode !== "guest")
      throw apiError(409, "TEST_ACCESS_MODE_MISMATCH");
    if (!run.active) {
      const deadlineMs = guestSubmissionCloses(
        run.deadline_at.getTime(),
        run.finish_requested_at?.getTime(),
      );
      return Date.now() < deadlineMs
        ? { status: "finishing" as const, runId: run.id, deadlineMs }
        : { status: "closed" as const };
    }
    return {
      status: run.finish_requested_at
        ? ("finishing" as const)
        : ("active" as const),
      runId: run.id,
      deadlineMs: submissionClosesAtMs(run),
    };
  }

  async getRun(slug: string, forHost: boolean): Promise<TestRun> {
    if (!uuidPattern.test(slug)) return missingTest();
    const run = await latestRun(this.db, slug);
    if (run?.snapshot.participationMode === "guest" && !forHost)
      throw apiError(409, "TEST_ACCESS_MODE_MISMATCH");
    return run ? presentRun(run, false) : missingTest();
  }

  async startRun(slug: string): Promise<TestRun> {
    if (!uuidPattern.test(slug)) return missingTest();
    return this.db.$transaction(async (db) => {
      // The row lock serializes starting a run with edits and other start requests.
      const [row] = await db.$queryRaw<TestRow[]>`
        SELECT id, draft FROM test_definitions WHERE id = ${slug}::uuid FOR UPDATE
      `;
      if (!row) return missingTest();
      const previous = await latestRun(db, slug);
      if (previous?.active) return presentRun(previous, true);
      if (
        previous?.snapshot.participationMode === "guest" &&
        !previous.finish_requested_at &&
        Date.now() < guestSubmissionCloses(previous.deadline_at.getTime())
      )
        throw apiError(409, "TEST_CLOSED");
      const draft = parseDraft(row.draft);
      const id = randomUUID();
      const [run] = await db.$queryRaw<RunRow[]>`
        WITH launch AS (SELECT date_trunc('milliseconds', clock_timestamp()) AS started_at)
        INSERT INTO test_runs (id, test_id, snapshot, started_at, deadline_at)
        SELECT ${id}::uuid, ${row.id}::uuid, ${JSON.stringify(draft)}::jsonb, launch.started_at,
          launch.started_at + make_interval(mins => ${draft.durationMinutes}::integer)
        FROM launch
        RETURNING ${runColumns}
      `;
      return presentRun(run, true);
    });
  }

  async finishRun(slug: string, runId: string): Promise<TestRun> {
    if (!uuidPattern.test(slug) || !uuidPattern.test(runId))
      return missingTest();
    return this.db.$transaction(async (db) => {
      const [run] = await db.$queryRaw<RunRow[]>`
        SELECT ${runColumns} FROM test_runs
        WHERE id = ${runId}::uuid AND test_id = ${slug}::uuid FOR UPDATE
      `;
      if (!run) return missingTest();
      if (run.finish_requested_at) return presentRun(run, true);
      const [finished] = await db.$queryRaw<RunRow[]>`
        WITH finish AS (SELECT date_trunc('milliseconds', clock_timestamp()) AS requested_at)
        UPDATE test_runs SET finish_requested_at = finish.requested_at FROM finish
        WHERE id = ${runId}::uuid AND finish.requested_at < deadline_at
        RETURNING ${runColumns}
      `;
      if (!finished) throw apiError(409, "TEST_CLOSED");
      if (finished.snapshot.participationMode === "guest") {
        await db.$executeRaw`
          UPDATE test_guest_attempts SET expires_at = ${new Date(submissionClosesAtMs(finished) + GUEST_RECEIPT_MS)}::timestamptz
          WHERE run_id = ${runId}::uuid
        `;
      }
      return presentRun(finished, true);
    });
  }

  async beginAttempt(runId: string, accountId: string, version: string) {
    if (!config.consent.version || version !== config.consent.version) {
      throw apiError(400, "CONSENT_VERSION_INVALID", {
        consentVersion: "INVALID",
      });
    }
    if (!uuidPattern.test(runId)) return missingTest();
    return this.db.$transaction(async (db) => {
      const [run] = await db.$queryRaw<RunRow[]>`
        SELECT ${runColumns} FROM test_runs WHERE id = ${runId}::uuid FOR SHARE
      `;
      if (!run) return missingTest();
      if (run.snapshot.participationMode === "guest")
        throw apiError(409, "TEST_ACCESS_MODE_MISMATCH");
      if (run.finish_requested_at) throw apiError(409, "TEST_CLOSED");
      const [created] = await db.$queryRaw<{ id: string }[]>`
        INSERT INTO test_attempts (id, run_id, account_id, consent_version)
        SELECT ${randomUUID()}::uuid, id, ${accountId}::uuid, ${version}
        FROM test_runs WHERE id = ${runId}::uuid AND clock_timestamp() < deadline_at
        ON CONFLICT (run_id, account_id) DO NOTHING RETURNING id
      `;
      if (created) return { id: created.id, run: presentRun(run, true) };
      const [previous] = await db.$queryRaw<
        { id: string; consent_version: string; submitted: boolean }[]
      >`
        SELECT attempts.id, attempts.consent_version,
          EXISTS(SELECT FROM test_submissions WHERE attempt_id = attempts.id) AS submitted
        FROM test_attempts attempts JOIN test_runs runs ON attempts.run_id = runs.id
        WHERE runs.id = ${runId}::uuid AND attempts.account_id = ${accountId}::uuid
          AND clock_timestamp() < runs.deadline_at
      `;
      if (!previous) throw apiError(409, "TEST_CLOSED");
      if (previous.consent_version !== version)
        throw apiError(400, "CONSENT_VERSION_INVALID");
      if (previous.submitted) throw apiError(409, "TEST_ALREADY_SUBMITTED");
      return { id: previous.id, run: presentRun(run, true) };
    });
  }

  async submit(accountId: string, submission: Submission) {
    const { attemptId, runId, slug, reason, consentVersion, answers, words } =
      submission;
    await this.db.$transaction(async (db) => {
      const [{ received_at }] = await db.$queryRaw<{ received_at: Date }[]>`
        SELECT clock_timestamp() AT TIME ZONE 'UTC' AS received_at
      `;
      const [attempt] = await db.$queryRaw<
        {
          account_id: string;
          consent_version: string;
          deadline_at: Date;
          finish_requested_at: Date | null;
          snapshot: TestDraft;
        }[]
      >`
        SELECT attempts.account_id, attempts.consent_version,
          runs.deadline_at AT TIME ZONE 'UTC' AS deadline_at,
          runs.finish_requested_at AT TIME ZONE 'UTC' AS finish_requested_at, runs.snapshot
        FROM test_attempts attempts JOIN test_runs runs ON runs.id = attempts.run_id
        WHERE attempts.id = ${attemptId}::uuid AND runs.id = ${runId}::uuid AND runs.test_id = ${slug}::uuid
        FOR UPDATE OF attempts FOR SHARE OF runs
      `;
      if (!attempt) return missingTest();
      if (attempt.snapshot.participationMode === "guest")
        throw apiError(409, "TEST_ACCESS_MODE_MISMATCH");
      if (attempt.account_id !== accountId) throw apiError(403, "FORBIDDEN");
      if (attempt.consent_version !== consentVersion)
        throw apiError(400, "CONSENT_VERSION_INVALID");

      const [submitted] = await db.$queryRaw<{ same: boolean }[]>`
        SELECT answers = ${JSON.stringify(answers)}::jsonb
          AND words IS NOT DISTINCT FROM ${words ? JSON.stringify(words) : null}::jsonb AS same
        FROM test_submissions WHERE attempt_id = ${attemptId}::uuid
      `;
      if (submitted) {
        if (submitted.same) return;
        throw apiError(409, "TEST_ALREADY_SUBMITTED");
      }
      const receivedAtMs = received_at.getTime();
      if (attempt.finish_requested_at) {
        if (
          receivedAtMs >= submissionClosesAtMs(attempt) ||
          reason === "expired" ||
          (reason === "host_finish" &&
            received_at < attempt.finish_requested_at)
        )
          throw apiError(409, "TEST_TIME_CONFLICT");
      } else if (
        reason === "host_finish" ||
        received_at >= attempt.deadline_at !== (reason === "expired")
      ) {
        throw apiError(409, "TEST_TIME_CONFLICT");
      }

      assertSubmissionAnswers(attempt.snapshot.blocks, answers, reason);
      assertSubmissionWords(attempt.snapshot, words, reason);
      const code = await respondentCode(db, accountId);
      await db.$executeRaw`
        INSERT INTO test_submissions (attempt_id, respondent_code, reason, answers, words)
        VALUES (${attemptId}::uuid, ${code}, ${reason}, ${JSON.stringify(answers)}::jsonb, ${words ? JSON.stringify(words) : null}::jsonb)
      `;
    });
  }

  async results(slug: string) {
    const saved = await this.getTest(slug);
    const run = await latestRun(this.db, saved.id);
    const header = {
      id: saved.id,
      title: run?.snapshot.title ?? saved.title,
      demo: false,
      ...(run?.snapshot.participationMode === "guest"
        ? { participationMode: "guest" as const }
        : {}),
    };
    if (!run) return { ...header, status: "not_started" as const };
    if (run.active) {
      const deadlineMs = submissionClosesAtMs(run);
      return run.finish_requested_at
        ? { ...header, status: "finishing" as const, deadlineMs }
        : { ...header, status: "running" as const, deadlineMs };
    }
    if (run.snapshot.participationMode === "guest") {
      const deadlineMs = guestSubmissionCloses(
        run.deadline_at.getTime(),
        run.finish_requested_at?.getTime(),
      );
      if (Date.now() < deadlineMs)
        return { ...header, status: "finishing" as const, deadlineMs };
      return this.guestResults(run, header);
    }
    const submissions = await this.db.$queryRaw<SubmissionRow[]>`
      SELECT submissions.respondent_code, submissions.answers, submissions.words
      FROM test_submissions submissions JOIN test_attempts attempts ON attempts.id = submissions.attempt_id
      WHERE attempts.run_id = ${run.id}::uuid
      ORDER BY submissions.submitted_at, submissions.attempt_id
    `;
    const answers = submissions.map((submission) => submission.answers);
    const { showWordCloud, wordCloud } = run.snapshot;
    const words = wordCloud
      ? cloudWordFrequencies(
          submissions.map((submission) => submission.words ?? []),
        )
      : showWordCloud
        ? wordFrequencies(answers)
        : [];
    return {
      ...header,
      status: "finished" as const,
      submitted: submissions.length,
      showWordCloud,
      blocks: run.snapshot.blocks.map(({ id, questions }) => ({
        id,
        questions: questions.map((question) =>
          aggregateQuestion(id, question, answers),
        ),
      })),
      words,
      codes: submissions.map((submission) => submission.respondent_code),
    };
  }

  private async guestResults(
    run: RunRow,
    header: { id: string; title: string; demo: boolean },
  ) {
    const [{ submitted, counts: rows } = { submitted: 0, counts: [] }] =
      await this.db.$transaction(async (db) => {
        await db.$queryRaw`
          SELECT id FROM test_runs WHERE id = ${run.id}::uuid FOR NO KEY UPDATE
        `;
        return db.$queryRaw<
          {
            submitted: number;
            counts: {
              block_id: string;
              question_id: string;
              choice: string;
              count: number;
            }[];
          }[]
        >`
        SELECT totals.submitted, COALESCE(
          jsonb_agg(to_jsonb(counts) - 'run_id') FILTER (WHERE counts.run_id IS NOT NULL),
          '[]'::jsonb
        ) AS counts
        FROM test_guest_totals totals
        LEFT JOIN test_guest_counts counts USING (run_id)
        WHERE totals.run_id = ${run.id}::uuid
        GROUP BY totals.submitted
        `;
      });
    const counts = new Map(
      rows.map((row) => [
        `${row.block_id}/${row.question_id}/${row.choice}`,
        row.count,
      ]),
    );
    return {
      ...header,
      participationMode: "guest" as const,
      status: "finished" as const,
      runId: run.id,
      submitted,
      showWordCloud: false,
      codes: [],
      words: [],
      blocks: run.snapshot.blocks.map(({ id, questions }) => ({
        id,
        questions: questions.map((question) => {
          const choices = questionCategoryKeys(question);
          const totals = choices.map(
            (choice) => counts.get(`${id}/${question.id}/${choice}`) ?? 0,
          );
          const answered =
            question.type === "multiple_choice"
              ? (counts.get(`${id}/${question.id}/answered`) ?? 0)
              : totals.reduce((sum, count) => sum + count, 0);
          const skipped = submitted - answered;
          if (question.type === "open") totals[1] = skipped;
          return presentQuestionTotals(
            question,
            choices,
            totals,
            skipped,
            answered,
          );
        }),
      })),
    };
  }

  async guestOpenAnswers(
    {
      id,
      runId,
      blockId,
      questionId,
    }: { id: string; runId: string; blockId: string; questionId: string },
    { page, pageSize }: { page: number; pageSize: number },
  ) {
    if (
      ![id, runId, blockId, questionId].every((value) =>
        uuidPattern.test(value),
      )
    )
      return missingTest();
    return this.db.$transaction(async (db) => {
      const [run] = await db.$queryRaw<RunRow[]>`
        SELECT ${runColumns} FROM test_runs
        WHERE id = ${runId}::uuid AND test_id = ${id}::uuid
        FOR NO KEY UPDATE
      `;
      const question = run?.snapshot.blocks
        .find((block) => block.id === blockId.toLowerCase())
        ?.questions.find((item) => item.id === questionId.toLowerCase());
      if (
        run?.snapshot.participationMode !== "guest" ||
        question?.type !== "open"
      )
        return missingTest();
      const closesAt = guestSubmissionCloses(
        run.deadline_at.getTime(),
        run.finish_requested_at?.getTime(),
      );
      const [{ now_ms }] = await db.$queryRaw<{ now_ms: number }[]>`
        SELECT EXTRACT(EPOCH FROM clock_timestamp())::double precision * 1000 AS now_ms
      `;
      if (now_ms < closesAt) throw apiError(409, "TEST_RESULTS_PENDING");
      const where = Prisma.sql`run_id = ${runId}::uuid AND block_id = ${blockId}::uuid AND question_id = ${questionId}::uuid`;
      const [{ total }] = await db.$queryRaw<{ total: number }[]>`
        SELECT COUNT(*)::int AS total FROM test_guest_open_answers WHERE ${where}
      `;
      const offset = (page - 1) * pageSize;
      const items =
        offset >= total
          ? []
          : await db.$queryRaw<{ text: string }[]>`
        SELECT text FROM test_guest_open_answers WHERE ${where}
        ORDER BY id LIMIT ${pageSize} OFFSET ${offset}
      `;
      return { items, total, page, pageSize };
    });
  }

  async recentRespondents() {
    return this.db.$queryRaw<
      { runId: string | null; testTitle: string; code: string }[]
    >`
      WITH latest AS (
        SELECT DISTINCT ON (test_id) id, snapshot FROM test_runs ORDER BY test_id, started_at DESC, id DESC
      ), activity AS (
        SELECT latest.id AS "runId", latest.snapshot->>'title' AS "testTitle",
          submissions.respondent_code AS code, submissions.submitted_at AS occurred_at
        FROM latest JOIN test_attempts attempts ON attempts.run_id = latest.id
        JOIN test_submissions submissions ON submissions.attempt_id = attempts.id
        UNION ALL
        SELECT NULL, events.title, registrations.respondent_code, registrations.created_at
        FROM event_registrations registrations JOIN events ON events.id = registrations.event_id
      )
      SELECT "runId", "testTitle", code FROM activity ORDER BY occurred_at DESC, code
    `;
  }

  async findRespondent(code: string) {
    if (!respondentCodePattern.test(code))
      throw apiError(404, "RESPONDENT_NOT_FOUND");
    const [registrationRows, testRows] = await Promise.all([
      this.db.$queryRaw<RegistrationRow[]>`
        SELECT events.title AS event_title, registrations.form_fields AS fields, registrations."values"
        FROM event_registrations registrations JOIN events ON events.id = registrations.event_id
        WHERE registrations.respondent_code = ${code} ORDER BY registrations.created_at DESC, registrations.id
      `,
      this.db.$queryRaw<
        { test_id: string; snapshot: TestDraft; answers: TestAnswer[] }[]
      >`
        SELECT runs.test_id, runs.snapshot, submissions.answers
        FROM test_submissions submissions JOIN test_attempts attempts ON attempts.id = submissions.attempt_id
        JOIN test_runs runs ON runs.id = attempts.run_id
        WHERE submissions.respondent_code = ${code} ORDER BY submissions.submitted_at DESC, submissions.attempt_id
      `,
    ]);
    if (!registrationRows.length && !testRows.length)
      throw apiError(404, "RESPONDENT_NOT_FOUND");
    return {
      code,
      registrations: registrationRows.map(
        ({ event_title, fields, values }) => ({
          eventTitle: event_title,
          fields: fields
            .filter(({ key }) => Object.hasOwn(values, key))
            .map(({ key, label, type }) => ({
              label,
              value: values[key],
              ...(type === "text"
                ? {}
                : { visibility: type === "tel" ? "phone" : "email" }),
            })),
        }),
      ),
      tests: testRows.map(({ test_id, snapshot, answers }) => ({
        test: publicTest(test_id, snapshot, true),
        answers,
      })),
    };
  }

  async dashboard(accountId: string) {
    type Entry = { title: string; slug: string };
    const [events, tests] = await Promise.all([
      this.db.$queryRaw<Entry[]>`
        SELECT events.title, events.slug FROM events
        WHERE EXISTS (
          SELECT FROM event_registrations WHERE event_id = events.id AND account_id = ${accountId}::uuid
        ) ORDER BY events.title, events.slug
      `,
      this.db.$queryRaw<Entry[]>`
        SELECT latest.snapshot->>'title' AS title, latest.test_id::text AS slug FROM (
          SELECT DISTINCT ON (runs.test_id) runs.snapshot, runs.test_id
          FROM test_attempts attempts JOIN test_runs runs ON runs.id = attempts.run_id
          JOIN test_submissions submissions ON submissions.attempt_id = attempts.id
          WHERE attempts.account_id = ${accountId}::uuid
          ORDER BY runs.test_id, runs.started_at DESC, runs.id DESC
        ) latest ORDER BY title, slug
      `,
    ]);
    return { events, tests };
  }
}
