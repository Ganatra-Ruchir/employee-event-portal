# Role quality audit — batch 1 (2026-12-16)
Scope: actual EVS code and production hierarchy duplicate inspection; this is not a claim that 300 defects have been fixed. All changes are gated on CI. The browser audit covers four roles and four widths; source checks and HTTP integration checks are different from manual user journeys.

## Admin (country/root)
- Case/whitespace duplicate state names accepted by old SQL; serialize country writes and compare normalized names.
- Branch duplicates also accepted with case changes; same validation.
- Generic action menu allows confusing state/admin workflow; separate state creation then explicit state administrator step.
- State name cannot be corrected; scoped rename preserves IDs/references.
- Branch name cannot be corrected; scoped rename.
- Existing duplicate names indistinguishable; flag existing duplicates. Production query confirmed Bihar (two assigned accounts, one branch) and bihar (none); leave records unchanged pending explicit data reconciliation.
- State-admin name/email/department/title/phone editing unavailable; add scoped edit controls.
- State-admin suspension/reactivation and reset unavailable; add confirmed actions and session revocation.
- Invalid email like user@bihar accepted by HTML type=email; shared server/client validation and approved domain hints.
- Invalid state/branch references previously failed only at DB constraint; explicit lookup.
- Country codes silently truncated; reject invalid values.
- Malformed JSON and arrays; clear validation before writes.
- Hierarchy event KPI counted only registered events; explicit owned published monthly event count.
- Search states and meaningful empty state; visible form labels and focused editor.
- One-time credentials copy and hide; report saved-but-refresh-failed separately.

## State manager
- Employee directory exposed internal UUIDs instead of location names.
- Search left hidden employee edit state open; reset search selection.
- Unbounded edit inputs; match server constraints.
- Native browser password/suspension confirmations replaced with shared accessible confirmation.
- Attendance UI included explicitly different-country events; filter and reject country mismatch in API.
- GET attendance lists/marks/submissions/walk-ins/impact leaked explicitly different-country event data; add country predicates.
- Unmarked participants shown as absent before submission; distinguish unmarked.
- Unchecked roster submitted without deliberate confirmation; explicit count confirmation.
- Malformed non-boolean presence silently mapped to absent; reject.
- Blank or nonnumeric volunteer minutes converted to 0; strict numeric input.
- Verify-hours endpoint inaccessible from attendance UI; expose per-present employee editor after completed-event attendance submission.
- Unsaved hours/back navigation; discard confirmation.
- State dashboard upcoming events included other states; scope filter.
- Attendance display timezone inconsistent; IST.
- Phone input length constrained.

## Employee
- Ineligible/incomplete contribution rows shown as verified; filter using shared eligibility plus event end.
- Quarter calculation used device timezone; IST boundaries.
- Impact month calculations used device timezone; IST.
- Waitlisted events suggested again as new opportunities; exclude existing waitlist.
- Events with open waitlist omitted from suggestions; include legitimate waitlist opportunities.
- Goal allowed decimal via non-UI path; enforce whole number.
- CSV formula injection check missed whitespace-prefixed formulas; improve.
- Existing profile and certificate eligibility retained; no new public employee details.

Next audit batches: root/country account and company lifecycle, role transitions, invitations, all event and roster mutations; manager attendance corrections, certificate issuance and failure recovery; employee signup/authentication, account/profile, navigation, registrations, waitlists, calendar, badges, documents, accessibility and responsive interaction. Validate each finding with a specific repro and regression check; do not count test cases as distinct defects.
