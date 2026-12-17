# Mobile UI release contract

Scope: EVS authenticated mobile UI (under 768 CSS pixels). Desktop remains unchanged.

- Keep a single primary navigation system. More must not repeat primary destinations.
- Main employee screens should expose at least four complete useful content blocks at 390×844 with fixed header and bottom navigation accounted for. Empty data states must remain honest.
- Compact numeric KPI strip: target 32–40px, maximum 44px at the reference viewport.
- No unexplained vertical gaps greater than 45px between consecutive primary content blocks.
- Events: search and filters immediately below summary, at least two complete event rows visible with seeded data.
- Impact: circular attendance graphic (width and height differ by at most 1px), legend alongside, compact monthly trend.
- Certificates: at least three complete rows with seeded data, no duplicated navigation or oversized intro.
- Heading must not be obscured by sticky header; no horizontal page overflow.
- Test actual browser layout, not just DOM existence; screenshots must include mobile Home, Events, Impact, Certificates and Profile.
- Review screenshots against approved mockups before promotion. A successful build alone is not acceptance.
- Maintain accessibility, actual data, authorization and existing desktop functionality.

These checks are regression gates, not a guarantee that every future visual defect will be caught.
