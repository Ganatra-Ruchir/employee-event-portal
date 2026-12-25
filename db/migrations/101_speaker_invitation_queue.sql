-- Private invitation data; never embed email addresses or tokens in event payload.
CREATE TABLE IF NOT EXISTS speaker_invitations (
 id text PRIMARY KEY,
 event_id text NOT NULL REFERENCES events(id) ON DELETE CASCADE,
 speaker_id text NOT NULL,
 recipient_email text NOT NULL,
 token_hash text UNIQUE,
 expires_at timestamptz,
 response text NOT NULL DEFAULT 'pending' CHECK (response IN ('pending','accepted','declined','discussion','revoked')),
 responded_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(event_id,speaker_id)
);
CREATE TABLE IF NOT EXISTS speaker_email_jobs (
 id text PRIMARY KEY,
 invitation_id text NOT NULL REFERENCES speaker_invitations(id) ON DELETE CASCADE,
 dedupe_key text NOT NULL UNIQUE,
 status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','sending','sent','failed','uncertain','superseded')),
 attempts integer NOT NULL DEFAULT 0,
 available_at timestamptz NOT NULL DEFAULT now(),
 sent_at timestamptz,
 provider_message_id text,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS speaker_email_jobs_ready ON speaker_email_jobs(available_at) WHERE status='queued';
