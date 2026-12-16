# Interaction and navigation contract
- Navigation routes are permission-filtered, canonical and same-origin. Signed-out visitors to known protected pages see login without losing the requested path. On successful login, open the permitted destination; forbidden pages return to overview. Invalid event IDs return to Events.
- Event details use /events?event=<id>; Back to events pushes a new list entry without destroying detail history; browser Back/Forward and refresh restore the appropriate authorized view.
- Event editors are transient. Cancel/Back prompts when dirty; when opened from event details it returns to details, otherwise to the event catalogue. Unsaved forms are not persisted on reload.
- Attendance card opens scoped roster. Back resets event search and draft state; warn before discarding remote changes and prevent back during submission.
- Calendar export downloads .ics; Google Calendar opens a separate tab. Copy shows success or failure. No extra messages sent.
- Logout waits for server revocation and surfaces errors instead of pretending logout worked.
- Successful portal mutations invalidate the V3 workspace cache. Server-side authorization is still the final authority.
- Browser checks cover desktop hover/focus, event detail navigation/reload/back-forward, downloads, search/filter and roster navigation. Database API tests cover writes separately. Do not confuse local sample-browser tests with authenticated live production checks.
