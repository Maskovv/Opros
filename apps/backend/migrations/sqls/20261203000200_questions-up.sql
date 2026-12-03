CREATE TABLE questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  draft jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (
    jsonb_typeof(draft) = 'object' AND
    draft ? 'type' AND draft->>'type' IN ('open', 'rating', 'yes_no') AND
    draft ? 'text' AND jsonb_typeof(draft->'text') = 'string' AND
    draft->>'text' ~ '[^[:space:]]'
  )
);
