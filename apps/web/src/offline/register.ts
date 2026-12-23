/** Lets the game be played without a network, once it has been loaded. Only in the built game: during development files change all the time. */
export function registerOffline(): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  // The browser forgets the list after a few hundred entries otherwise.
  performance.setResourceTimingBufferSize(2000);
  navigator.serviceWorker.register(new URL('sw.js', document.baseURI)).catch((error: unknown) => console.warn('The game will not work offline', error));
}

/** Hands everything loaded so far to the worker, which may have started later than the loading. */
export async function keepLoaded(): Promise<void> {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  const { active } = await navigator.serviceWorker.ready;
  active?.postMessage({ type: 'keep', urls: performance.getEntriesByType('resource').map((entry) => entry.name) });
}
