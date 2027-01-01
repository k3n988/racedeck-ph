# Organizer and Super Admin portal audit

**Date:** 2026-12-27 (Asia/Manila)  
**Result:** The local QA stack, database-backed tests, and full desktop/mobile browser regression now pass. This is not production sign-off: live PayMongo and SES integrations remain unverified, and the reviewed migration has not been applied to the hosted database.

## Scope and agents

- Root agent: integrated implementation and quality gates.
- `portal_browser_qa`: initial attempt was blocked while the local Docker/Supabase stack was unavailable. Root later started the isolated stack and completed local browser QA.
- `portal_security_review`: reviewed avatar storage access, presence endpoints, tenant scope, and the service-role-only auth lookup RPC. No blocking finding remained after hardening.
- `portal_ux_review`: reviewed source-level avatar/status behavior and responsive layouts. Browser rendering was unavailable.
- `portal_performance_review`: reviewed team member/profile lookup and presence polling; found the sequential global Auth scan described below.
- `admin_functional_review`: static Super Admin route/authorization and coverage review.
- `workspace_functional_review`: static Organizer/Event Workspace workflow and coverage review.
- `integrated_code_review`: read-only review of the integrated diff; no blocking correctness or security issue found.
- Root completed a headed Playwright CLI visit to the local public experience and ran the automated desktop/mobile E2E suite against synthetic loopback data.

## Implemented changes

- Added a shared `ProfileAvatar` component with an initials fallback when private signed image URLs are absent or fail to load. Wired it into the Organizer account view, shell menu, Staff Members table, Organizer Audit History, and Super Admin Audit Logs.
- Replaced the Staff Members membership-only status display with separate membership state and live `Online now` / `Offline` presence. Organizer sessions heartbeat every 45 seconds; the Team Members page refreshes presence every 30 seconds and treats activity within 120 seconds as online.
- Added a service-role-only, RLS-protected presence table and a database heartbeat function with a 30-second write cooldown.
- Removed sequential paging through up to 50,000 Supabase Auth users from the Organizer team page. It now looks up organization members in batches of 500 through an organization-scoped service-role RPC.
- Replaced the Super Admin role-assignment route's global sequential Auth user scan with a bounded, service-role-only email lookup RPC.
- Added route tests for presence auth, inactive/cross-organization denial, organization-scoped results, and authenticated heartbeat attribution; added role assignment lookup/permission/invite failure tests.
- Updated `tests/COVERAGE.md` to record the new Team and Audit coverage and the migration dependency.

## Checks performed

| Check | Result |
|---|---|
| `npm run qa:setup` | Passed against local Supabase; applied one pending migration locally and seeded synthetic QA data. No hosted database was targeted. |
| `npm test` | Passed: 62 files passed, 1 skipped; 424 tests passed, 1 skipped (PayMongo sandbox). |
| Focused presence/admin route tests | Passed: 9 tests. |
| `npm run test:integration` | Passed: 3 files, 16 tests against local Supabase. |
| `npm run test:e2e` | Passed: 38 tests across Chromium desktop and mobile, including fee settings, unsaved navigation, draft creation, publish workflow, organizer portal routes, registration safeguards, and public experience. |
| `npm run typecheck` | Passed after the production build finished. An initial concurrent run overlapped with Next.js regenerating `.next/types` and failed with missing generated type files; rerunning serially passed. |
| `npm run lint` | Passed, with existing `<img>` optimization warnings in several pages/components. |
| `npm run build` | Passed; Next.js lint/type validation completed. Webpack emitted a non-fatal dependency snapshot cache warning. |
| `git diff --check` | Passed; Git printed line-ending normalization warnings only. |
| Playwright CLI headed session | Reached the local landing page and inspected the public event list. No credentials or production data were used. |

## Review findings and remaining coverage

- Actual E2E coverage confirms Super Admin fee settings can save and reload, authentication persists across protected routes, and unsaved-change Stay/Save/Discard plus browser Back prompts work at both viewport sizes.
- Organizer draft creation and admin review/publish flow passed in the isolated local database. The smoke suite visited all listed Organizer and Event Workspace routes at desktop and mobile sizes and found no persistent loading message or 5xx response.
- Registration UI and API safeguards were tested, but successful provider checkout/refund was not: QA deliberately scrubs provider credentials and the PayMongo sandbox test remains skipped. SES delivery was not attempted because QA disables outbound email and no safe sandbox delivery was available.
- E2E coverage does not prove persistence for every Event Workspace settings form. Results import/publish, full promo-code CRUD, and certificate crop/issue/download still need dedicated end-to-end scenarios.
- Organizer Audit History, Super Admin Audit Logs, and Staff Members tables retain horizontal scrolling at narrow widths. The Organizer Audit detail drawer also lacks an apparent focus trap and focus return; verify and address in a headed accessibility pass.
- The new Supabase migration was applied to **local QA only**. The Team Members page now depends on its auth-profile lookup RPC; online presence depends on its table and heartbeat function. It has not been applied to hosted production.
- PayMongo sandbox and SES delivery were not verified. No production database changes, payments, emails, commits, pushes, or deployments were made. Node 20 was not available in this environment; checks ran on Node 24.12.0.

## Release decision

Do not treat this audit as production readiness sign-off. Before a production release, deploy the reviewed migration through the authorized production migration workflow, verify PayMongo checkout/refunds and SES delivery in their sandbox environments, and close the remaining Event Workspace feature and responsive/accessibility coverage gaps. Production was not changed by this audit.
