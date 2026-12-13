# RaceDeck Super Admin Portal Finalization

**Audit date:** 2026-12-13 (Asia/Manila)  
**Readiness:** **Not ready for production sign-off.** The authorization defects and visible action-label defects found in this review were fixed and covered by tests. A transaction-detail page still returns 404 for a payment shown in its own list, and several requested workflows are absent or unverified.

## Execution summary

- Lead/orchestration: `/root`.
- Debugging Agent: added server-side role checks at privileged page/query boundaries and restricted organizer-verification APIs; also fixed event, participant, and refund action labels.
- Developer Agent: added a navigation entry for the existing Payment Operations screen (see status below; implementation is limited to the admin shell).
- Security Agent: read-only authorization review found that finance/support roles could previously access admin data through direct URLs and organizer-verification APIs.
- QA Agent: verified local isolation and performed a headed desktop Super Admin route smoke.
- UI/UX Agent: performed headed desktop and 390px mobile inspections.
- Code Reviewer Agent: reviewed the role-guard changes before and after page-level checks; no blocking authorization issue remained. The reviewer noted the page-boundary suite proves denial before data access, but does not cover every allowed role on every route.

All sessions used local `127.0.0.1:3001` and synthetic QA data. Credentials came from the ignored `.env.playwright.local`; no values are included here. No payment, refund, payout, or transactional email was sent. The two reviewed Supabase migrations were applied to the linked project only after your explicit approval; no user rows were changed.

## Super Admin feature inventory

`Passed` below means the named part was observed in the browser, not that every action or business calculation on the screen was validated. Any critical sub-workflow not exercised is called out in the notes.

| Area / route | Status | Evidence and limits |
|---|---|---|
| Dashboard `/admin/dashboard` | **Passed** (render smoke) | Headed desktop and mobile pages rendered database-backed counts and review queues. Date/event filter controls were visible. Counts were not independently reconciled to SQL; date filter behavior and metric completeness were not verified. |
| Organizer listing `/admin/organizers` | **Passed** (render smoke) | Headed desktop listing showed 8 organizations, filters, and pagination; the QA fixture appeared. Search/filter combinations were not exhaustively exercised. |
| Organizer detail `/admin/organizers/[organizerId]` | **Blocked** | Profile, verification, documents, and event history rendered. Review submit/synchronization was not tested. No suspend/reactivate action or financial/statistics section exists for an approved active organization. |
| Events listing `/admin/events` | **Passed** (render smoke) | List, statuses, and filters rendered; visible action text was corrected from `View ?` to `View →` / `Review →`. Approval/rejection, publication, archive, and cancellation workflows were not submitted. |
| Event detail `/admin/events/[eventId]` | **Blocked** | Event/review summary and history rendered. The review buttons and organizer feedback were not submitted; event approval history and Organizer Portal/public visibility synchronization were not tested. One Tiptap duplicate-extension console warning appeared. |
| Participant listing `/admin/participants` | **Passed** (render smoke) | Headed desktop list showed 10 registrations and filter controls. The details route and sensitive-field policy were not browser-verified in this pass. |
| Participant detail `/admin/participants/[participantId]` | **Blocked** | Source includes registration, payment, kit, bib, merchandise, and status-history details. No participant correction workflow is present; details were not navigated in the final browser smoke. |
| Transactions list `/admin/finance/transactions` | **Passed** (render smoke) | Seeded local payments and detail links rendered. |
| Transaction detail `/admin/finance/transactions/[transactionId]` | **Failed** | Clicking the row link for synthetic payment `04897174-b370-5c83-9c41-25ae9b31609c` produced a 404 boundary and a Next.js parallel-route default warning, although the row exists locally and is shown in the list. Reproduced in headed session `rd-payment-detail-retest-20261213`; screenshot: [payment-detail-404.png](/C:/Users/kenje/Downloads/racedeck-ph/test-results/payment-detail-404.png). Root cause remains open. |
| Refunds `/admin/finance/refunds` | **Blocked** (render smoke) | Route loaded; no refund was requested or processed. Link text was corrected from `View payment ?` to `View payment →`. Gateway behavior and Organizer Portal balance synchronization were not tested. |
| Platform fees `/admin/finance/platform-fees` | **Blocked** (render smoke) | Route returned successfully during the headed sweep. Calculation parity and filters/export were not verified. |
| Reconciliation `/admin/finance/reconciliation` and detail | **Blocked** | List route loaded in the smoke. Detail, resolution actions, and ledger reconciliation were not exercised. |
| Payment Operations `/admin/payment-operations` | **Blocked** (render smoke) | Route is implemented and linked from settings; webhooks were not replayed. The Developer Agent added it to sidebar navigation for roles permitted by the route policy. |
| Email delivery `/admin/email-delivery` and detail | **Blocked** | List route loaded. Queue processing and delivery details were not exercised; external email delivery was disabled in QA. |
| Issues `/admin/issues` and Support `/admin/support` | **Blocked** | List routes loaded. Detail, status, priority, message, attachment, and resolution workflows were not submitted. |
| Roles & Permissions `/admin/roles-permissions` | **Blocked** | Route loaded. Assignment, revoke, last-Super-Admin protection, and activity history were not exercised. |
| Audit Logs `/admin/audit-logs` and detail | **Blocked** | List route loaded during the QA sweep; detail, filter, pagination, and immutability checks were not completed. |
| Platform Settings `/admin/platform-settings` | **Blocked** | Route loaded and displayed configuration-presence information. No setting was changed; provider behavior and audit recording were not tested. |
| Organizer payouts | **Not Implemented** | No Super Admin payout page/route is present in the current route tree. Do not treat payout initiation or completion as operational. |
| Separate platform reports/analytics | **Not Implemented** | There is no distinct Super Admin reports/analytics route. The dashboard has summary metrics; no report export/parity checks were performed. |
| Public content management | **Not Implemented** | No Super Admin public-content management route was found. |

## Drawer, dialog, and action verification

| Interaction | Status | Notes |
|---|---|---|
| Mobile navigation drawer | **Passed** | At 390px, menu open/close and Escape behavior were observed. Dashboard and organizer detail had no viewport-width overflow. |
| Event review decision dialog | **Blocked** | Source supports approval, request changes, and rejection with required feedback, but no decision was submitted. |
| Organizer verification decision | **Blocked** | Source supports approval, needs changes, and rejection; no action was submitted or checked in the Organizer Portal. |
| Finance, support, email, role, audit, and settings details/dialogs | **Blocked** | Not all detail surfaces, filters, confirmation dialogs, cancellation, or submission states were navigated. |
| Payment detail link | **Failed** | Reproducible 404 as described above. |
| Action labels | **Passed** | Removed stray question-mark suffixes from event, participant, and refund links. Pre-fix evidence for the event label is [uiux-superadmin-view-links.png](/C:/Users/kenje/Downloads/racedeck-ph/test-results/uiux-superadmin-view-links.png). |

## Security changes and findings

- Added `requireInternalRoles` and applied it directly in every server page that queries with the service-role client. Platform pages require `admin|super_admin`; finance and audit pages require `finance|admin|super_admin`; support/issues require `support|admin|super_admin`. This is in addition to nested layout guards and prevents a page from relying only on navigation visibility or a parent layout.
- Organizer application list/detail GET and review PATCH now require `admin|super_admin` before database or storage access. Finance and Support roles receive 403; unauthenticated requests receive 401.
- Added tests for 23 privileged page boundaries, API role denials, and unauthenticated organizer API requests. The page policy helper itself has allow/deny/unauthenticated coverage.
- The browser review did not use Finance or Support accounts to test direct URLs; those roles were not provisioned in the local QA setup. The denial evidence is from API/page-boundary tests, not browser logins.
- Existing audited app changes retained in the workspace also include payment-webhook compare-and-set handling and organizer-asset upload authorization/validation. No changes weakened RLS.

## Browser sessions and evidence

- `qa-super-admin-smoke-20261213` (headed): dashboard, organizer and participant lists; routes for events, finance lists, payment operations, email, issues/support, roles, audit logs, and settings returned successfully. The route sweep generated only loopback app/Supabase requests; the browser reported 0 console errors and 0 warnings. One payment detail request returned 404.
- `uiux-superadmin-final` (headed): dashboard, organizer/event lists and details, participant list, and transaction list on desktop; dashboard, organizer detail, participant list, and navigation at 390px. No width overflow was observed on checked mobile pages. Event detail emitted the Tiptap duplicate-extension warning.
- `rd-payment-detail-retest-20261213` (headed): reproduced transaction-detail 404 and captured the screenshot linked above. The corresponding row existed in the local database.

No full cross-portal workflow was attempted: event creation/submission, Super Admin review, Organizer Portal status synchronization, public visibility, registration checkout, payment, results, refunds, payouts, and audit correspondence remain unverified. The public registration/E2E smoke stops before any payment submission.

## Database and migration state

- `npm run qa:setup` verified loopback Supabase and reported 0 pending local migrations; it used deterministic synthetic QA records. The linked target was verified as the active `racedeck-ph` project.
- After your explicit approval, applied `20261213024631_ensure_public_rls_event_trigger.sql` and `20261213040000_restrict_stale_hold_expiry_rpc.sql` to the linked database. Local and linked histories now both show 80 migrations; the post-apply linked dry run reports 0 pending.
- Post-migration catalog verification confirmed `ensure_rls` remains configured, `public.rls_auto_enable()` is fail-closed, `anon` and `authenticated` cannot execute `expire_stale_holds()`, `service_role` can execute it, and the function search path is pinned to `pg_catalog`.
- Before application, captured a schema-only recovery dump at ignored `test-results/linked-schema-pre-migration-20261213.sql` and the event-trigger config at ignored `test-results/linked-event-trigger-pre-migration-20261213.json`. The dump contains no row-data statements. A managed backup/PITR recovery point was not independently verified.
- Migration impact and recovery details are in [PRODUCTION_READINESS_REPORT.md](/C:/Users/kenje/Downloads/racedeck-ph/docs/qa/PRODUCTION_READINESS_REPORT.md). No linked user rows or credentials were read or modified.

## Verification results

- `npm test`: **155 passed, 1 skipped** (the skipped test requires a configured PayMongo sandbox).
- `npm run test:integration`: **15 passed** against local Supabase.
- `supabase test db --local`: **14 pgTAP tests passed** across 3 files.
- `npm run typecheck`: passed.
- `npm run lint`: passed with existing `<img>` performance and React hook dependency warnings.
- `npm run build`: passed. Existing lint warnings remain; webpack also reported non-fatal cache snapshot warnings.
- `npm run test:e2e -- --output=test-results/e2e-admin`: **14 passed** across desktop/mobile Chromium. The e2e suite covers login/workspace and public smoke routes, not full Super Admin workflows.
- `git diff --check`: passed (only line-ending normalization warnings).

## Remaining blockers and release requirements

1. Fix and headed-retest the transaction detail 404 before shipping.
2. Implement or explicitly remove unsupported expectations for organizer suspension/reactivation, payouts, separate platform reporting, public content controls, and participant corrections. Do not simulate a payout gateway success.
3. Run a controlled local cross-portal event create/submit/review/approve or reject/resubmit workflow, then verify Organizer Portal and public status synchronization.
4. Exercise the event, organizer, finance, support, email, role, audit, and settings actions with controlled local records. Avoid real payment, refund, payout, and email providers.
5. Provision Finance and Support test-role accounts if browser-level direct-route denial is required; current role-boundary and API tests pass, but those browser sessions were not exercised.
6. Reconcile dashboard/report figures against database queries and verify timezone/date-filter boundaries and any export output.
7. The two approved migrations are applied. Confirm managed backup/PITR coverage in the Supabase project before the next production schema change; no deployment was performed as part of this audit.

**Deployment recommendation:** hold production release. The security change and routine test gates pass, but a reproducible payment-detail 404 and several missing or unverified workflows are release blockers.
