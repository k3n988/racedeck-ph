# Codex team workflow

The project-scoped profiles in `agents/` are loaded by Codex from this repository. Start a new Codex session in the RaceDeck workspace after adding or changing profiles. Current native subagent concurrency is capped at three spawned threads per session (in addition to the lead); the active client may enforce a lower limit.

## Reuse the team

Open Codex in the repository and give the lead a scope and mode. Example prompts:

- **Quick:** “Use Quick Mode. Assign `developer` the logo preview fix in `path/to/file`; have `code-reviewer` inspect the final diff. Run typecheck and the focused unit test.”
- **Standard:** “Use Standard Mode. Have `developer` own the API change, `qa` inspect tests and add regression coverage in test files only, and `security` review authorization read-only. Integrate and have `code-reviewer` review the final diff.”
- **Full review:** “Use Full Review Mode. Spawn `qa`, `ui-ux`, and `security` for independent read-only reviews while `developer` owns the assigned implementation files. Integrate, send confirmed defects with exact file ownership to `debugging`, then repeat affected checks.”

Ask for agents by their configured names. Use `/subagents` in Codex CLI or the app’s agent panel to inspect active threads and results. Assign exclusive write ownership for each path; keep security and visual reviews read-only until the lead accepts a concrete remediation. Let the lead own migrations and final integration. Do not ask agents to merge or deploy.

## Local quality gates

```text
npm run typecheck
npm run lint
npm test
npm run test:e2e
npm run build
```

`npm run test:e2e` starts a local app plus an in-memory Supabase REST stub; it has no payment/email credentials and refuses non-loopback Supabase URLs. For authenticated/data-backed tests, start an isolated local Supabase project, use synthetic records and test-only accounts, set the documented `E2E_*` variables, then inspect and clean only test-created records. Never use production systems or participant data. View the browser report with `npx playwright show-report` and inspect failure traces in `test-results/`.

GitHub Actions runs typecheck, lint, Vitest, a production build, and desktop/mobile Playwright projects. It uses placeholder Supabase values and does not deploy.
