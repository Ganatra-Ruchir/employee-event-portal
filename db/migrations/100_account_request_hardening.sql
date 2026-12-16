CREATE TABLE IF NOT EXISTS evs_request_limits (
 bucket text PRIMARY KEY,
 attempts integer NOT NULL CHECK(attempts>0),
 expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS evs_request_limits_expiry_idx ON evs_request_limits(expires_at);
ALTER TABLE users ADD COLUMN IF NOT EXISTS approval_expires_at timestamptz;
UPDATE users SET approval_expires_at=created_at+interval '48 hours' WHERE NOT verified AND approval_reference_hash IS NOT NULL AND approval_expires_at IS NULL;
