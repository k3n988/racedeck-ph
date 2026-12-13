# RaceDeck production readiness audit

**Audit date:** 2026-12-13 (Asia/Manila)  
**Verdict:** **Not ready for production sign-off.** The focused defects below are fixed and regression-tested, but substantial event-management workflows were not exercised, the certificate crop/output path was not validated end to end, and a late-payment edge case requires manual reconciliation.

## Scope and safety

- Local Supabase core services were verified healthy and the local QA setup used synthetic Organizer, Organizer Staff, Super Admin, event, categories, registrations, payment records, race-kit data, and certificate settings. After adding two reviewed local security migrations, local history is **80 migrations** and `db push --local --dry-run` reports **0 pending**.
- The QA app used the loopback Supabase URL/keys from the ignored `.env.playwright.local` file on `127.0.0.1:3001`; the normal `.env.local` and port 3000 environment were preserved.
- The linked project was inspected read-only before approval, then the user explicitly authorized the reviewed migration batch. Local and linked histories are now **80 migrations each**, and `db push --linked --dry-run` reports **0 pending**.
- Payment and email secrets were blank in the QA server. The registration browser flow stopped at payment selection; no payment, refund, email, certificate issue, or production mutation was performed.

## Agents and browser sessions

Used the existing project profiles for lead orchestration, development, debugging, QA, UI/UX, security review, and code review. Confirmed defects were assigned to the Debugging Agent; the final code review was read-only.

Headed Playwright CLI sessions used the isolated local app:

- `qa-audit-full-20261213`: Organizer and Super Admin workspaces, Staff permissions, public registration through payment selection, and public mobile layout.
- `qa-staff-repro-20261213`: fresh Organizer Staff login and route authorization retest.
- `uiux-prod-audit-20261213`: initial public-page desktop/mobile review. The requested independent post-fix UI/UX session could not start because the CLI daemon returned `EPERM`; the QA session performed the mobile retest instead.

## Remediations

- Added a mobile navigation disclosure and constrained the event detail hero banner to the available width. The QA headed retest at 390px found the menu visible, no document-level horizontal overflow, and event details readable.
- Added role-specific API guards: refunds and payment-webhook operations require finance/admin/super-admin; email queue processing requires admin/super-admin; support updates allow support/admin/super-admin. API guards return JSON 401/403 responses.
- Asset upload now requires and authorizes a valid `kind` query before parsing multipart data; the multipart kind must match it before database or storage access.
- PayMongo payment updates now use compare-and-set status changes. Failure events cannot downgrade successful payments; late success after a recorded failure is marked ignored with a manual-reconciliation message; late success does not restore a refunded/partially refunded payment. Regression tests cover both competing event orderings and late success after refund.
- Updated the cross-tenant integration assertion to accept the local database's explicit PostgreSQL `42501` denial as well as a zero-row result. In both cases, another organizer cannot modify the event.
- Restricted `public.expire_stale_holds()` to `service_role` and pinned its search path. The only application caller is the server-side hold-expiry cron using the admin client; anonymous or signed-in users no longer have RPC execute permission.

## Supabase migration review

- Added `supabase/migrations/20261213024631_ensure_public_rls_event_trigger.sql` to version-control the online project's existing `ensure_rls` DDL event trigger and its `public.rls_auto_enable()` helper. The migration is additive and non-destructive: it replaces the helper function with a hardened body, preserves a correctly configured trigger, creates it only when absent, and fails closed if a same-named trigger is misconfigured. If enabling RLS fails, the function rethrows so table creation aborts.
- Added `supabase/migrations/20261213040000_restrict_stale_hold_expiry_rpc.sql` to remove `PUBLIC`, `anon`, and `authenticated` execute access to the bulk hold-expiry RPC, grant it only to `service_role`, and pin `search_path` to `pg_catalog`.
- Added pgTAP coverage for both migrations. `supabase test db --local` passed **3 files / 14 tests**. `npm run test:integration` passed **15/15** after both migrations. `npm run test:e2e` passed **14/14** after the first migration; the second only tightens RPC grants and was validated by pgTAP plus integration tests.
- A fresh shadow-database replay through `supabase db diff --local --use-pg-delta` succeeded after the RLS migration, providing clean migration-chain validation without resetting the shared local database. The second migration only modifies function ACL/configuration. The existing local database contains representative non-QA records, so it was intentionally not reset. Neither migration transforms or deletes existing rows.
- The pre-application local-to-linked comparison found no table, index, policy, or event-trigger object differences; the RLS helper body and stale-hold function ACL/search path were the reviewed differences. Other pre-existing function-definition and broad default-privilege/GRANT/REVOKE differences were not bundled. Post-application catalog checks confirmed the linked RLS trigger, fail-closed helper, and intended hold-expiry grants/search path.
- Read-only Supabase advisors reported policy/performance pattern warnings and, before the second migration, the mutable search path on `expire_stale_holds()`. The linked catalog review also found the stale-hold RPC executable by `anon` and `authenticated`; the applied migration now restricts it to `service_role`. Remaining linked advisor warnings were reviewed: exposed public auth helpers have permission checks, certificate verification reveals only a matching published certificate snapshot, trigger functions are not ordinary RPCs, and private-schema helpers are not on the public RPC surface. Leaked-password protection is an Auth setting and needs separate production configuration review.

### Production migration impact and recovery

- **Batch applied after explicit approval:** `20261213024631_ensure_public_rls_event_trigger.sql` and `20261213040000_restrict_stale_hold_expiry_rpc.sql`. They add no tables, columns, indexes, policies, or data updates. The first preserved the existing linked trigger and hardened its helper; the second restricted the hold-expiry RPC to the server role.
- **Dry run and history:** before application the linked dry run listed exactly these two migrations. After application it reported zero pending, and migration history shows both versions applied remotely.
- **Recovery snapshot:** before application, captured the linked `public` and `private` schema to ignored `test-results/linked-schema-pre-migration-20261213.sql` (493,643 bytes; no `COPY` or `INSERT` data statements), plus `test-results/linked-event-trigger-pre-migration-20261213.json` for the existing event-trigger catalog configuration. A managed backup/PITR recovery point was not independently confirmed.
- **Rollback/recovery:** if the RLS helper causes an issue, restore the pre-migration `public.rls_auto_enable()` definition from the schema snapshot and verify `ensure_rls` still points to it. Do not drop that pre-existing trigger. If the RPC grant change disrupts cron, restore service-role execution and the previous ACL only after verifying the caller; never regrant `PUBLIC` without a security review. The migration application completed successfully, and post-migration catalog checks passed.
- **Production compatibility:** neither migration touches existing records. The RLS behavior is intentionally stricter: a failure to enable RLS aborts creation of a new public table instead of logging and allowing DDL to proceed. Hold expiry continues to work through the server cron's service-role client; public RPC callers lose a broad mutation capability.

## Verification results

- `npm test`: **126 passed, 1 skipped** (21 test files; the skipped test requires a configured PayMongo sandbox).
- `npm run test:integration`: **15 passed** across 3 local Supabase integration files.
- `npm run typecheck`: passed.
- `npm run lint`: passed; existing `<img>` optimization warnings remain.
- `npm run build`: passed.
- `npm run test:e2e`: **14 passed** across desktop and mobile Chromium, including Organizer, Organizer Staff, Super Admin, public landing/events/login/results.
- Focused webhook tests: **11 passed**. Internal API permission tests: **6 passed**. Asset permission tests: **3 passed**.
- Local Supabase Auth health returned 200 during QA. Organizer login/dashboard/events/certificate settings loaded. Super Admin login/dashboard/events loaded. Fresh Staff login/provisioning/dashboard/events loaded; `/admin/dashboard` redirected to the forbidden login route as expected.
- Public registration reached waiver, review, and payment selection, then stopped. No live checkout was submitted.
- Public pages had no document horizontal overflow at desktop/tablet/mobile before the fix; the 390px post-fix QA check also had no overflow. Public event pages logged a Tiptap duplicate-extension warning for `link` and `underline`; no console errors or failed requests were reported in the post-fix mobile check.

The first Staff browser attempt returned a generic 503 on protected routes while local Auth health was 200. A fresh headed login reproduced no failure: provisioning and landing-route returned 200, organizer pages returned 200, and admin access was forbidden as designed. Treat the first 503 as transient/stale-session behavior; continue monitoring it.

## Remaining blockers and unverified scope

- A verified success arriving after a payment is already recorded as failed is intentionally not auto-applied; the webhook is surfaced as ignored with a reconciliation message. Operations must reconcile that rare gateway ordering before confirming the registration. The code review accepted this as fail-safe but it remains an operational procedure requirement.
- Browser smoke tests do not cover the complete event lifecycle: event creation, all manage-event operations, drawer screens, settings, reports/results publication, staff write permissions for every action, complete checkout, refunds, or certificate issuance/download.
- Certificate settings were opened read-only, but crop-shape persistence, certificate preview/export parity, and generated certificate downloads were not verified in a headed workflow.
- The independent UI/UX post-fix session was blocked by Playwright CLI daemon `EPERM`; QA performed the public mobile recheck. Do not treat the public visual review as a complete organizer-dashboard or certificate-editor accessibility audit.
- The headed review initially recorded screenshots for the confirmed mobile defects and transient Staff 503 under ignored `test-results/`. The E2E runner later recreated that artifact directory; those original screenshot files are not retained in the final workspace.
- Local Supabase's vector container was restart-looping during setup; core Auth/DB/REST/Storage services remained healthy and the tested app flows worked.

## Production recommendation

Do not sign off yet. Complete the missing organizer/admin operation and certificate export workflows in the isolated QA environment, document and rehearse the manual late-payment reconciliation procedure, and obtain a post-fix headed UI/UX review of organizer/certificate pages. The two reviewed Supabase migrations have been applied and verified; deploy code only after the remaining release gates pass.
