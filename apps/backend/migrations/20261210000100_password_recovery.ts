import type { MigrationBuilder } from "node-pg-migrate";

export function up(pgm: MigrationBuilder) {
  pgm.sql(`
    CREATE TABLE password_recovery_request (
      id text PRIMARY KEY,
      email text NOT NULL UNIQUE,
      account_id uuid REFERENCES account (id) ON DELETE CASCADE,
      code_digest text,
      sent_at timestamptz NOT NULL,
      expires_at timestamptz NOT NULL,
      attempts integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5),
      consent_version text NOT NULL,
      CHECK (code_digest IS NULL OR account_id IS NOT NULL)
    );
    CREATE INDEX ON password_recovery_request (expires_at);
    CREATE INDEX ON password_recovery_request (account_id);
  `);
}

export function down(pgm: MigrationBuilder) {
  pgm.sql("DROP TABLE password_recovery_request;");
}
