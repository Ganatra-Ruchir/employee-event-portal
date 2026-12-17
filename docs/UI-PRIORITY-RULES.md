# Portal information priority

Apply to every role and page, not only the employee dashboard.

- Dashboard: KPI summary first; analytics and trends second; daily task queue and upcoming commitments next; long histories and supplementary information last.
- Operational pages: put their primary task or frequently used list immediately after the heading; filters and actions beside the relevant content, not on another duplicate page.
- Settings, hierarchy and rare configuration belong at the bottom of navigation or in their own page.
- Each create/edit/manage action has one owner page. Dashboards may summarize items but must not repeat the management form.
- Compact spacing, responsive grids, accessible charts and honest empty states. No invented impact totals; distinguish confirmed attendance from RSVPs.
- Employee dashboard specifically: KPIs → pie attendance outcome → polar SDG engagement → monthly bar chart → registered upcoming events → contribution history. SDG engagement counts verified events by one explicit primary goal, excluding untagged events and reporting them separately. Demo goals are illustrative assignments. No database integration during the preview phase.

## Elixir visual identity

Logo colors: green #51C220, pink #EC1E82, charcoal #383536. Use light grey/white surfaces, dark accessible green for main actions, and restrained pink for navigation accents, selected secondary elements, labels and notification counts. Use darker shades for small text. Avoid blue/navy and decorative gradients. Preserve meaningful attendance, error, success and official SDG color distinctions. Keep all role layouts and single-action ownership unchanged.

## Layout density contract

Authenticated pages use all width remaining after navigation, with 14px desktop gutters and 8–10px mobile gutters; do not reintroduce centered maximum-width wrappers. Use 10px section/grid gaps and 4px label-to-input spacing, not both a grid gap and individual field margins. Align sibling controls, left-align table text, wrap long names and protect mobile tables with local scrolling. Keep dashboard KPIs before charts and histories. Display the leading SDGs directly; remaining goals expandable without an internal scrollbar. Keep touch targets, readable line heights, chart colors and speaker photo aspect ratios intact. Narrow single-purpose security forms can remain centered for readability.

## Approved role workspace standard (2026-12-16)
Use full-width top navigation, no sidebar, compact white cards, charcoal typography and green/pink Elixir accents. Dashboard data must reflect the authorized role: state managers see their own state, company admins their assigned country, root admins platform-wide scope. Role-specific dashboards include event calendars (state/company), completed registration attendance outcomes, actual verified hours, organization/location employee distribution, relevant tasks and recent registrations. Operational pages retain their own forms and tables; dashboard links route to the single management page rather than duplicating forms. Do not display illustrative counts, invented system health or fabricated impact measures. Clearly distinguish registered employees from confirmed present attendance.

## Event workspace
Use a responsive catalogue and planning column with equal-height event cards, status tabs, grid/list/calendar views, search and capacity alerts. Keep creation in the existing event form. Duplicate only authorized events into a new unsaved draft, never copy registrations, attendance, old media references or dates. Reminders are explicitly copied, not sent. CSV reports use the filtered accessible events.

## Task and time priority (all role workspaces)
- Show what the role can act on right now, before long history or configuration. On event lists show running published events first, then upcoming published events earliest-first, completed history newest-first, drafts and cancelled records last. Explicit status filters still reach all records.
- Attendance operational order: in progress, upcoming within seven days (earliest first), completed with unsubmitted attendance (most recent first), later upcoming events (earliest first), then submitted history. Label live, upcoming, pending and submitted distinctly. Never represent unmarked attendance as absent before submission.
- A manager's published-event attendance page is the single owner of roster, contribution and certificate-template management. Event detail links to attendance; draft event templates may be prepared before publication from draft detail. Country and state administrators can configure certificates only within assigned event scope. Employees see their own eligible certificates, not a template editor.
- Employee home defaults to registered live/upcoming commitments when present, with discovery available otherwise; preserve dashboard KPI/chart ordering.
- Verify the ordering with mixed dates and scopes and verify the state-manager certificate upload-to-employee-download journey in browser tests.
