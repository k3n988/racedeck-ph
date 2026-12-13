# RaceDeck Agent Guide

## Project map

- Next.js 14 App Router application. Route groups under `app/` include public, participant, organizer, admin, and authentication pages; JSON endpoints are under `app/api/`.
- Supabase clients live in `lib/supabase/`; generated schema types live in `types/database.types.ts`; database changes use timestamped SQL files in `supabase/migrations/`.
- Shared business logic and integrations live in `lib/`; shared visual components live in `components/`. The UI uses Tailwind CSS and existing RaceDeck patterns.
- Unit and component tests use Vitest. Browser tests use Playwright in `tests/e2e/`. GitHub Actions workflows live in `.github/workflows/`.
- `PROJECT_PROGRESS.md` and `project-structure.txt` provide additional project context.

## Engineering standards

- Read the existing implementation and nearby tests before changing behavior. Preserve current business rules, layout, and compatibility unless the request explicitly changes them.
- Keep TypeScript strict. Reuse existing components, service functions, validation, permission helpers, and design tokens. Avoid unrelated changes and new dependencies unless required.
- Keep secrets out of source, logs, screenshots, test output, and reports. Never print `.env*` values. `.env.test` is for local test services only and must never contain production credentials.
- Keep Supabase service-role use in server-only code. Authenticate and authorize every organizer/staff API operation, validate event ownership, and keep tenant boundaries and RLS policies intact.
- Validate input at API boundaries. Payment webhooks must verify signatures and remain idempotent. Tests must not call real payment or email providers.
- Coordinate SQL migrations through the lead agent. Do not apply migrations to a live database unless the user explicitly requests it.

## Agent roles and ownership

The project-scoped profiles in `.codex/agents/` are the reusable team: `lead-orchestrator`, `developer`, `qa`, `ui-ux`, `security`, `debugging`, and `code-reviewer`.

- The lead owns planning, task boundaries, shared migrations, integration, final quality gates, and the consolidated report.
- The developer owns only the implementation files explicitly assigned for a task.
- QA owns test files and test configuration assigned to it; it must not change product code to make tests pass.
- UI/UX and security agents default to read-only review and report evidence before suggesting changes.
- Debugging owns a confirmed defect only after the lead assigns its exact files and expected behavior.
- Code review is read-only and reports blocking findings before integration.
- Each writable file has one agent owner at a time. Prefer parallel read-only work. Parallel implementation is allowed only for disjoint files with stated ownership; use isolated Git worktrees when independent branches are warranted. Never discard pre-existing user changes or merge/deploy automatically.

## Orchestration modes

- **Quick:** lead plus developer; run focused type and test checks for small changes.
- **Standard:** developer plus relevant QA, UI/UX, or security reviews; code reviewer checks the integrated diff.
- **Full review:** lead divides independent implementation, QA, UI/UX, and security work; review the integrated result, assign confirmed defects to debugging, then repeat affected checks.
- The lead chooses a mode from risk and scope. Use real native Codex subagents when available; do not claim independent work that was not delegated. Respect the current client’s concurrency limit and avoid unnecessary agent runs.

## Testing and test safety

Commands:

- `npm run typecheck` — TypeScript validation.
- `npm run lint` — Next.js ESLint checks.
- `npm test` — Vitest unit/component suite.
- `npm run qa:setup` — verify local Supabase, apply pending migrations locally, and seed isolated QA accounts/data.
- `npm run dev:qa` — run the isolated QA app on port 3001.
- `npm run test:e2e` — headless local RaceDeck Playwright regression suite.
- `npm run build` — production build validation.

For browser tests, target only loopback. `npm run qa:setup` runs `supabase db push --local` and seeds synthetic local data; it never resets or targets a remote database. The interactive QA server maps `.env.playwright.local` Supabase URL/keys into both client and server env, runs on port 3001 with a separate `.next-qa` directory, and blanks payment/email/cron secrets. It does not edit `.env.local` or change regular `npm run dev` on port 3000. Never configure tests to target production or send real transactional email, issue real certificates, charge/refund payments, or mutate real participant data. Load test credentials only from the ignored `.env.playwright.local`; never commit or print them. The seed uses deterministic IDs and is idempotent; serialize write workflows against the shared event and keep browser contexts/accounts separate by agent.

Add regression tests for changed behavior. Prefer deterministic unit/integration tests; use browser tests for user-visible workflows. On failure, keep Playwright traces, screenshots, and HTML reports in ignored artifact directories. Do not fabricate checks that were skipped or blocked.

### Visible local browser QA

- For local interactive QA that requires browser validation, use the installed `.agents/skills/playwright-cli` skill for real browser navigation and interactions. Do not rely only on source inspection when the workflow can be checked in the running app.
- Run local interactive browser sessions headed with `--headed` against the isolated `http://127.0.0.1:3001` QA app (`npm run qa:setup`, then `npm run dev:qa`) so the user can watch the workflow. Port 3000 remains the regular development app. Use a distinct named Playwright CLI session and seeded account per agent; never share browser state.
- Load test login values only from the ignored `.env.playwright.local`. Do not print, echo, screenshot, commit, or include credentials in browser output, traces, screenshots, or reports.
- Before login or any database-changing action, confirm that the QA server uses the loopback API and keys loaded by `qa:setup`. If isolation cannot be verified, do public read-only smoke testing only and report the blocker.
- QA and UI/UX must check desktop and mobile layouts, browser console errors, and failed network requests. Save screenshots under ignored `test-results/` only for confirmed UI bugs, with private data excluded.
- After confirming a reproducible bug, automatically assign its exact reproduction and scope to the Debugging Agent, then repeat the same browser steps in a headed named session after the fix.
- Keep headless Playwright for GitHub Actions and routine regression runs where visible interactive review is not requested.
- Stop `npm run dev:qa` before `npm run test:e2e`; both use port 3001 sequentially, and the test runner starts its own QA server.

## Definition of done and reporting

- TypeScript, lint, relevant tests, and build pass, or each skipped/failed gate is clearly reported.
- Review tenant isolation, permissions, validation, and error states for affected routes.
- No unresolved blocking accessibility, layout, security, or correctness finding remains.
- Final report names the mode and agents actually used, assigned work, changes, files, checks/results, bugs/findings, remaining issues, and deployment readiness. State when a migration still needs to be applied.
