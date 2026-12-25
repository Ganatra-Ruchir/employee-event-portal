-- Email worker: private speaker details, job tracking, daily quota and email history.
-- Additive only. Existing rows are kept and it can be run again safely.
BEGIN;
ALTER TABLE speaker_invitations ADD COLUMN IF NOT EXISTS speaker_name text NOT NULL DEFAULT '';
ALTER TABLE speaker_invitations ADD COLUMN IF NOT EXISTS speaker_company text NOT NULL DEFAULT '';
ALTER TABLE speaker_invitations ADD COLUMN IF NOT EXISTS talk_title text NOT NULL DEFAULT '';
ALTER TABLE speaker_invitations ADD COLUMN IF NOT EXISTS send_on_publish boolean NOT NULL DEFAULT true;
-- Raised when an invitation starts afresh, so its first email can be queued once more.
ALTER TABLE speaker_invitations ADD COLUMN IF NOT EXISTS generation integer NOT NULL DEFAULT 1;
ALTER TABLE speaker_invitations ADD COLUMN IF NOT EXISTS revoked_at timestamptz;

ALTER TABLE speaker_email_jobs ALTER COLUMN invitation_id DROP NOT NULL;
ALTER TABLE speaker_email_jobs ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'invitation' CHECK(kind IN ('invitation','revoked','event_update','cancellation','test'));
ALTER TABLE speaker_email_jobs ADD COLUMN IF NOT EXISTS event_id text REFERENCES events(id) ON DELETE CASCADE;
ALTER TABLE speaker_email_jobs ADD COLUMN IF NOT EXISTS user_id text REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE speaker_email_jobs ADD COLUMN IF NOT EXISTS recipient_email text;
ALTER TABLE speaker_email_jobs ADD COLUMN IF NOT EXISTS event_revision text;
ALTER TABLE speaker_email_jobs ADD COLUMN IF NOT EXISTS priority smallint NOT NULL DEFAULT 5;
ALTER TABLE speaker_email_jobs ADD COLUMN IF NOT EXISTS last_error text NOT NULL DEFAULT '';
ALTER TABLE speaker_email_jobs ADD COLUMN IF NOT EXISTS locked_at timestamptz;
-- Set immediately before Gmail is called: after this point a crash means the outcome is unknown.
ALTER TABLE speaker_email_jobs ADD COLUMN IF NOT EXISTS send_started_at timestamptz;
UPDATE speaker_email_jobs j SET event_id=i.event_id FROM speaker_invitations i WHERE i.id=j.invitation_id AND j.event_id IS NULL;
CREATE INDEX IF NOT EXISTS speaker_email_jobs_invitation_idx ON speaker_email_jobs(invitation_id,created_at DESC);
CREATE INDEX IF NOT EXISTS speaker_email_jobs_event_idx ON speaker_email_jobs(event_id,status);
CREATE INDEX IF NOT EXISTS speaker_email_jobs_sending_idx ON speaker_email_jobs(locked_at) WHERE status='sending';

-- One row per India-time day for the whole portal.
CREATE TABLE IF NOT EXISTS email_daily_usage (
 day date PRIMARY KEY,
 used integer NOT NULL DEFAULT 0 CHECK(used>=0)
);
-- History outlives the invitation or event it describes, so there are no foreign keys.
CREATE TABLE IF NOT EXISTS speaker_email_history (
 id bigserial PRIMARY KEY,
 invitation_id text,
 job_id text,
 event_id text,
 actor_user_id text,
 action text NOT NULL,
 detail text NOT NULL DEFAULT '',
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS speaker_email_history_invitation_idx ON speaker_email_history(invitation_id,created_at);

ALTER TABLE google_mail_connection ADD COLUMN IF NOT EXISTS account_email text;
ALTER TABLE google_mail_connection ADD COLUMN IF NOT EXISTS needs_reconnect boolean NOT NULL DEFAULT false;
ALTER TABLE google_mail_connection ADD COLUMN IF NOT EXISTS last_error text NOT NULL DEFAULT '';
ALTER TABLE google_mail_connection ADD COLUMN IF NOT EXISTS last_error_at timestamptz;
ALTER TABLE google_mail_connection ADD COLUMN IF NOT EXISTS last_success_at timestamptz;
COMMIT;
