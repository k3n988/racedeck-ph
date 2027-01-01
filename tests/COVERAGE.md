# RaceDeck automated test coverage

| Module | Existing automated coverage | Environment boundary |
| --- | --- | --- |
| Public website | Playwright checks the landing page, event-list route, results route, and login/navigation shell on desktop and mobile Chromium. | Default run uses an empty, in-memory Supabase stub; data-dependent filtering and event-detail scenarios need synthetic fixtures. |
| Participant portal | Local-Supabase integration tests cover registration/payment contracts and organizer/participant separation. | Run with `npm run test:integration` only after starting a dedicated local Supabase project. |
| Organizer portal | Organizer profile route, issue reporting, registration trend and bib-management unit/route tests. | Authenticated browser fixture is opt-in with a dedicated local/test organizer account. |
| Team and audit management | New route tests cover organizer presence authentication, active organization scoping, and heartbeat writes; audit actor photos use signed private-storage URLs. | Presence migration must be applied before UI/API presence works. Browser verification of owner/staff avatars and two-session online presence is still required. |
| Race operations | Race-kit claiming and bib assignment regression tests. | Database-backed claim flows belong in the opt-in local-Supabase suite. |
| E-certificates | Layout, category labels, safe assets, and PDF rendering tests. | Crop interaction, issuance confirmation, and download authorization need local/test event and participant fixtures before browser coverage is added. |
| Financial operations | Payment-method and calculation tests, webhook route tests, and opt-in checkout/refund local-Supabase contracts. | Sandbox payment integration is explicitly skipped unless configured; tests never call live gateways. |

Keep this map current when adding regression tests. Do not describe a smoke test as full workflow coverage. A module’s authenticated/data-mutating browser tests must use synthetic records in a dedicated local Supabase project, clean only records they create, and stub email/payment delivery.
