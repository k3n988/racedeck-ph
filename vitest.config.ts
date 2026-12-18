import { configDefaults, defineConfig } from 'vitest/config';
import { loadEnv } from 'vite';
import path from 'node:path';

const localIntegrationFiles = ['tests/integration.test.ts', 'tests/payment-flow.integration.test.ts', 'tests/refund.integration.test.ts'];

export default defineConfig(({ mode }) => {
  const fileEnv = loadEnv(mode, path.resolve(__dirname), '');
  for (const [key, value] of Object.entries(fileEnv)) if (process.env[key] === undefined) process.env[key] = value;
  return { envDir: path.resolve(__dirname), resolve: { alias: { '@': path.resolve(__dirname), 'server-only': path.resolve(__dirname, 'tests/helpers/server-only.ts') } }, test: { exclude: [...configDefaults.exclude, 'tests/e2e/**', ...(process.env.RUN_LOCAL_SUPABASE_INTEGRATION === '1' ? [] : localIntegrationFiles)], pool: 'threads', poolOptions: { threads: { singleThread: true } } } };
});
