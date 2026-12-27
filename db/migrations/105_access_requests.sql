-- People who signed in with Google but have no account yet. The website admin approves or rejects them.
CREATE TABLE IF NOT EXISTS access_requests (
 email text PRIMARY KEY CHECK(email=lower(email)),
 full_name text NOT NULL DEFAULT '',
 google_sub text NOT NULL,
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')),
 requested_at timestamptz NOT NULL DEFAULT now(),
 reviewed_by text REFERENCES users(id) ON DELETE SET NULL,
 reviewed_at timestamptz
);
CREATE INDEX IF NOT EXISTS access_requests_pending_idx ON access_requests(requested_at) WHERE status='pending';
