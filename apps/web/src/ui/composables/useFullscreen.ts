import { onBeforeUnmount, ref } from 'vue';

/** Full screen where the browser offers it; iPhone Safari does not. */
export function useFullscreen() {
  const supported = document.fullscreenEnabled === true;
  const active = ref(document.fullscreenElement !== null);
  const sync = (): void => {
    active.value = document.fullscreenElement !== null;
  };
  document.addEventListener('fullscreenchange', sync);
  onBeforeUnmount(() => document.removeEventListener('fullscreenchange', sync));

  async function toggle(): Promise<void> {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    } catch {
      // Refused by the browser: stay as we are.
    }
  }
  return { supported, active, toggle };
}
