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

## Theme (2026-12-25 redesign)
`src/styles/theme` is the source of truth for colors, type, cards, buttons and motion; change the look there, not in the older layout files. White cards with one hairline border on a light grey page, 14px gaps, Figtree type, green for actions, pink only for accents. Events without a banner use the category illustration in `src/features/events/event-artwork.tsx`. On phones the menu is a bottom tab bar. Motion is short, explains something (progress, saving, success) and is switched off for people who prefer reduced motion.

**Color and motion (requested 2026-12-25; replaces the earlier "restrained color, no gradients" rule).** Each event category and each number card has its own shade family, defined in `src/styles/theme/color-motion.css`. Green and pink still lead. Artwork, the page background and the landing ribbon move continuously; anything clickable never moves on its own, it only reacts to the mouse. Always keep the "Turn animations off" switch and the reduced-motion rules working.

**Black and silver palette (requested 2026-12-25; replaces every earlier color rule).** The whole site uses black, silver borders, grey and transparent black glass. Text is white or pink only (white may be slightly transparent for secondary text). Charts use silver and grey, with pink for the value that needs attention. Exceptions: QR codes stay black on white so phones can scan them, people's own photos and event banners keep their colors, and printed certificates are black on white paper.

**Blue accents (requested 2026-12-25).** Blue joins the black and silver palette on about a third of the accents: main buttons, the selected menu item and tab, every third number card, hour charts, "present" attendance, calendar event days and parts of the artwork. Text is still white or pink only.

**Solid white and maroon (requested 2026-12-25).** Use solid white for one number card in three, date badges, "Registered" labels and the Log in button, always with dark maroon text on it. Use maroon for cancel, suspend and delete actions, pending or cancelled labels and the landing ribbon.

**Vintage paper (requested 2026-12-25; replaces the black surfaces).** Everything that was black is aged, slightly yellow paper with a visible grain. Text is dark maroon on paper and white, and white on blue or maroon; links are deep pink. Blue, maroon, solid white and the motion rules stay as described above.
