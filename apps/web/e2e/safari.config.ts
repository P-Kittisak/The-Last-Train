import { defineConfig } from '@playwright/test';
import shared from '../playwright.config';

/** The same tests in WebKit, the engine of Safari and of every browser on an iPhone. First: npx playwright install webkit */
export default defineConfig({
  ...shared,
  testDir: '.',
  outputDir: '../node_modules/.cache/e2e-safari',
  timeout: 150_000,
  use: { ...shared.use, browserName: 'webkit', channel: undefined, launchOptions: {} },
  webServer: { command: 'npx vite --port 5199 --strictPort', cwd: '..', port: 5199, reuseExistingServer: !process.env.CI },
});
