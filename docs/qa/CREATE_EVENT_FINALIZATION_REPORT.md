# RaceDeck Create Event Persistence and QA Report

**Review date:** 2026-12-14  
**Status:** Partially remediated; not production-ready or end-to-end verified.

## Executive summary

The confirmed media persistence defect was that the event asset API requires `kind` in both the multipart body and the request query string. Multiple Create Event and Manage Event callers sent the body field but omitted the query parameter. The API rejected those uploads before storing the files. During Create Event, logo and banner uploads happen before event details, categories, registration questions, and posters. The first failed upload stopped the serial save process, leaving the event row as a draft with later sections unsaved. This explains the empty image fallback in the event list and the missing draft fields reported by the organizer.

The upload URL construction is now centralized in `lib/events/event-asset-upload.ts`, and all organizer upload callers use the helper. A Vitest regression test covers the required query parameter and URL encoding. Existing drafts whose logo or poster upload failed must have those files uploaded again; an unsaved local preview cannot be recovered from Supabase.

The wizard still has a larger persistence limitation: it holds all seven steps in client state until the final **Create Draft Event** action. It does not restore that state into the wizard after refresh or reopening. The save is sequential and fail-fast; after a partial failure, its Create button redirects to the partial draft rather than resuming or retrying safely. These behaviors remain open and prevent a production-readiness claim.

## Seven-step persistence matrix

| Step | Current state and validation | Persistence destination | Restore path and status |
| --- | --- | --- | --- |
| 1. Event Profile | Name, slug, tagline, Facebook and optional links, logo/banner files, image framing. Client validation is in `create/page.tsx`. | `events.name`, `events.slug`, `events.social_links`; tagline is combined into `events.description`; `events.logo_url` and `events.banner_url` are updated by the asset API. Framing values use `events.logo_position_*`, `logo_zoom`, `banner_position_*`, `banner_zoom`. | Manage Event details loads the event row. Wizard has no draft hydration. Upload URL bug fixed; restore of already failed uploads requires reupload. |
| 2. Dates & Location | Event date, venue, address, registration opening/closing, assembly time. | `events.event_date`, `venue`, `address`, `registration_opens_at`, `registration_closes_at`, `assembly_time`, `overall_capacity`. | Manage Event details/settings load these columns. Wizard does not restore from them. |
| 3. Categories, Pricing & Race Kit | Category mode/groups, distances, capacity, regular/early pricing, start/cutoff, simple inclusions, shared included products and scope, pickup/delivery choices, optional merchandise. | `race_categories`; per-category `race_kit_configs` and `race_kit_items`; shared product scope is expanded into each applicable category; optional add-ons use the merchandise API/table. Product image and size-chart URLs are stored in item details. | Manage Event categories, Race Kit, and Merchandise screens load their own records. Wizard state does not rehydrate from those screens. Category and race-kit writes remain separate requests, not one DB transaction. |
| 4. Content & Media | Event Details, Race Mechanics, FAQs, custom tabs, visibility/order, rich text, embedded images, posters. | Combined tagline/description in `events.description`; tab data in `event_content_pages`; poster records in `event_content_images`; files in `event-assets` storage. | Manage Event details and preview load the event row, content pages, and image records. Wizard does not restore these into a reopened wizard. All upload callers now send `kind`. |
| 5. Registration Setup | Selected personal-information fields; custom health/additional questions, answer type, required state, options, “Other”. | Selected standard fields in `events.registration_personal_fields`; custom questions in `event_registration_fields`; choices in `event_registration_field_options`. | Manage Event Registration Setup reads these records. In the creation sequence, question writes occur after category writes; a prior failure skips them. |
| 6. Event Waiver | Waiver text/default/clear state. | `event_waivers`, via waiver create and publish API calls. | Manage Event waiver screen loads the persisted waiver. |
| 7. Sponsors & Review | Sponsor tiers/names/logos; final checklist and edit-to-step controls. | Sponsor data in `event_partners`; logo object in `event-assets`. Final review checklist is derived from client state and is not a stored record. | Review is accurate only for the current in-memory wizard session. It is not rebuilt from a saved draft. |

This matrix covers the supported high-level fields and their primary persistence destinations. A field-by-field reconciliation against the live local and linked online schemas is **not complete** because neither database was accessible for this run.

## Confirmed fixes in this change

- Added `eventAssetUploadUrl` to encode the event ID and include the required `kind` query parameter.
- Updated Create Event uploads for event logo, banner, poster, inline content image, product image, and size-chart image.
- Updated Manage Event uploads for logo, banner, poster, content image, race-kit image, size chart, merchandise, sponsor logo, and certificate assets.
- Added `lib/events/event-asset-upload.test.ts` to cover supported kinds and query/path encoding.
- Added a Create Event progress bar that advances as planned database writes and uploads complete. It stays below 100% until all operations succeed and shows the current save stage while waiting.

The API enforces upload type, JPEG/PNG/WEBP, a 10 MB maximum, event ownership, and organizer permissions. Poster records are removed if their database insert fails. Logo/banner object cleanup on a subsequent event-row update failure remains a data-integrity improvement.

## Draft save and recovery findings

1. The seven-step wizard initializes its form state in the browser and has no load/hydration operation for an existing draft.
2. It creates the draft event row only when the final button is used. The create API requires name, slug, and event date; the UI currently runs all step validators first, despite copy suggesting an incomplete draft can be saved.
3. After the parent event is created, setup is persisted by sequential API calls. The first rejected call aborts the remaining work.
4. If a failure occurs after event creation, `draftEventId` is set. Pressing Create again navigates to the draft rather than retrying or resuming. A retry mechanism must account for already-created categories, questions, waivers, posters, sponsors, and kits to avoid duplicates.
5. The organizer event readiness summary checks event description/location, categories, and kit inclusions. It does not report poster, selected registration fields, or registration-question completeness, so that card cannot verify those saved values.
6. The existing API `PATCH /api/organizer/events/[eventId]` preserves omitted fields, but the creation wizard does not use it as an incremental draft-save mechanism.
7. The final wizard step is a readiness checklist, not a review of actual configured values or media previews. Edit-to-step links are only exposed after a submission attempt.
8. The Create Draft CTA currently runs all seven step validators before inserting the event. This contradicts the UI copy that says incomplete drafts can be saved. The final server-side workflow still independently checks readiness before review submission, which is the appropriate place for publication requirements.
9. Sidebar navigation can jump past later steps without validating them; the final create handler validates all steps, but this makes step progress/status misleading.

## Security and schema review

- Event creation and event-specific changes are protected by organizer permission checks and organization scoping.
- Asset upload verifies event ownership, file type, size, and permissions; asset paths include organization and event identifiers.
- Existing migrations enable RLS for content images/pages and race-kit configuration. The server-side application uses authorization checks before service-role operations.
- No migration was created or applied as part of this review.
- Local/online schema parity, storage bucket policies, migration history, constraints, indexes, triggers, and RLS behavior could not be compared against running databases.
- `supabase migration list --linked` could not authenticate in this execution environment. No production project was queried or modified.

## Verification results

| Check | Result |
| --- | --- |
| Source audit by Lead, Developer, QA, UI/UX, and Security roles | Completed; findings recorded above. UI/UX findings are static only. |
| TypeScript (`npm run typecheck`) | Passed after helper integration. |
| Lint (`npm run lint`) | Passed with existing image/performance and hook-dependency warnings; no lint errors remain. |
| Production build (`npm run build`) | Passed after a transient page-data lookup failure on the first run; the immediate rerun completed. |
| `git diff --check` | Passed; Git only reported line-ending conversion notices for edited Windows files. |
| Asset URL regression test | Added, not executed: Vitest/esbuild could not read the project config under the current sandbox permissions (`Access is denied`). |
| Unit/integration tests | Not run. |
| Local Supabase | Blocked: Docker daemon is inaccessible from this execution environment. Local auth on `127.0.0.1:54321` was unavailable. |
| Headed browser smoke / complete seven-step E2E | Blocked: isolated QA app on port `3001` was not running and local Supabase could not be reached. No browser/database success is claimed. |
| Online schema read-only comparison | Blocked: Supabase CLI has no access token in this execution environment. |
| Production migrations or data changes | None. |

The existing Playwright suite has no Create Event persistence, draft restoration, media, categories, or registration-question regression coverage. It does enforce loopback-only authenticated QA and reads credentials from the ignored `.env.playwright.local`.

## Remaining work before calling this finalized

- Run `npm run qa:setup`, `npm run dev:qa`, and a named headed Playwright session against `http://127.0.0.1:3001` after the local Docker/Supabase service is available.
- Add a server-backed resumable draft flow so incomplete progress survives refresh, logout/login, and retry without duplicate related records. Keep database writes authoritative; do not rely only on browser storage.
- Make draft validation permit incomplete publication fields while validating every populated value and keeping the event schema's required name/slug/date constraints.
- Make final review read from the same persisted representation that final creation will save, and include accurate media/category/question statuses.
- Add automated desktop/mobile E2E coverage for draft save, restoration, edit/retry, final validation, Manage Event synchronization, duplicate submissions, and tenant isolation.
- Execute unit, integration, typecheck, lint, E2E, migration, security/RLS, and production-build gates.
- Inspect linked online schema read-only when authenticated tooling is available. Prepare any needed production migration summary and recovery plan; do not apply production migrations without separate explicit approval.

**Readiness recommendation:** Not ready to mark finalized. The asset upload defect is corrected in source, but the full draft persistence/recovery workflow and database-backed browser verification remain outstanding.
