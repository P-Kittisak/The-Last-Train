import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { Plugin } from 'vite';

const HASHES = 'virtual:asset-hashes';
const root = path.resolve(import.meta.dirname, '..');
const publicDir = path.join(root, 'public');
const short = (data: string | Uint8Array): string => createHash('sha256').update(data).digest('hex').slice(0, 10);

/** Folder/file of everything the game loads by name, with a hash of what is in it. */
function assetHashes(): Record<string, string> {
  const files = readdirSync(publicDir, { recursive: true, withFileTypes: true }).filter((f) => f.isFile() && f.parentPath !== publicDir && !f.name.endsWith('.md'));
  return Object.fromEntries(files.map((f) => {
    const file = path.join(f.parentPath, f.name);
    return [path.relative(publicDir, file).replaceAll('\\', '/'), short(readFileSync(file))];
  }).sort(([a], [b]) => (a! < b! ? -1 : 1)));
}

/**
 * Makes the built game playable without a network.
 * Every asset address carries a hash of its content, so a cached file can never be the wrong version, and a service worker keeps what was loaded.
 */
export function offline(): Plugin {
  let building = false;
  return {
    name: 'last-train-offline',
    configResolved: (config) => void (building = config.command === 'build'),
    resolveId: (id) => (id === HASHES ? `\0${HASHES}` : undefined),
    load: (id) => (id === `\0${HASHES}` ? `export default ${JSON.stringify(building ? assetHashes() : {})}` : undefined),
    generateBundle(_, bundle) {
      const shell = Object.values(bundle).map((f) => f.fileName).filter((f) => /\.(js|css)$/.test(f)).sort();
      const assets = Object.entries(assetHashes()).map(([file, hash]) => `${file}?v=${hash}`);
      const fonts = Object.values(bundle).map((f) => f.fileName).filter((f) => f.endsWith('.woff2'));
      const values = { SHELL: ['./', 'favicon.svg', 'manifest.webmanifest', ...shell], KEEP: [...assets, ...fonts] };
      const source = readFileSync(path.join(import.meta.dirname, 'service-worker.js'), 'utf8').replace(/__(SHELL|KEEP)__/g, (_match, key: keyof typeof values) => JSON.stringify(values[key]));
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
    },
  };
}

/** Every browser that can run the game reads WOFF2; the older copies would only fill the disk. */
export function modernFonts(): Plugin {
  return {
    name: 'last-train-modern-fonts',
    enforce: 'pre',
    transform: (code, id) => (id.includes('@fontsource') && id.endsWith('.css') ? code.replace(/,\s*url\([^)]*\.woff\)\s*format\('woff'\)/g, '') : undefined),
  };
}
