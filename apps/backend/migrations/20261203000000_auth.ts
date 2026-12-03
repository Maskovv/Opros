import type { MigrationBuilder } from 'node-pg-migrate';

export function up(pgm: MigrationBuilder) {
  pgm.sql(`
    CREATE TYPE account_role AS ENUM ('admin', 'user');
    CREATE TABLE account (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      email text NOT NULL UNIQUE,
      password_hash text NOT NULL,
      role account_role NOT NULL DEFAULT 'user'
    );
    CREATE TABLE account_consent (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      account_id uuid NOT NULL REFERENCES account (id) ON DELETE CASCADE,
      version text NOT NULL,
      consented_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE INDEX ON account_consent (account_id);
    CREATE TABLE session (
      token_hash text PRIMARY KEY,
      account_id uuid NOT NULL REFERENCES account (id) ON DELETE CASCADE,
      expires_at timestamptz NOT NULL
    );
    CREATE INDEX ON session (account_id);
    CREATE INDEX ON session (expires_at);
  `);
}

export function down(pgm: MigrationBuilder) {
  pgm.sql('DROP TABLE session, account_consent, account; DROP TYPE account_role;');
}
