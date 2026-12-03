CREATE TABLE events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK (title ~ '[^[:space:]]'),
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  registration_status text NOT NULL DEFAULT 'closed' CHECK (registration_status IN ('open', 'closed')),
  form_version uuid NOT NULL DEFAULT gen_random_uuid(),
  form_fields jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(form_fields) = 'array'),
  export_columns jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(export_columns) = 'array'),
  CHECK (registration_status <> 'open' OR jsonb_array_length(form_fields) > 0)
);

CREATE TABLE respondent_identity (
  code text PRIMARY KEY CHECK (code ~ '^R-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$'),
  account_id uuid UNIQUE REFERENCES account(id)
);

CREATE TABLE event_registrations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES events(id),
  account_id uuid REFERENCES account(id),
  respondent_code text NOT NULL REFERENCES respondent_identity(code),
  "values" jsonb NOT NULL CHECK (jsonb_typeof("values") = 'object'),
  form_fields jsonb NOT NULL CHECK (jsonb_typeof(form_fields) = 'array'),
  consent_version text NOT NULL CHECK (consent_version ~ '[^[:space:]]'),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX event_registrations_event_order_idx ON event_registrations (event_id, created_at, id);
CREATE INDEX event_registrations_account_idx ON event_registrations (account_id);
CREATE INDEX event_registrations_code_idx ON event_registrations (respondent_code);
