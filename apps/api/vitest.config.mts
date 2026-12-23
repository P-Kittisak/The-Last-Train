import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Nest reads constructor types at run time, which only a compiler that keeps them can offer.
  plugins: [swc.vite({ module: { type: 'es6' } })],
  test: { dir: 'tests', globalSetup: 'tests/database.ts', testTimeout: 20_000, hookTimeout: 60_000 },
});
