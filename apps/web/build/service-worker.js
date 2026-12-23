/* Keeps the game playable without a network. SHELL and KEEP are filled in by build/offline.ts. */
const CACHE = 'last-train';
const SHELL = __SHELL__;
/** Everything else this version may use. Kept once it has been loaded. */
const KEEP = __KEEP__;
const here = (path) => new URL(path, self.registration.scope).href;

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // The page itself has no version in its address, so it must not come from the browser's own cache.
    await cache.addAll(SHELL.map((path) => new Request(here(path), { cache: /-[\w-]{8}\.(js|css)$/.test(path) ? 'default' : 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    await self.clients.claim();
    const cache = await caches.open(CACHE);
    const current = new Set([...SHELL, ...KEEP].map((path) => tail(here(path))));
    for (const request of await cache.keys()) if (!current.has(tail(request.url))) await cache.delete(request);
  })());
});

/** Assets may come from another host, so they are told apart by the end of their address. */
const tail = (url) => {
  const { pathname, search } = new URL(url);
  const scope = new URL(self.registration.scope).pathname;
  const path = (pathname.startsWith(scope) ? pathname.slice(scope.length) : pathname) + search;
  return /(?:models|sounds|textures|items|assets)\/[^/]+$/.exec(path)?.[0] ?? path;
};
const versioned = (url) => /(?:models|sounds|textures|items)\/[^/]+\?v=\w+$/.test(url) || /\/assets\/[^/]+-[\w-]{8}\.\w+$/.test(url);

async function keep(request) {
  const cache = await caches.open(CACHE);
  const found = await cache.match(request, { ignoreVary: true });
  if (found) return found;
  const response = await fetch(request);
  if (response.status === 200 && response.type !== 'opaque') await cache.put(request, response.clone());
  return response;
}

/** The page: the newest when there is a network, the kept one when there is not. */
async function page(request) {
  const cache = await caches.open(CACHE);
  try {
    const response = await fetch(request, { signal: AbortSignal.timeout(5000) });
    if (response.ok) await cache.put(here('./'), response.clone());
    return response;
  } catch {
    return (await cache.match(here('./'))) ?? Response.error();
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || request.headers.has('range')) return;
  if (request.mode === 'navigate' && request.url.startsWith(self.registration.scope)) event.respondWith(page(request));
  else if (versioned(request.url)) event.respondWith(keep(request));
  else if (SHELL.some((path) => here(path) === request.url)) event.respondWith(caches.match(request).then((found) => found ?? fetch(request)));
});

/** What the page loaded before this worker was in charge. */
self.addEventListener('message', (event) => {
  if (event.data?.type !== 'keep') return;
  event.waitUntil(Promise.all(event.data.urls.filter(versioned).map((url) => keep(new Request(url, { mode: 'cors', credentials: 'same-origin' })).catch(() => undefined))));
});
