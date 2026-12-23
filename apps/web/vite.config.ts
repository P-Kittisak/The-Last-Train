import tailwindcss from '@tailwindcss/vite';
import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'vitest/config';
import { modernFonts, offline } from './build/offline';

export default defineConfig({
  // Relative base so the build runs from any folder or static host.
  base: './',
  plugins: [vue(), tailwindcss(), modernFonts(), offline()],
  server: { port: 5189 },
  preview: { port: 4189, strictPort: true },
  build: {
    target: 'es2022',
    // Rapier ships its WebAssembly inlined, so its chunk is large by nature.
    chunkSizeWarningLimit: 4500,
    // Keep font subsets as files, so only the glyphs a page needs are downloaded.
    assetsInlineLimit: 0,
    rollupOptions: {
      output: {
        manualChunks: (id) => {
          if (id.includes('@dimforge/rapier3d-compat')) return 'rapier';
          if (id.includes('node_modules/three')) return 'three';
          return undefined;
        },
      },
    },
  },
  test: { environment: 'node', dir: 'tests' },
});
