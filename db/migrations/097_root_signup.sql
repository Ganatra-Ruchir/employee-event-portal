-- Explicit one-time owner signup gate. Empty by default; a controlled reset arms it.
CREATE TABLE IF NOT EXISTS evs_root_signup (
 singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
 allowed_email text NOT NULL CHECK (allowed_email=lower(btrim(allowed_email)) AND length(allowed_email)<=254),
 armed_at timestamptz NOT NULL DEFAULT now(),
 claimed_at timestamptz
);
