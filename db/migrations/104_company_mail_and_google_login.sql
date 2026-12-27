-- One sending mailbox per company, a daily limit per mailbox, and sign-in with Google.
-- Additive: the existing portal mailbox keeps id 'primary'. Safe to run again.
BEGIN;
ALTER TABLE google_mail_connection ADD COLUMN IF NOT EXISTS organization_id text REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE google_mail_connection DROP CONSTRAINT IF EXISTS google_mail_connection_id_check;
ALTER TABLE google_mail_connection DROP CONSTRAINT IF EXISTS google_mail_connection_owner_check;
ALTER TABLE google_mail_connection ADD CONSTRAINT google_mail_connection_owner_check CHECK((id='primary')=(organization_id IS NULL));
CREATE UNIQUE INDEX IF NOT EXISTS google_mail_connection_organization_idx ON google_mail_connection(organization_id);

-- Counted per address, so one mailbox used in two places still has one limit.
CREATE TABLE IF NOT EXISTS email_sender_usage (
 day date NOT NULL,
 sender text NOT NULL,
 used integer NOT NULL DEFAULT 0 CHECK(used>=0),
 PRIMARY KEY(day,sender)
);
INSERT INTO email_sender_usage(day,sender,used) SELECT u.day,COALESCE(c.account_email,c.id),u.used FROM email_daily_usage u,google_mail_connection c
 WHERE c.id='primary' AND u.day=(now() AT TIME ZONE 'Asia/Kolkata')::date ON CONFLICT DO NOTHING;

-- Which connection a test belongs to, and whose daily limit a sent email used.
ALTER TABLE speaker_email_jobs ADD COLUMN IF NOT EXISTS connection_id text;
ALTER TABLE speaker_email_jobs ADD COLUMN IF NOT EXISTS sender text;

-- The Google account first used for this email address. If the address changes, the link starts again.
ALTER TABLE users ADD COLUMN IF NOT EXISTS google_sub text;
ALTER TABLE users ADD COLUMN IF NOT EXISTS google_email text;
COMMIT;
