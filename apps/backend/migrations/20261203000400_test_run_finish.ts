import type { MigrationBuilder } from "node-pg-migrate";

export function up(pgm: MigrationBuilder): void {
  pgm.sql(`
    ALTER TABLE test_runs ADD COLUMN finish_requested_at timestamptz;
    ALTER TABLE test_submissions
      ADD COLUMN words jsonb,
      DROP CONSTRAINT test_submissions_reason_check,
      ADD CONSTRAINT test_submissions_reason_check CHECK (reason IN ('manual', 'expired', 'host_finish'));
  `);
}

export function down(pgm: MigrationBuilder): void {
  pgm.sql(`
    UPDATE test_submissions SET reason = 'expired' WHERE reason = 'host_finish';
    ALTER TABLE test_submissions
      DROP COLUMN words,
      DROP CONSTRAINT test_submissions_reason_check,
      ADD CONSTRAINT test_submissions_reason_check CHECK (reason IN ('manual', 'expired'));
    ALTER TABLE test_runs DROP COLUMN finish_requested_at;
  `);
}
