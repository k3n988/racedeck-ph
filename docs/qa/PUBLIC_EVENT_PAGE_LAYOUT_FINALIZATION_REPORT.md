# RaceDeck Public Event Page Layout QA Report

**Review date:** 2026-12-15  
**Scope:** Public event details layout, shared event banner, countdown/tabs, and registration-page banner consistency.  
**Result:** Implemented and locally verified. No production data or remote services were changed.

## Changes

- Added `components/public/event-banner.tsx`, shared by public event details and registration pages. It centers the original artwork with contain fitting, extends the hero using a blurred copy of the same banner, samples a suitable tint when canvas access is allowed, and falls back to the RaceDeck slate background when unavailable.
- Moved the hero above the event profile and content columns. The two columns keep their existing proportions and top alignment; at narrow widths they stack.
- Moved the existing countdown into the content header: beside the tabs on wide screens and above them on narrower screens. The first render uses stable placeholders, then updates every second after hydration.
- Kept the three standard tabs and added tab-to-panel associations plus Arrow, Home, and End keyboard navigation. Existing saved custom tab content stays available and editable.
- Removed the ability to add new custom tabs in both Create Event and Manage Event. No existing custom tab records were removed.
- Reused the shared full-width hero on registration. Registration form, steps, validation, pricing, and checkout logic were not changed.
- Fixed a measured horizontal overflow caused by viewport width including the scrollbar; the banner now tracks the layout viewport width and responds to resize.

## Headed browser QA

Used isolated local Supabase QA data and named headed Playwright CLI sessions: `public-event-uiux`, `public-event-qa`, and `public-event-final`. No registration was submitted.

- Public details: banner placement, top-aligned profile/content columns, tab clicks, one countdown, and Register Now navigation all worked.
- Registration: shared banner rendered at viewport width; the event form loaded. Selecting a category and continuing showed participant fields. Testing stopped before submission or checkout.
- Responsive widths: 1440px, 914px, and 390px. After the fix, `documentElement.clientWidth` and `scrollWidth` matched at 1425/1425, 899/899, and 375/375 respectively; no horizontal overflow.
- Countdown hydration: reproduced a server/client seconds mismatch before the fix. After the stable initial render change, the hard-reload retest showed no hydration error.
- Tabs: Event Details, Race Mechanics, and FAQs switched content. Keyboard ArrowRight/ArrowLeft moved selected state and focus; the active panel had matching ARIA associations.
- Banner shape matrix used DOM-only inline SVGs, without file uploads or database changes: 3:1, 1:3, 4:1, 1:1, and 3:4. Each remained centered, contained, and inside the hero.
- Final headed target-page run: no console errors or warnings; registration requests succeeded and there were no failed HTTP resources.

Final screenshots are stored in ignored `test-results/`:

- `public-event-layout-after-desktop.png`
- `public-event-layout-after-mobile.png`

A true pre-implementation screenshot was not captured before changes began. The seeded local event has no stored uploaded banner, so retrieval of a real stored image and its canvas-derived tint could not be verified. The inline SVG matrix checks aspect handling only.

## Quality gates

- `npm run typecheck`: passed.
- `npm run lint`: passed with existing project-wide `<img>`, ARIA, and hook warnings.
- `npm run build`: passed; Next.js emitted existing lint and webpack cache warnings.
- `npm run test:e2e`: 14 passed across desktop and mobile. These are general auth/public smoke tests; the public details and registration interactions above were checked in the headed manual browser sessions.
- `npm test`: 24 files passed (168 tests), 1 skipped; unrelated existing failures remain in three organizer invitation acceptance assertions (400 instead of expected 200/503/403) and one organizer account profile suite that cannot load `server-only` in Vitest.
- Read-only code review: no blocking correctness/security finding. Its tab accessibility concern was addressed with panel associations and keyboard navigation.
- `git diff --check`: passed.

## Remaining limitations

Actual stored-banner image loading and adaptive-color sampling could not be exercised because the local synthetic event has no uploaded banner. A baseline screenshot from before the overall layout change is unavailable. The existing full Vitest failures are unrelated to this UI scope and still need separate triage.
