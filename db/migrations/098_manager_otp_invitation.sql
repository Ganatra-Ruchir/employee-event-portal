-- Email-bound manager invitation metadata; old invitations do not grant automatic manager access.
ALTER TABLE invitations ADD COLUMN IF NOT EXISTS manager_name text;
ALTER TABLE invitations ADD COLUMN IF NOT EXISTS country_code text;
