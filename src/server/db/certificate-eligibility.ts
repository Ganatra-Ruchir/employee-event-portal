// Shared by the employee list and certificate page. Aliases: e = events, c = v3_contributions.
export const certificateEligibilitySql = `e.status='published'
 AND e.ends_at<=now()
 AND EXISTS (SELECT 1 FROM v3_attendance_marks a WHERE a.event_id=e.id AND a.user_id=c.user_id AND a.status='present')
 AND EXISTS (SELECT 1 FROM registrations r WHERE r.event_id=e.id AND r.user_id=c.user_id AND r.status='going')
 AND EXISTS (SELECT 1 FROM v3_memberships m JOIN users u ON u.id=m.user_id AND u.organization_id=m.organization_id WHERE m.user_id=c.user_id AND m.organization_id=e.organization_id AND m.level='employee' AND u.role='employee' AND u.verified=true AND u.status='active' AND u.must_change_password=false)`;
