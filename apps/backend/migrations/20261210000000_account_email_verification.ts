import type { MigrationBuilder } from "node-pg-migrate";

export function up(pgm: MigrationBuilder) {
  pgm.sql(`
    CREATE TABLE account_email_verification (
      account_id uuid PRIMARY KEY REFERENCES account (id) ON DELETE CASCADE,
      email text NOT NULL,
      verified_at timestamptz NOT NULL DEFAULT now()
    );
  `);
}

export function down(pgm: MigrationBuilder) {
  pgm.sql("DROP TABLE account_email_verification;");
}
