import hashes from 'virtual:asset-hashes';

/** Assets can be served from a CDN: set VITE_ASSET_BASE to its address when building. */
const BASE: string = import.meta.env.VITE_ASSET_BASE || import.meta.env.BASE_URL;

/** Address of a file in `public`. In the built game it names the content too, so it may be cached for ever. */
export function asset(path: string): string {
  const hash = hashes[path];
  return `${BASE.endsWith('/') ? BASE : `${BASE}/`}${path}${hash ? `?v=${hash}` : ''}`;
}
