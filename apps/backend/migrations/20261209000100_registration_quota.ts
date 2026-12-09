import type { MigrationBuilder } from "node-pg-migrate";

export function up(pgm: MigrationBuilder): void {
  pgm.sql(`
    CREATE TABLE registration_quota (
      bucket text PRIMARY KEY,
      count integer NOT NULL CHECK (count > 0),
      expires_at timestamptz NOT NULL
    );
    CREATE INDEX ON registration_quota (expires_at);
  `);
}

export function down(pgm: MigrationBuilder): void {
  pgm.dropTable("registration_quota");
}
