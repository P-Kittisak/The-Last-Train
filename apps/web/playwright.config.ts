import { defineConfig } from '@playwright/test';

const PORT = 5199;
/** Machines without a graphics card, such as those that run CI, draw on the processor. */
const SOFTWARE = !!process.env.CI || !!process.env.E2E_SOFTWARE;

/** Browser tests. They play the real game in Chrome, on the graphics card when there is one. */
export default defineConfig({
  testDir: 'e2e',
  outputDir: 'node_modules/.cache/e2e',
  timeout: SOFTWARE ? 240_000 : 75_000,
  expect: { timeout: SOFTWARE ? 30_000 : 10_000 },
  // Several games at once would only measure how they fight over one graphics card.
  workers: process.env.E2E_WORKERS ? Number(process.env.E2E_WORKERS) : 4,
  testIgnore: 'built/**',
  fullyParallel: true,
  retries: process.env.CI ? 1 : 0,
  reporter: 'list',
  use: {
    baseURL: `http://localhost:${PORT}/`,
    channel: process.env.CI ? undefined : 'chrome',
    viewport: SOFTWARE ? { width: 640, height: 360 } : { width: 1280, height: 720 },
    screenshot: 'only-on-failure',
    launchOptions: { args: [...(SOFTWARE ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--enable-gpu', '--ignore-gpu-blocklist']), '--autoplay-policy=no-user-gesture-required'] },
  },
  webServer: { command: `npx vite --port ${PORT} --strictPort`, port: PORT, reuseExistingServer: !process.env.CI },
});
