# Production-readiness final verification

**Review date:** 2026-12-25 (Asia/Manila)  
**Result:** **Not ready for production**  
**Scope:** Final verification of the outstanding gates listed in `PRODUCTION_READINESS_CONTINUATION_20261225.md`.

## Actual verification results

| Gate | Result | Evidence / limitation |
|---|---|---|
| Isolated Supabase integration | **Blocked** | `npm run qa:setup` exited before migration or seeding at `supabase status -o env`: the Supabase CLI is unavailable. Docker is also unavailable. `.env.test` points to loopback, but has no functioning local stack. No integration suite was run against a remote database. |
| Playwright browser | **Partial pass** | Installed Playwright Chromium locally. Ran the landing page, legacy `/events`, and login required-field checks in desktop Chromium and Pixel 7 projects: **6 passed**. The home page returned its empty-data fallback while server-side event fetches to the mock Supabase endpoint logged `TypeError: fetch failed`; no event fixtures were available. |
| Event layout and full responsive coverage | **Blocked** | The sponsor/detail layout test needs the seeded local event. It was not run. The six passing cases do not verify organizer or Super Admin screens, event registration completion, or responsive editor layouts. |
| Unsaved changes and browser Back | **Not verified; known gap** | Existing shared-guard code intercepts same-origin link clicks and `beforeunload`; it has no `popstate` handler. The Playwright smoke subset did not open authenticated draft editors. Browser Back protection is not established. |
| Event Workspace navigation performance | **Static review only** | Persistent organizer/Event Workspace layouts and the event-ID-keyed summary fetch avoid a summary refetch on each section route. Organizer issue polling is organization-scoped and refreshes on its interval or issue-read signal, not every pathname change. No browser timing trace was produced. |
| High-volume reports performance | **Blocked** | The reports API concurrently fetches 11 datasets, pages in 1,000-row batches, and aggregates in Node. No representative local high-volume dataset or database was available, so latency, memory, and result equivalence were not measured. |
| PayMongo sandbox checkout | **Skipped / blocked** | `PAYMONGO_SANDBOX_SECRET_KEY` is absent. The normal test run reports the one gated sandbox test skipped. It performs a PHP 1 sandbox checkout when explicitly enabled. No request was made. |
| Registration upload quota migration | **Blocked locally; not applied remotely** | The migration is in the repository, but `npm run qa:setup` could not reach local Supabase. No migration was pushed to a hosted project. |
| Privacy notice configuration | **Pending required legal/business input** | The privacy notice still lacks the approved retention schedule and designated DPO contact. These facts must come from the organization; this review did not invent or publish them. |

## Browser run performed

The existing `@playwright/test` dependency was installed. Chromium was absent, so its browser binary was installed with `npx playwright install chromium`. The following isolated subset was then run:

```powershell
$env:E2E_SUPABASE_URL = ''
npm run test:e2e -- --grep "loads the landing page|keeps the legacy event-discovery route|shows organizer login"
```

The Playwright global setup started the QA app on `127.0.0.1:3001` and a mock Supabase server on loopback. Result: **6 passed** across desktop Chromium and Pixel 7. The local mock has no data fixtures. The public homepage gracefully rendered its empty-data state, but logged failed event-data fetches; therefore this pass is not evidence of database-backed public event or registration behavior.

## Tool setup needed for remaining checks

### Docker Desktop and local Supabase

1. Install Docker Desktop for Windows using the [official Windows installation instructions](https://docs.docker.com/desktop/setup/install/windows-install/). Use the WSL 2 backend where supported, enable hardware virtualization as required, start Docker Desktop, and wait until its engine is ready.
2. In a fresh PowerShell window, verify the container engine:

   ```powershell
   docker version
   docker info
   ```

   Both commands must complete successfully. If WSL 2 is not enabled, follow Docker's [WSL 2 setup guide](https://docs.docker.com/desktop/features/wsl/).
3. Install the Supabase CLI as a project development dependency so the repo's npm scripts can resolve `supabase.cmd` from `node_modules/.bin`:

   ```powershell
   npm install --save-dev supabase
   npx supabase --version
   ```

   This changes `package.json` and the lockfile; review those tool-install changes separately. The project already has `supabase/config.toml`; do **not** run `supabase init`. Supabase documents the npm CLI installation and local stack requirements in its [CLI setup guide](https://supabase.com/docs/guides/local-development/cli/getting-started) and [local development guide](https://supabase.com/docs/guides/local-development).
4. From the repository root, start and inspect only the local stack, then seed deterministic synthetic QA data and run tests:

   ```powershell
   npx supabase start
   npx supabase status
   npm run qa:setup
   npm run test:integration
   npm run test:e2e
   ```

   `qa:setup` verifies a loopback URL, runs `supabase db push --local`, and seeds synthetic Organizer, Staff, and Super Admin accounts plus the local QA event. It writes local keys and credentials to ignored `.env.playwright.local`; do not print or commit that file. E2E uses desktop and mobile Chromium projects. Do not run `npm run dev:qa` at the same time as `npm run test:e2e`; both use port 3001. Stop the stack afterward with `npx supabase stop`.

Playwright browser installation is complete for this workstation. If Playwright later reports a missing browser after its version changes, install the matching binary with `npx playwright install chromium`, as described in the [Playwright browser guide](https://playwright.dev/docs/browsers).

### PayMongo sandbox test

The gated test reads `PAYMONGO_SANDBOX_SECRET_KEY` and only runs when that value is present. No key is configured. To run it later, obtain a dedicated PayMongo **test-mode** secret key, never a live key, and place it only in ignored `.env.test` as `PAYMONGO_SANDBOX_SECRET_KEY=sk_test_...`. Then run:

```powershell
npx vitest run tests/paymongo.sandbox.integration.test.ts
```

The test creates a PHP 1 sandbox checkout against PayMongo. Treat it as an external-provider sandbox test, and confirm the key is a test-mode key before running. Do not add the key to source control, reports, logs, or screenshots.

## Performance and remaining functional verification

- To measure navigation, use the seeded local organizer account and `racedeck-local-qa-night-run` after `qa:setup`. Capture same-session transitions across Event Workspace sections and count `/api/organizer/issues`, event summary, and page-local requests. Compare first open and repeated section switches; record route timings and failures at desktop and mobile sizes. Current evidence is code inspection only.
- To measure reports, create a deterministic synthetic local dataset at multiple sizes, for example 100, 1,000, and 10,000 registrations with matching payment and category rows. Time the reports route, inspect DB query count and server memory, and compare every returned total with the existing aggregation logic. Do not optimize query semantics until output equivalence is proven. No such dataset or measurement exists yet.
- To verify unsaved changes, use an authenticated local organizer in a headed named Playwright session. Change each guarded draft, test save, discard, cancel, Escape, same-origin navigation, browser Back, refresh, and save/validation failure at desktop and mobile viewports. The current hook has no `popstate` protection, so browser Back remains a known gap and must not be marked as passing.

## Existing code-suite status

The latest completed local checks remain: `npm run typecheck` passed; `npm run lint` passed with 20 reviewed dynamic-image warnings; `npm test` passed with **391 tests passed and one intentionally gated PayMongo sandbox test skipped**; `npm run build` passed. The targeted Playwright subset above is additional evidence, not a replacement for the blocked Supabase-backed E2E suite.

No deployment, hosted migration, or commit was performed.
