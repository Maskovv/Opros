import type { MigrationBuilder } from "node-pg-migrate";

export function up(pgm: MigrationBuilder) {
  pgm.sql(`
    CREATE TABLE test_guest_totals (
      run_id uuid PRIMARY KEY REFERENCES test_runs(id) ON DELETE CASCADE,
      submitted integer NOT NULL CHECK (submitted >= 0)
    );
    CREATE TABLE test_guest_counts (
      run_id uuid NOT NULL REFERENCES test_guest_totals(run_id) ON DELETE CASCADE,
      block_id uuid NOT NULL,
      question_id uuid NOT NULL,
      choice text NOT NULL,
      count integer NOT NULL CHECK (count > 0),
      PRIMARY KEY (run_id, block_id, question_id, choice)
    );
  `);
}

export function down(pgm: MigrationBuilder) {
  pgm.sql("DROP TABLE test_guest_counts, test_guest_totals");
}
