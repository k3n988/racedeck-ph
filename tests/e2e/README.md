# RaceDeck browser tests

`npm run qa:setup` verifies the started local Supabase stack, applies pending migrations with the explicit `--local` target, updates the existing ignored `.env.playwright.local` with the local URL and keys, and seeds three local-only users plus synthetic event/certificate data. It never resets the database or targets a remote project. `npm run dev:qa` starts a separate QA app at `http://127.0.0.1:3001`, uses `.next-qa`, overrides `.env.local` Supabase values with the local stack, and blanks real payment/email secrets. The regular `npm run dev` on port 3000 and `.env.local` remain unchanged.

For interactive local QA, use the installed Playwright CLI with `--headed` and a distinct named session per agent against port 3001. Keep writes serialized against the shared seeded event. `npm run test:e2e` is the headless regression run; it starts and stops its own local QA server on the configured `TEST_BASE_URL`, so stop `npm run dev:qa` first. Desktop Chromium and Pixel 7 mobile viewport projects run.

For production-mode browser QA, stop `npm run dev:qa`, then run `npm run qa:build`. It validates that the QA Supabase URL is loopback, builds into `.next-qa`, and blanks payment/email secrets. Start the Playwright suite with `$env:RACEDECK_E2E_SERVER_MODE='production'; npm run test:e2e`; global setup starts `next start` against that build. Leave the variable unset for the default dev-server tests. This mode still targets only the seeded local Supabase instance.

Authenticated tests can import `test` and `expect` from `./fixtures`. The fixtures `organizerPage`, `organizerStaffPage`, and `superAdminPage` read credentials for their dedicated local Auth users from `.env.playwright.local`. The seed is idempotent and only creates synthetic `@racedeck.test` records.

If `.env.playwright.local` is missing, copy `.env.playwright.example` once. `qa:setup` then generates local-only passwords and fills the Organizer, Organizer Staff, and Super Admin entries without printing their values. The local file is git-ignored; never commit credentials.

Never point this app or browser tests at production. Local seeded payment rows are synthetic and no payment gateway or external email provider is configured. Supabase Auth emails are captured by local Inbucket. Do not perform live checkouts, send transactional email, or issue real certificates. Keep authenticated browser writes serial so agents cannot overwrite each other’s QA state.

Generated `test-results/` and `playwright-report/` artifacts include traces and failure screenshots and are git-ignored. Review artifacts before sharing them to ensure no test account details are present.
