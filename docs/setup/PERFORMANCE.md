# EVS performance release
- Deferred role dashboards, event workspaces, directories and editors into separate client chunks.
- Reused a lightweight MiniCalendar rather than importing the whole employee dashboard into other workspaces.
- Deduplicated concurrent authenticated snapshot GETs, not persisted across requests. Refreshes skip hidden tabs and active writes, and stale poll responses are discarded.
- Initial database GET joins the session and membership in one query. Snapshots select only user fields needed by the portal and skip non-root invitation queries.
- Catalogue cover images are static, lazy and 640px for sample thumbnails; detailed pages retain speaker slides and larger media. No object-storage security change.
- Grid/list rendering is bounded to 12 events at a time, with Show more; filters and calendar retain the full accessible collection.
- Scope and authentication checks remain server-side. Never cache authenticated responses publicly.
## Baseline
Production database contained 13 event records with 9,662 bytes of payload text and no inline banner images at audit time. This is not a network or page load timing measurement. Browser CI covers role navigation and responsive layouts; validate actual authenticated production load times independently.
