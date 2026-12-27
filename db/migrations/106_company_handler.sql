-- The one manager whose Google address sends a company's emails. Chosen by the website admin.
BEGIN;
ALTER TABLE organizations ADD COLUMN IF NOT EXISTS mail_handler_id text REFERENCES users(id) ON DELETE SET NULL;
UPDATE organizations o SET mail_handler_id=(SELECT u.id FROM users u WHERE u.organization_id=o.id AND u.role='company_admin' AND u.status='active' AND u.verified ORDER BY u.created_at,u.id LIMIT 1) WHERE o.mail_handler_id IS NULL;
COMMIT;
