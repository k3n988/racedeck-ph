# RaceDeck Terms of Service Finalization Report

**Status:** Implemented locally as a draft. Business-owner confirmation and qualified Philippine legal review are required before setting an effective date or publishing this as a final contract. This work is not a legal opinion or certification of compliance.

## Implementation

- Replaced the placeholder `/legal/terms` route with a 29-section original RaceDeck Terms of Service document. It uses the same reusable legal document shell as the Privacy Policy, retains the public RaceDeck navigation and footer, has responsive document styling, and remains on the neutral legal-page background.
- Added the requested header, section navigation, accessible links, official legal references, and a visible draft notice. The page is `noindex` while incomplete. The effective date remains pending approval; the draft version is `2026-12-16-draft`.
- Terms links remain in the public footer and participant waiver step, and are now also shown in registration checkout, login, password reset, organizer registration, and organizer invitation account setup. Terms, Privacy Policy acknowledgment, event waiver, health-data consent, and marketing are presented separately.
- Participant registration requires affirmative Terms acceptance both in the UI and at the API boundary. The existing registration activity metadata now records the accepted Terms version, document path, server timestamp, event, and registration. Privacy acknowledgment and the organizer-provided event waiver remain separate records.
- Organizer invite activation requires a separately checked Terms agreement. The server verifies the invite identity, records the accepted version and server timestamp in Auth `app_metadata`, and only then calls the RPC that grants organization membership. Repeated submissions for the same document/version/invitation are deduplicated. If recording fails, membership activation stops.
- No database migration was required. No online Supabase project was queried or modified, and nothing was deployed.

## Verified application behavior and accuracy choices

Source review confirmed the platform has separate event lifecycle/review states, role-scoped organizer and staff permissions, participant registration with payment status, race-kit and bib workflows, results, electronic certificates, and a PayMongo refund workflow. Checkout records components for registration amount, platform fee, payment processing, and discounts, but no single universal fee rate or responsibility allocation is established. A weekly payout-frequency value appears in profile metadata; that does not verify a payout schedule or guarantee. Refund status/workflow exists, but no platform-wide participant cancellation rule or refund processing period was verified.

The Terms therefore do not invent fees, payout dates, refund periods, a blanket non-refundable rule, service uptime, operator identity, address, support email, age checks, or liability caps. It distinguishes the platform from organizer-controlled event operations without disclaiming RaceDeck’s own responsibilities. Event approval is not described as certification or endorsement. Participant acceptance, privacy, health consent, and event waivers remain distinct.

## Verification

- **TypeScript:** `npm run typecheck` passed after product integration.
- **Lint:** `npm run lint` passed with existing project warnings (primarily raw `<img>` and hook/accessibility warnings in existing code).
- **Terms acceptance tests:** focused organizer invitation route tests pass **7/7**. They cover affirmative acceptance, missing/false rejection, version/timestamp persistence, metadata-write failure stopping before membership RPC, and idempotent accepted-invitation retry.
- **Full Vitest suite:** 27 files passed (213 tests), 1 skipped. One unrelated suite (`tests/organizer-account-profile.route.test.ts`) could not load the existing `server-only` import in Vitest.
- **Build:** `npm run build` passed after the legal pages and refund-policy fix. It compiled and generated all 87 static pages. `npm run typecheck` was rerun sequentially after the build and passed.
- **Browser QA:** headed Playwright UI review completed in named session `terms-uiux` on isolated local `http://127.0.0.1:3001`; no login, submission, production database, payment, or external email. ToS and Privacy pages matched at desktop 1440px (880px document), tablet 768px (705px), and mobile 390px (343px), with no horizontal overflow. Body text rendered at 16px/28px. Footer/legal anchors, login and organizer-registration links, keyboard focus, and the separate unchecked organizer Terms checkbox were verified. Legal pages had no console errors/warnings or failed requests. Full-page screenshots: `test-results/terms-of-service-desktop.png` and `test-results/terms-of-service-mobile.png`.
- **Confirmed adjacent issue fixed:** the existing footer link `/legal/refund-policy` was blank, confirmed by headed browser review and screenshot `test-results/refund-policy-blank.png`. The Debugging Agent replaced its placeholder with a shared-layout informational draft that avoids unsupported terms. Headed local retest `refund-policy-fix` confirmed the title, content, links, mobile fit, zero console errors/warnings, and no failed requests.
- Existing local seed registration event is expired; end-to-end payment or completed registration is not necessary to test legal rendering and is not being performed.

## Legal and operational blockers for production

1. Verify the registered legal operator, contractual party, business address, and whether RaceDeck’s actual marketplace/platform model brings particular duties under the Internet Transactions Act and implementing rules.
2. Provide verified customer-support, participant, organizer, refund/payment-dispute, and legal contact routes. The public support form exists, but the official business contact and service ownership are unconfirmed.
3. Approve the commercial structure: who charges and bears each registration, platform, payment-processing, discount, refund, and chargeback amount; settle organizer payout methods/timing and financial reconciliation in the applicable service agreement.
4. Establish a clear participant cancellation, event cancellation/postponement, duplicate/failed-payment, fee treatment, and refund process without limiting mandatory consumer remedies.
5. Review the content with Philippine counsel, especially platform/marketplace duties, consumer disclosures, electronic contract formation, liability limits, indemnity (none are added here), and required notice/appeal processes for suspension or termination.
6. Confirm age eligibility and parent/guardian authorization process for minors. The current app’s age verification is not established as complete.
7. Confirm that organizer responsibilities, content licenses, event-risk language, result corrections, and certificate terminology match signed organizer and event agreements.
8. Replace the draft version with an approved version, set the effective date, update historical versioning, and request renewed acceptance where required. Current local records intentionally identify the accepted version as a draft.

## Philippine legal references reviewed

The document links to the [Consumer Act of the Philippines (RA 7394)](https://elibrary.judiciary.gov.ph/thebookshelf/showdocs/2/3302), [Electronic Commerce Act (RA 8792)](https://elibrary.judiciary.gov.ph/thebookshelf/showdocs/2/3888), and [Internet Transactions Act (RA 11967)](https://ecommerce.dti.gov.ph/ra11967/). DTI publishes the [Internet Transactions Act implementing rules](https://ecommerce.dti.gov.ph/related-laws-policy-issuance/). For privacy consistency it links the separate [RaceDeck Privacy Policy](/legal/privacy), which covers RA 10173 and links National Privacy Commission references. These sources informed issue-spotting only; applicability and final drafting need professional Philippine legal review.
