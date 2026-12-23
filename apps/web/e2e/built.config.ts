import { defineConfig } from '@playwright/test';
import shared from '../playwright.config';

const [WEB, API, DB] = [4199, 3199, 54399];
/** Set E2E_URL to test a copy that already runs somewhere, such as the one from docker compose. */
const URL = process.env.E2E_URL;
const OUT = 'node_modules/.cache/dist-e2e';

/** Tests of the finished build, with its service worker, against the real server and database. */
export default defineConfig({
  ...shared,
  testDir: 'built',
  testIgnore: [],
  outputDir: '../node_modules/.cache/e2e-built',
  use: { ...shared.use, baseURL: URL ?? `http://localhost:${WEB}/` },
  webServer: URL ? undefined : [
    { command: `npx vite build --outDir ${OUT} --logLevel error && npx vite preview --outDir ${OUT} --port ${WEB} --strictPort`, cwd: '..', port: WEB, timeout: 90_000, env: { VITE_API_URL: `http://localhost:${API}` } },
    { command: 'node tools/local.mjs --temp', cwd: '../../api', port: API, timeout: 60_000, env: { PORT: String(API), DB_PORT: String(DB), WEB_ORIGINS: `http://localhost:${WEB}` }, gracefulShutdown: { signal: 'SIGTERM', timeout: 5000 } },
  ],
});
