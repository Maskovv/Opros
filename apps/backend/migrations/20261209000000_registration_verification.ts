import type { MigrationBuilder } from "node-pg-migrate";

export function up(pgm: MigrationBuilder): void {
  pgm.sql(`
    CREATE TABLE registration_request (
      id text PRIMARY KEY,
      email text NOT NULL UNIQUE,
      code_digest text,
      sent_at timestamptz NOT NULL,
      expires_at timestamptz NOT NULL,
      attempts integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5),
      consent_version text NOT NULL,
      consented_at timestamptz NOT NULL,
      next_path text
    );
    CREATE INDEX ON registration_request (expires_at);
  `);
}

export function down(pgm: MigrationBuilder): void {
  pgm.dropTable("registration_request");
}
