import { createHash, randomBytes } from "node:crypto";
import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from "@nestjs/common";
import { apiError } from "../../common/api-error";
import { PrismaService } from "../../infrastructure/prisma/prisma.service";
import {
  assertGuestTiming,
  GUEST_RECEIPT_MS,
  guestSubmissionCloses,
  type GuestSubmission,
} from "./guest-testing-domain";
import {
  answerCategoryKeys,
  assertSubmissionAnswers,
  uuidPattern,
  type TestDraft,
} from "./testing-domain";

type GuestRun = {
  id: string;
  test_id: string;
  started_at: Date;
  deadline_at: Date;
  finish_requested_at: Date | null;
  snapshot: TestDraft;
  now: Date;
};
type GuestAttempt = { accepted: boolean; expires_at: Date };
type Transaction = Pick<PrismaService, "$queryRaw" | "$executeRaw">;
const digest = (token: string) =>
  createHash("sha256").update(token).digest("hex");

@Injectable()
export class GuestTestingService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(GuestTestingService.name);
  private cleanup?: ReturnType<typeof setInterval>;

  constructor(private readonly db: PrismaService) {}

  onModuleInit() {
    const cleanup = () => {
      void this.db
        .$executeRaw`DELETE FROM test_guest_attempts WHERE expires_at <= clock_timestamp()`.catch(
        () => this.logger.warn("Guest attempt cleanup failed"),
      );
    };
    cleanup();
    this.cleanup = setInterval(cleanup, 60_000);
    this.cleanup.unref();
  }

  onModuleDestroy() {
    clearInterval(this.cleanup);
  }

  private async lockRun(db: Transaction, id: string) {
    if (!uuidPattern.test(id)) throw apiError(404, "TEST_NOT_FOUND");
    const [run] = await db.$queryRaw<GuestRun[]>`
      SELECT id, test_id, snapshot, started_at AT TIME ZONE 'UTC' AS started_at,
        deadline_at AT TIME ZONE 'UTC' AS deadline_at, finish_requested_at AT TIME ZONE 'UTC' AS finish_requested_at,
        clock_timestamp() AT TIME ZONE 'UTC' AS now
      FROM test_runs WHERE id = ${id}::uuid FOR SHARE
    `;
    if (!run) throw apiError(404, "TEST_NOT_FOUND");
    if (run.snapshot.participationMode !== "guest")
      throw apiError(409, "TEST_ACCESS_MODE_MISMATCH");
    return run;
  }

  private async lockAttempt(db: Transaction, id: string, token: string) {
    const [attempt] = await db.$queryRaw<GuestAttempt[]>`
      SELECT accepted, expires_at AT TIME ZONE 'UTC' AS expires_at
      FROM test_guest_attempts WHERE run_id = ${id}::uuid AND token_digest = ${digest(token)}
      FOR UPDATE
    `;
    return attempt;
  }

  async beginAttempt(id: string, token?: string) {
    return this.db.$transaction(async (db) => {
      const run = await this.lockRun(db, id);
      const existing = token
        ? await this.lockAttempt(db, id, token)
        : undefined;
      if (existing?.accepted && existing.expires_at > run.now)
        return { status: "submitted" as const };
      if (run.finish_requested_at || run.now >= run.deadline_at)
        throw apiError(409, "TEST_CLOSED");
      if (existing && token)
        return {
          status: "ready" as const,
          run,
          token,
          expiresAt: existing.expires_at.getTime(),
        };
      const newToken = randomBytes(32).toString("base64url");
      const expiresAt =
        guestSubmissionCloses(run.deadline_at.getTime()) + GUEST_RECEIPT_MS;
      await db.$executeRaw`
        INSERT INTO test_guest_attempts (run_id, token_digest, expires_at)
        VALUES (${id}::uuid, ${digest(newToken)}, ${new Date(expiresAt)}::timestamptz)
      `;
      return { status: "ready" as const, run, token: newToken, expiresAt };
    });
  }

  async submit(
    id: string,
    token: string | undefined,
    { reason, answers }: GuestSubmission,
  ) {
    if (!token) throw apiError(401, "UNAUTHORIZED");
    await this.db.$transaction(async (db) => {
      const run = await this.lockRun(db, id);
      const closesAt = guestSubmissionCloses(
        run.deadline_at.getTime(),
        run.finish_requested_at?.getTime(),
      );
      if (run.now.getTime() >= closesAt + GUEST_RECEIPT_MS)
        throw apiError(409, "TEST_CLOSED");
      const attempt = await this.lockAttempt(db, id, token);
      if (!attempt) throw apiError(401, "UNAUTHORIZED");
      if (attempt.expires_at <= run.now) throw apiError(409, "TEST_CLOSED");
      if (attempt.accepted) return;
      assertGuestTiming(
        run.now.getTime(),
        run.deadline_at.getTime(),
        reason,
        run.finish_requested_at?.getTime(),
      );
      assertSubmissionAnswers(run.snapshot.blocks, answers, reason);
      const openAnswers = answers.filter(({ type }) => type === "open");
      const countedAnswers = answers.flatMap((answer) => {
        const { blockId, questionId, type } = answer;
        const choices = answerCategoryKeys(answer);
        const keys =
          type === "multiple_choice" ? [...choices, "answered"] : choices;
        return keys.map((choice) => ({ blockId, questionId, choice }));
      });
      if (openAnswers.length) {
        await db.$executeRaw`
          INSERT INTO test_guest_open_answers (run_id, block_id, question_id, text)
          SELECT ${id}::uuid, item."blockId", item."questionId", item.value
          FROM jsonb_to_recordset(${JSON.stringify(openAnswers)}::jsonb) AS item("blockId" uuid, "questionId" uuid, value text)
        `;
      }
      await db.$executeRaw`
        INSERT INTO test_guest_totals (run_id, submitted) VALUES (${id}::uuid, 1)
        ON CONFLICT (run_id) DO UPDATE SET submitted = test_guest_totals.submitted + 1
      `;
      await db.$executeRaw`
        INSERT INTO test_guest_counts (run_id, block_id, question_id, choice, count)
        SELECT ${id}::uuid, item."blockId", item."questionId", item.choice, 1
        FROM jsonb_to_recordset(${JSON.stringify(countedAnswers)}::jsonb) AS item("blockId" uuid, "questionId" uuid, choice text)
        ON CONFLICT (run_id, block_id, question_id, choice)
        DO UPDATE SET count = test_guest_counts.count + 1
      `;
      await db.$executeRaw`UPDATE test_guest_attempts SET accepted = true
        WHERE run_id = ${id}::uuid AND token_digest = ${digest(token)}`;
    });
  }
}
