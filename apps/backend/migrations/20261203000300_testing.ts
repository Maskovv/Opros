import type { MigrationBuilder } from "node-pg-migrate";

export function up(pgm: MigrationBuilder): void {
  pgm.sql(`
    CREATE TABLE test_definitions (
      id uuid PRIMARY KEY,
      draft jsonb NOT NULL,
      created_at timestamptz NOT NULL DEFAULT clock_timestamp()
    );

    CREATE TABLE test_runs (
      id uuid PRIMARY KEY,
      test_id uuid NOT NULL REFERENCES test_definitions(id),
      snapshot jsonb NOT NULL,
      started_at timestamptz NOT NULL,
      deadline_at timestamptz NOT NULL CHECK (deadline_at > started_at)
    );
    CREATE INDEX test_runs_latest ON test_runs (test_id, started_at DESC, id DESC);

    CREATE TABLE test_attempts (
      id uuid PRIMARY KEY,
      run_id uuid NOT NULL REFERENCES test_runs(id),
      account_id uuid NOT NULL REFERENCES account(id),
      consent_version text NOT NULL CHECK (length(btrim(consent_version)) > 0),
      consented_at timestamptz NOT NULL DEFAULT clock_timestamp(),
      UNIQUE (run_id, account_id)
    );
    CREATE INDEX test_attempts_account ON test_attempts(account_id);

    CREATE TABLE test_submissions (
      attempt_id uuid PRIMARY KEY REFERENCES test_attempts(id),
      respondent_code text NOT NULL REFERENCES respondent_identity(code),
      reason text NOT NULL CHECK (reason IN ('manual', 'expired')),
      answers jsonb NOT NULL,
      submitted_at timestamptz NOT NULL DEFAULT clock_timestamp()
    );
    CREATE INDEX test_submissions_respondent ON test_submissions(respondent_code);
  `);
}

export function down(pgm: MigrationBuilder): void {
  pgm.sql(
    "DROP TABLE test_submissions, test_attempts, test_runs, test_definitions",
  );
}
