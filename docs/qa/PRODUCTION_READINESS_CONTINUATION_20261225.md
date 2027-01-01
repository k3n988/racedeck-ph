# RaceDeck production-readiness continuation

**Review date:** 2026-12-25 (Asia/Manila)  
**Status:** **NOT READY FOR PRODUCTION**  
**Scope:** Re-check of the original production-readiness requirements against the current code, tests, and earlier `PRODUCTION_READINESS_REPORT.md`.

## Status key

- **Implemented:** The feature or safeguard is present in code.
- **Partial:** The feature exists, but one or more required behaviors or tests are missing.
- **Unverified:** No sufficient test or runtime evidence was available in this environment.
- **Pending:** A product, legal, environment, or deployment input is still required.

“Implemented” does not mean every user role, failure mode, or viewport has been browser-tested.

## Feature-by-feature checklist

### Public website and participants

| Feature | Status | Evidence and remaining check |
|---|---|---|
| Landing page and event discovery | Partial | Public E2E checks `/` and `/events`; event data/filter variants need fixture-backed browser coverage. |
| Public event details, partners, posters, and responsive layout | Partial | One event detail layout is covered by Playwright. Additional event states, uploads, and viewport combinations are unverified. |
| Login and required-field feedback | Partial | Browser-side empty-field validation is covered; successful and expired-session flows need isolated authenticated browser tests. |
| Forgot/reset password and organizer registration/invitation | Partial | Routes and APIs exist; end-to-end email/identity completion and failure recovery are not covered in this run. |
| Registration category and participant details | Partial | Browser test covers selecting category, participant fields, review, and returning to edit; full server validation and submission are unverified. |
| Custom registration fields and file uploads | Partial | Upload route has signature/type/size/event/field checks and quota tests. Local database/RPC enforcement and the browser workflow await local Supabase. |
| Waiver acceptance | Partial | Registration browser test checks acceptance and review; complete submit and persisted acceptance need local fixture coverage. |
| Checkout, payment, expiration, and webhook transitions | Partial | Unit/integration contract tests cover pricing, concurrency, signatures, idempotency, and status rules. Full checkout and webhook browser lifecycle is unverified. |
| Order/registration confirmation email and QR ticket PDF | Partial | Rendering and route tests exist; delivery with isolated SES and participant download/claim flow were not browser-tested here. |
| Public results | Partial | Empty/unpublished and privacy behavior have tests; populated published result data and filters need fixture-backed browser verification. |
| Certificate link and verification/download | Partial | Certificate rendering and token logic have unit coverage; participant access, revocation, and download need authenticated/browser coverage. |
| Contact, public support, legal pages, and sample verification | Partial | Routes exist; feature-specific workflow coverage is limited. |
| Participant portal UI | Pending scope confirmation | No participant portal page route was found; ticket and receipt access are API routes. Confirm whether a separate portal is a product requirement. |
| Privacy retention and DPO publication details | Pending release blocker | The privacy page says category-specific retention periods and the designated DPO contact are not approved/published. These require real business/legal facts before release. |

### Organizer portal

| Feature | Status | Evidence and remaining check |
|---|---|---|
| Dashboard and event list/create | Partial | Routes and server-side actions exist; complete create/edit/publish workflow and responsive browser coverage are missing. |
| Organizer registrations and registration detail | Partial | Route/API and calculation coverage exists; filtering, role-based actions, and complete browser workflow need synthetic fixtures. |
| Payments, payout records, and payment profiles | Partial | Payment calculations and APIs have tests. Payment-profile dirty-form guard is implemented; sensitive save/failure and role workflows await browser verification. |
| Organizer reports | Partial | Pagination and calculations exist; high-volume latency and totals need local data-volume profiling. |
| Organization details | Partial | Explicit save/validation exists; shared unsaved guard is implemented, but browser navigation and logo-upload interactions remain unverified. |
| Team and staff management | Partial | Management routes/UI exist; role/action matrix and mutation failure behavior need isolated browser tests. |
| Account settings | Partial | Profile form uses the shared guard; account security, password, email, and avatar flows are not fully browser-tested. |
| Organizer issue reporting and replies | Partial | APIs and validation exist. Sidebar issue polling was decoupled from pathname changes; runtime request/timing measurement is pending. |

### Event Workspace

| Section | Status | Save/navigation and verification notes |
|---|---|---|
| Overview | Partial | Persistent workspace shell and event summary context are present; page-specific data is fetched separately. Browser timing is unavailable. |
| Event Details | Partial | Shared save/discard guard is implemented for form drafts. Poster/logo operations remain separate persisted actions; dialog, validation, and navigation need browser verification. |
| Categories & Pricing | Partial | Shared guard covers the category draft modal and preserves immediate activation/deletion. Modal dismissal, save failure, and navigation need browser verification. |
| Registration Form | Partial | Shared guard covers personal-field and custom-field drafts; network failures preserve input. Immediate option actions remain separate mutations; browser interactions need verification. |
| Waiver | Partial | Shared guard covers waiver draft save/discard; activate/retire are separate actions and do not silently discard the draft. Browser verification remains. |
| Race Kit | Partial | Shared guard covers the active config or item draft, including variant/slot/delivery-rate and staged-image edits. Status/delete remain immediate. Browser behavior and orphaned uploaded assets after a later save failure remain to verify. |
| Additional Merchandise | Partial | Shared guard covers changed product drafts and the Add Merchandise modal; immediate availability/remove actions remain. Browser navigation, image failure, and multi-draft save need verification. |
| Email Reminders | Partial | Shared guard covers saved reminder drafts. Actual SES delivery and save/discard browser behavior remain unverified. |
| Certificates | Partial | Editor, PDF, and custom navigation guard exist; browser Back, responsive interaction, and issuance/download workflow remain unverified. |
| Registrations | Partial | List/detail operations and APIs exist; staff/organizer mutation matrix and browser failure states need coverage. |
| Promo Codes | Partial | CRUD/activation actions exist; multi-step editor dismissal and failure recovery need browser coverage. |
| Bib Management | Partial | Assignment tests exist; large-list performance, concurrency, and all role actions need fixture-backed verification. |
| Kit Claiming | Partial | Claiming logic has tests; authenticated scan/claim workflow and duplicate/concurrent scans need local browser/integration runs. |
| Results | Partial | Result routes and trend tests exist; import/publish/reject and large-result workflows need browser coverage. |
| Reports | Partial | Eleven report datasets are fetched concurrently and paginated in 1,000-row pages, then aggregated in Node. No high-volume baseline was measured. |
| Settings | Partial | Shared unsaved guard and save verification exist; browser Back and dialog interactions remain unverified. |
| Preview appearance | Partial | Shared guard covers draft appearance save/discard. Browser back, responsive editor behavior, and save failures remain unverified. |
| Workspace navigation/loading shell | Implemented, not fully measured | Organizer and event layouts persist across sections; event summary fetch is keyed to event ID rather than pathname. Actual navigation timing is pending local browser profiling. |

### Super Admin

| Feature | Status | Evidence and remaining check |
|---|---|---|
| Dashboard and pending organizer approval | Partial | Approval now catches network/non-JSON/API failures, locks duplicate actions, and reports success/error; browser and role testing remains. |
| Audit logs | Partial | List/detail routes exist; search/filter and authorization matrix need browser coverage. |
| Event review, archive, and deletion | Partial | Routes and confirmation actions exist; full confirmation/error/recovery browser coverage is missing. |
| Organizer review, invitations, and role management | Partial | Routes and forms exist; expiry, concurrent actions, and complete role matrix remain unverified. |
| Participant records | Partial | Admin routes exist; sensitive-data access controls need fixture-backed role testing. |
| Transactions, refunds, reconciliation, and payment operations | Partial | Core financial tests/webhook contracts exist; complete sandbox/reconciliation workflow is not covered. |
| Platform fee configuration | Partial | Versioned fee save/reload is in E2E coverage; shared unsaved guard replaces duplicate native guard, preserving fee confirmation. |
| Email queue, delivery details, and test send | Partial | Mocked route/template tests exist; SES credentials are intentionally not used in automated tests. |
| Issues and support cases | Partial | Status/message APIs exist; full admin response workflow and attachment security need browser coverage. |
| General, email, payment, security, maintenance, and health settings | Partial | Pages/routes exist; not every mutation and failure case has browser coverage. |
| Super Admin responsive and accessibility review | Unverified | Prior report covered basic route access; a current comprehensive responsive audit was not run. |

## Cross-cutting requirements

| Requirement | Status | Current finding |
|---|---|---|
| Central unsaved-change behavior | Partial | Shared guard now covers account/profile, organization, payment profile, event settings, financial fees, Event Details, Categories & Pricing, Registration Form, Waiver, Race Kit, Merchandise, Email Reminders, and Preview drafts. Certificate settings has its own guard. Browser Back/popstate and all headed save/discard interactions remain unverified; some other workflow forms may still need coverage. |
| Save/discard and validation | Partial | Guarded pages use true success results and restore saved baselines. Not all editable screens use the shared dialog; immediate mutations should keep their own confirmation and pending state. |
| Mutation pending state and feedback | Partial | Pending organizer approval failure handling was improved. All admin/workspace mutations still need the route-by-route failure audit and browser testing. |
| Authorization and tenant isolation | Partial | Earlier read-only security review found no immediate bypass in reviewed auth/payment paths; this environment could not run Supabase RLS/integration checks. |
| Upload security and quota | Partial | Signature, extension, MIME, 10 MB limit, event field ownership, and 30/hour IP quota are implemented. The quota RPC migration is not applied; request body parsing still relies on multipart parsing after a content-length check. |
| Encoding | Partial | Confirmed mojibake and FAQ bullet issues were fixed. The source scan found no remaining `â`, `Ã`, or `Â` sequences; database records/exports were not destructively changed or comprehensively sampled. |
| Email/PDF reliability | Partial | Template/route/PDF tests pass; end-to-end SES attachment delivery and duplicate delivery behavior require isolated provider/staging verification. |
| Lint warnings | Partial | Unsupported group `aria-required` and hook dependency warnings were fixed. Full lint passes with 20 `<img>` warnings on dynamic storage, signed URLs, and local blob/crop previews; warnings remain visible because blanket `next/image` conversion could break these sources without host/fallback visual testing. |
| Skipped PayMongo sandbox test | Intentionally skipped | `tests/paymongo.sandbox.integration.test.ts` makes a real PHP 1 sandbox checkout and is gated on `PAYMONGO_SANDBOX_SECRET_KEY`. Do not enable without an isolated `sk_test_` key and explicit sandbox approval. It does not cover webhook lifecycle. |

## Performance findings

- The issue badge used to refetch `/api/organizer/issues` on every pathname change and recreate its 60-second timer. The effect is now organization-scoped, retaining initial/60-second and `racedeck:issue-read` refreshes. This removes one predictable request per in-shell path change; no end-to-end latency measurement was possible.
- Event Workspace and organizer shells are persistent layouts. The event summary fetch is not keyed to pathname, so it is not repeated for each section transition. Page-local requests remain necessary for section data.
- The event reports API runs 11 dataset fetches concurrently, but pages through all rows and aggregates in Node. Do not replace this with SQL aggregation until local high-volume data, output equivalence, and before/after timings are available.
- No database-backed before/after measurements were produced because Docker and the Supabase CLI are absent in this environment.

## Verified checks in this continuation

- `npm run typecheck`: passed after all current form-guard and lint fixes.
- `npm run lint`: passed with 20 reviewed dynamic-image warnings and no lint errors.
- Full Vitest suite: **55 passed, 1 skipped; 391 tests passed, 1 skipped**. The skipped case is the real PHP 1 PayMongo sandbox checkout gated on an isolated `PAYMONGO_SANDBOX_SECRET_KEY`.
- `npm run build`: passed after all current changes; Next lint emitted the same 20 reviewed dynamic-image warnings.
- `git diff --check`: passed in completed batches; rerun before sign-off.
- Supabase integration and Playwright E2E: not run in this environment. `docker` and `supabase` commands are not installed/available.

## Safe local Supabase and Playwright procedure

Run from the repository root in PowerShell after Docker Desktop and the Supabase CLI are installed and running. The repo already has `supabase/config.toml`; do not run `supabase init` again.

```powershell
supabase start
supabase status
npm run qa:setup
npm run test:integration
npm run test:e2e
```

`npm run qa:setup` verifies loopback Supabase, applies migrations using `supabase db push --local`, and seeds deterministic synthetic QA accounts/data in ignored `.env.playwright.local`. Do not print or commit that file. The E2E global setup starts its own QA Next server on `127.0.0.1:3001`; stop `npm run dev:qa` first if it is running. For visible interactive QA, use `npm run dev:qa` and a named Playwright CLI session against `http://127.0.0.1:3001`; stop it before the automated E2E command. Payment, email, and cron secrets are blanked by QA startup scripts. Keep tests on loopback and do not use production accounts/data.

## Quota migration application procedure

The current workspace has neither the `supabase` CLI nor Docker available, so local replay and migration verification were not run. The new migration remains unapplied remotely.

1. Start the local stack and run `npm run qa:setup`; this applies the full pending migration chain locally and seeds isolated synthetic data.
2. Review the migration file and local Supabase tests before considering a hosted application.
3. In a separate terminal, explicitly target the expected project and inspect the dry-run output:

```powershell
supabase db push --dry-run --remote=<EXPECTED_PROJECT_REF>
```

4. Confirm the reported target and every pending migration. Do not continue if the project ref or migration list is unexpected. A hosted push requires explicit authorization; after authorization, run:

```powershell
supabase db push --remote=<EXPECTED_PROJECT_REF>
```

Do not add `--yes` or apply a remote migration from this review. After any authorized hosted application, verify migration history and the quota RPC/table grants using read-only checks. Recovery should be a reviewed compensating migration; do not reset a hosted database.

## Remaining release gates

1. Obtain and publish the approved category-specific retention schedule and designated DPO contact in the privacy notice.
2. Apply and verify the upload quota migration in isolated local Supabase; then run `npm run test:integration` and Playwright desktop/mobile tests.
3. Complete the remaining draft/form guard review (including Event creation and any Super Admin draft forms), and verify browser Back, dismissal, validation failure, and save failure in headed local tests.
4. Measure Event Workspace navigation and the reports endpoint with representative synthetic volumes; preserve result equivalence before making query changes.
5. Decide whether to run the intentionally gated PayMongo sandbox checkout with an isolated test key; add webhook lifecycle coverage separately if needed.

No remote migration, deployment, or commit was performed as part of this continuation.
