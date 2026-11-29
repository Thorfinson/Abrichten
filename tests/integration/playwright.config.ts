import { defineConfig } from '@playwright/test'

/**
 * Tests that start the built Electron app (npm run build first, then npm run test:electron):
 * main process, preload and renderer together, with the native dialogs answered in the main process.
 * Kept apart from tests/e2e, which drive the renderer alone in a browser.
 */
export default defineConfig({
  testDir: '.',
  testMatch: /.*\.spec\.ts$/,
  // the built app must be that of the sources (scripts/build-stamp.mjs, T8)
  globalSetup: '../build-fresh.ts',
  timeout: 120_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: {
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure'
  }
})
