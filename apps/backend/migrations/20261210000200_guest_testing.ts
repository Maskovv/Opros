import type { MigrationBuilder } from "node-pg-migrate";

export function up(pgm: MigrationBuilder) {
  pgm.sql(`
    CREATE TABLE test_guest_attempts (
      run_id uuid NOT NULL REFERENCES test_runs(id) ON DELETE CASCADE,
      token_digest text NOT NULL,
      accepted boolean NOT NULL DEFAULT false,
      expires_at timestamptz NOT NULL,
      PRIMARY KEY (run_id, token_digest)
    );
    CREATE INDEX test_guest_attempts_expiry ON test_guest_attempts (expires_at);
  `);
}

export function down(pgm: MigrationBuilder) {
  pgm.sql("DROP TABLE test_guest_attempts");
}
