CREATE TABLE IF NOT EXISTS google_mail_connection (
    id text PRIMARY KEY CHECK (id = 'primary'),
    encrypted_refresh_token text NOT NULL,
    connected_by text NOT NULL,
    connected_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);