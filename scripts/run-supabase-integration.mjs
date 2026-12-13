import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const vitest = path.join(projectRoot, 'node_modules', 'vitest', 'vitest.mjs');
const result = spawnSync(process.execPath, [vitest, 'run', 'tests/integration.test.ts', 'tests/payment-flow.integration.test.ts', 'tests/refund.integration.test.ts'], {
  cwd: projectRoot,
  env: { ...process.env, RUN_LOCAL_SUPABASE_INTEGRATION: '1' },
  stdio: 'inherit',
});
if (result.error) throw result.error;
process.exit(result.status ?? 1);
