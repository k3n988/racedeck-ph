# Privacy Policy Page Finalization Report

**Status:** Local implementation complete; production publication is blocked pending the owner/legal confirmations listed below. This report does not certify legal compliance.

## Scope and implementation

- Replaced the empty `/legal/privacy` page with a 21-section, responsive privacy notice based on the application’s inspected flows. It identifies itself as a draft, shows the actual draft date, has no effective date until approval, and sends `noindex` so the unfinished notice is not indexed as final.
- Documented account and organization information, event registration fields, organizer-added questions, health and emergency-contact information, payment records, race operations, results, certificates, service providers, analytics, retention, access controls, minors, rights, incidents, and contact details. The language distinguishes observed application behavior from items that still need owner confirmation.
- Added links to the policy from login, password reset, organizer registration, organizer invitation setup, the existing public footer, and registration. The registration notice is separate from terms/waiver acceptance and explicitly says it is not marketing consent.
- Added an explicit per-registrant health-information consent control when health questions are configured. The registration API independently requires the privacy acknowledgment and rejects submitted health answers without that registrant’s consent. It derives health question IDs from event configuration, rather than trusting client-provided question classifications. Acknowledgment and consent actions are stored in existing registration activity metadata; no schema migration was needed.
- Did not query or modify the linked online Supabase project, apply migrations, deploy, or send live email/payment requests. Local browser QA confirmed the QA application is on loopback and uses the isolated `.env.playwright.local` Supabase configuration.

## Data-flow audit findings

The inspected application collects account/profile and organization membership data; organizer-configured participant fields including name, birth date, contact details, emergency contacts, and event-specific answers; payment status and transaction references; race-kit/bib operations; results and certificates; support and technical records. PayMongo handles payment checkout, Amazon SES/SNS support transactional email delivery and feedback, and Supabase provides authentication/database/storage. Google Analytics and Meta Pixel have since been removed, including their organizer configuration, public scripts, endpoint, and consent interface. Public results currently return participant display name, bib, category/division, finish time, rank, and result status—not contact, health, emergency, or payment details.

The audit did not verify production provider regions or contracts, data-at-rest and physical security controls, a complete retention/deletion process, or the operational privacy-response workflow. The policy therefore does not make claims about Philippine-only storage, complete encryption, or guaranteed deletion periods.

## Local verification

- **TypeScript:** `npm run typecheck` passed.
- **Lint:** `npm run lint` passed with existing warnings, including `<img>` optimization warnings and an existing accessibility warning in the registration page.
- **Vitest:** 25 files passed (202 tests), 1 test skipped; 2 files failed (3 tests). The organizer-invitation acceptance tests returned 400 instead of their expected statuses, and `organizer-account-profile.route.test.ts` could not resolve `server-only`. These failures are outside the privacy policy changes and were not changed as part of this work.
- **Focused regression test:** `npm test -- --run lib/registrations/privacy-consent.test.ts` passed (4 tests covering missing, granted, blank/unrelated, and multi-registrant health answers).
- **Browser QA:** headed Playwright sessions `privacy-uiux` and `privacy-qa` used `http://127.0.0.1:3001`. The policy returned HTTP 200; desktop (1440px), tablet (768px), and mobile (390px) layouts had no horizontal overflow. The public footer, login, organizer registration, privacy acknowledgment, separate terms state, new-tab policy link, and retained acknowledgment after returning were checked. Browser console had no errors/warnings and no network requests failed. Ignored screenshots are in `test-results/privacy-policy-desktop.png` and `test-results/privacy-policy-mobile.png`.
- **Registration limitation:** the only local seed event was expired and had no health questions, so QA could not reach participant fields, waiver/payment steps, or exercise health-consent toggling in a real browser flow. The API behavior was reviewed in source, but this specific interaction remains unverified end-to-end.
- **Build:** `npm run build` passed after the final helper/test changes. Next compiled and generated all 87 static pages; lint reported warnings but no build errors.
- No online schema comparison/migration was performed because this work introduces no schema change and online inspection was outside the local-only task scope.

## Required owner/legal decisions before production

1. Confirm the registered operator name, business address, and whether RaceDeck or each event organizer is the controller for each processing activity; document processor arrangements as applicable.
2. Provide the accountable privacy representative/DPO (if designated), a working rights-request contact channel, identity/response procedure, and escalation route.
3. Approve specific retention/deletion periods for registrations, health and emergency details, payment/financial records, waivers, certificates, audit logs, and backups.
4. Verify production hosting/database/email/payment regions, international transfers, provider contracts, and actual security safeguards.
5. Define and review event-specific purposes, recipients, necessity, and lawful basis for organizer-added health questions. The current consent label is generic; owner/legal review must decide whether this is sufficient or whether per-event disclosure fields are required.
6. Verify age eligibility and parent/guardian authorization controls for minors.
7. Approve a documented incident assessment, containment, escalation, and applicable notification process.
8. Confirm the marketing/photo-consent approach. The inspected registration flow has no optional marketing checkbox; the privacy notice does not treat registration as promotional consent.
9. Approve the final wording/version and effective date. Current submissions carry a draft notice version and must not be treated as acknowledgment of an approved production policy.

## External legal references

The notice links to the National Privacy Commission’s [Data Privacy Act of 2012](https://privacy.gov.ph/data-privacy-act/), [Implementing Rules and Regulations](https://privacy.gov.ph/implementing-rules-regulations-data-privacy-act-2012/), [data subject rights](https://privacy.gov.ph/data-subject-rights/), and [right to be informed](https://privacy.gov.ph/the-right-to-be-informed/). These references support user education; they do not substitute for advice from RaceDeck’s Philippine privacy counsel.
