import type { MigrationBuilder } from "node-pg-migrate";

export function up(pgm: MigrationBuilder) {
  pgm.sql(`
    CREATE TABLE test_guest_open_answers (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      run_id uuid NOT NULL REFERENCES test_runs(id) ON DELETE CASCADE,
      block_id uuid NOT NULL,
      question_id uuid NOT NULL,
      text text NOT NULL CHECK (char_length(text) BETWEEN 1 AND 2000)
    );
    CREATE INDEX test_guest_open_answers_question
      ON test_guest_open_answers(run_id, block_id, question_id, id);
  `);
}

export function down(pgm: MigrationBuilder) {
  pgm.sql(`
    LOCK TABLE test_guest_open_answers IN ACCESS EXCLUSIVE MODE;
    DO $$
    BEGIN
      IF EXISTS (SELECT FROM test_guest_open_answers) THEN
        RAISE EXCEPTION 'Cannot remove guest open answers while reports contain text';
      END IF;
    END $$;
    DROP TABLE test_guest_open_answers;
  `);
}
