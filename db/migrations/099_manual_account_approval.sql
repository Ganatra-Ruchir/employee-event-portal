ALTER TABLE users ADD COLUMN IF NOT EXISTS approval_reference_hash text;
ALTER TABLE users ADD COLUMN IF NOT EXISTS requested_invitation_id text;
COMMENT ON COLUMN users.verified IS 'Account access approved by administrator; not proof of email ownership';
