# Senior QA/QC — batch 2: lifecycle and end-to-end data integrity
This register records distinct code-level issues, not a count of tests. Changes await CI. Batch 1 has already passed and merged.

## Platform / country administration
1. Null or array action bodies returned server errors instead of validation responses.
2. Invalid argument shapes were silently accepted.
3. Empty login passwords consumed expensive authentication work.
4. Unverified accounts with old sessions were not denied consistently.
5. Malformed stored password hashes could throw on comparison.
6. Organization domain regex accepted invalid DNS labels.
7. Company status toggles were non-idempotent, so repeated requests could undo suspension.
8. Organization suspension left old sessions usable after reactivation.
9. Account status toggles had the same retry problem.
10. Account suspension left sessions valid after reactivation.
11. Root password resets on non-EMP IDs had no expiry.
12. Manager invitation allowed malformed email and truncated country codes.
13. Application null/array payloads produced misleading database setup errors.
14. Application website accepted invalid protocols or credential-bearing URLs.
15. Application contact phone lacked validation.
16. Application approval malformed JSON was not handled.
17. Registration email validation diverged from other workflows.

## Manager / state administration
1. State manager uses employee base role; private-attendee masking removed required roster records.
2. State manager contact fields were redacted even though roster management needs them.
3. Malformed speaker data could crash saveEvent.
4. Unrecognized event category/format passed API validation.
5. Invalid start/end/deadline accepted by date comparisons.
6. Invalid SDG IDs and nonboolean waitlist flags allowed.
7. Excessive event capacity accepted in shared validation.
8. Meeting URL validation allowed embedded credentials or invalid URLs.
9. Cancelled events could be edited or resurrected through saveEvent.
10. Published events could be demoted to draft, hiding active registrations.
11. Status/date checks were not rechecked under event row lock.
12. Managers could remove historical participants, invalidating verified records.
13. Cancellation could promote a waitlisted person after the event starts.
14. Suspended or unverified employees were eligible for waitlist promotion.
15. Manager CSV export missed whitespace-prefixed formula injection.

## Employee
1. Direct RSVP request to another country's country-wide event bypassed scope.
2. Meeting join URLs were included in unregistered employee snapshots.
3. Hidden/out-of-scope registration user identifiers leaked in employee snapshots.
4. Malformed privacy preference silently toggled visibility off.
5. Long profile fields silently truncated.
6. Password change permitted arbitrarily large passwords.
7. Full event without waitlist rendered a disabled Join waitlist button.
8. In-progress events were incorrectly counted as past.
9. View-all registrations could remain filtered by unrelated old search.
10. Availability filter/reset did not reset pagination.
11. Waitlisted users received confirmed-event browser reminders.
12. Waitlist opportunities described as spots open.
13. Calendar month/grid was inconsistent across device timezones.
14. Local demo waitlist promotion ignored suspended users.
15. Malformed registration body could crash OTP registration flow.

Remaining high-risk areas for deeper testing: concurrent attendance and certificate mutations, credential rotation races, eligibility of walk-ins, signup-to-hierarchy assignment, partial failure on external email, media upload limits and resource cleanup, cross-device alerts, accessibility and full real-manager browser journeys. Do not claim a full audit or 300 fixes until demonstrated.

## Reconciled release
Rebased the compatible changes onto main after PR23, retaining CRUD, certificate, compact editor and QR. Previously implemented lifecycle guards are preserved, not duplicated. The original 47 entries are a source-level audit inventory; the final diff and CI determine what is actually changed. The old PR20 had failed TypeScript checks and is superseded by the reconciled branch.
