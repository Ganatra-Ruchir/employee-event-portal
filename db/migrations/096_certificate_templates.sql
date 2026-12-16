BEGIN;
CREATE TABLE IF NOT EXISTS evs_certificate_templates (
 event_id text PRIMARY KEY REFERENCES events(id) ON DELETE CASCADE,
 organization_id text NOT NULL REFERENCES organizations(id),
 created_by text NOT NULL REFERENCES users(id),
 background bytea NOT NULL CHECK(octet_length(background) BETWEEN 1 AND 3000000),
 mime text NOT NULL CHECK(mime IN ('application/pdf','image/jpeg')),
 config jsonb NOT NULL CHECK(jsonb_typeof(config)='object'),
 created_at timestamptz NOT NULL DEFAULT now()
);
COMMIT;
