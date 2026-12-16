-- Additive, no changes to existing attendance marks or volunteer credits.
CREATE TABLE IF NOT EXISTS v3_event_checkin_tokens (
 event_id text NOT NULL REFERENCES events(id) ON DELETE CASCADE,
 country_code text NOT NULL CHECK(country_code ~ '^[A-Z]{2}$'),
 token_hash text PRIMARY KEY,
 created_by text NOT NULL REFERENCES users(id),
 expires_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS v3_event_checkins (
 event_id text NOT NULL,
 user_id text NOT NULL,
 checked_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(event_id,user_id),
 FOREIGN KEY(event_id,user_id) REFERENCES registrations(event_id,user_id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS v3_event_feedback (
 event_id text NOT NULL,
 user_id text NOT NULL,
 rating integer NOT NULL CHECK(rating BETWEEN 1 AND 5),
 comment text NOT NULL DEFAULT '' CHECK(length(comment)<=500),
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(event_id,user_id),
 FOREIGN KEY(event_id,user_id) REFERENCES registrations(event_id,user_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS v3_checkin_token_event_expiry ON v3_event_checkin_tokens(event_id,country_code,expires_at);
