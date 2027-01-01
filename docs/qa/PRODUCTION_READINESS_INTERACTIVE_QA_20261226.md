# RaceDeck production readiness QA

**Date:** 2026-12-26  
**Environment:** Node.js 20.19.6, isolated loopback Supabase, local production-mode QA build  
**Decision:** **Not ready for production**

## Scope and team

No production database, payment provider, email provider, or deployment was used. Publishing coverage used a synthetic event in local QA and archived/removed it after the test.

Specialized agents used:

- `auth_session_fix` and `logout_fix`: traced and fixed GET logout being triggered by Next.js link prefetch; changed sign-out to same-origin POST and added route tests.
- `logout_review`: reviewed the sign-out flow and origin checks for security.
- `fee_unsaved_debug`: corrected the stale fee settings view after in-app navigation and normalized reminder payment relation shapes.
- `journey_coverage`: added draft-creation and setup-blocked participant registration coverage.
- `workspace_smoke`: added Organizer Portal/Event Workspace route checks and synthetic publish coverage.
- `unsaved_debug` and `back_guard_fix`: investigated browser Back protection; no safe supported App Router interception was found.

## Changes in this QA pass

- Admin and organizer sign-out now uses explicit POST. GET `/auth/logout` returns 405; sign-out clears only the current browser session.
- Fee settings refresh from the authorized no-store API when the settings screen mounts, unless the user has already edited the form.
- Reminder eligibility accepts Supabase payment relations returned as an object, array, null, or missing value while preserving refund exclusions.
- Added browser coverage for authentication, fee settings, guarded navigation, organizer draft creation, event review/publishing, participant setup-blocked checkout, public event flow, and workspace route loading.
- Existing user edits to event detail/registration pages and QA scripts were preserved.

## Checks

| Check | Result |
|---|---|
| Node runtime | Node 20.19.6 used for build and browser runs |
| TypeScript | Passed (`tsc --noEmit`) |
| ESLint | Passed; existing `<img>` optimization warnings remain |
| QA production build | Passed; Next recommends optional `sharp`; Supabase SDK warns Node 20 is deprecated |
| Full headed Playwright | 38 tests passed across desktop and mobile. Two dirty browser Back cases are marked expected failures and still reproduce the missing warning. |
| Event Workspace route smoke | 2/2 passed after the reminder fix |
| Synthetic create/review/publish flow | 2/2 passed; the event was archived/hidden in local QA cleanup |
| `git diff --check` | Passed |
| Vitest unit and Supabase integration suites | **Not run:** Vitest/esbuild fails before loading config with `Cannot read directory "../..": Access is denied.` No unit or integration test result is claimed. |

## Coverage and remaining blockers

1. **Dirty browser Back still leaves without the unsaved-changes prompt.** Save, Stay, and Discard work for in-app navigation on desktop and mobile. Next.js 14 App Router has no supported `beforePopState`-style hook; the capture listener did not intercept Back, and no synthetic history workaround was added.
2. **Successful participant payment is unverified.** Browser tests cover the registration steps and confirm that an unapproved payment method is rejected without writing registration or payment rows. No PayMongo sandbox credentials or merchant setup were available, so no charge, refund, or provider settlement was attempted.
3. **Production email delivery is unverified.** Tests did not send through SES or verify Gmail delivery. The reminder page and local rendering path were checked; no real email was sent.
4. **Registration/payment rate limiting needs review.** The repository has rate limits for support cases, admin test email sends, and organizer issue reports, but no application-level limiter was found on participant registration/payment endpoints. Deployment WAF policy was not available to verify.
5. **Workspace action coverage is not exhaustive.** The suite checks the available Organizer Portal and Event Workspace routes, plus create/publish, but does not exercise every operation on every workspace page.
6. **Unit and integration gates remain unverified.** Vitest did not start because esbuild could not access the workspace parent directory. The new reminder relation unit cases therefore have type/build validation and browser route coverage, but no Vitest execution result.

## Production readiness

Do not deploy based on this QA pass. The fee/session failures and Event Workspace reminder 500 are fixed and pass browser regression. Release remains blocked by unsaved browser Back behavior, unavailable payment/email sandbox verification, missing registration/payment rate-limit evidence, and the unexecuted unit/integration suites. No production migration or deployment was performed.
