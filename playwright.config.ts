import { defineConfig, devices } from '@playwright/test';
import { testBaseUrl } from './tests/e2e/test-env';

const supabaseUrl = process.env.E2E_SUPABASE_URL || 'http://127.0.0.1:54321';
const supabase = new URL(supabaseUrl);
if (!['127.0.0.1', 'localhost', '[::1]'].includes(supabase.hostname)) {
  throw new Error('E2E_SUPABASE_URL must point to a local loopback Supabase instance.');
}

export default defineConfig({
  testDir: './tests/e2e',
  globalSetup: './scripts/e2e-global-setup.mjs',
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  workers: 1,
  reporter: process.env.CI
    ? [['list'], ['html', { outputFolder: 'playwright-report', open: 'never' }], ['github']]
    : [['list'], ['html', { outputFolder: 'playwright-report', open: 'never' }]],
  use: {
    baseURL: testBaseUrl,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },
  projects: [
    { name: 'chromium-desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'chromium-mobile', use: { ...devices['Pixel 7'] } },
  ],
});
