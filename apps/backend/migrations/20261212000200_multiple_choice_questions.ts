import type { MigrationBuilder } from "node-pg-migrate";

function updateQuestionConstraint(
  pgm: MigrationBuilder,
  includeMultiple: boolean,
) {
  const types = includeMultiple
    ? "'open', 'rating', 'yes_no', 'single_choice', 'multiple_choice'"
    : "'open', 'rating', 'yes_no', 'single_choice'";

  pgm.sql(`
    ALTER TABLE questions
      DROP CONSTRAINT questions_draft_check,
      ADD CONSTRAINT questions_draft_check CHECK (
        jsonb_typeof(draft) = 'object' AND
        draft ? 'type' AND draft->>'type' IN (${types}) AND
        draft ? 'text' AND jsonb_typeof(draft->'text') = 'string' AND
        draft->>'text' ~ '[^[:space:]]'
      );
  `);
}

export function up(pgm: MigrationBuilder) {
  updateQuestionConstraint(pgm, true);
}

export function down(pgm: MigrationBuilder) {
  updateQuestionConstraint(pgm, false);
}
