import { onBeforeUnmount, onMounted } from 'vue';

/** Listens while the component is on screen. Held keys do not repeat. */
export function useKeys(handle: (code: string, event: KeyboardEvent) => void): void {
  const listen = (event: KeyboardEvent): void => {
    if (!event.repeat && !event.ctrlKey && !event.metaKey && !event.altKey) handle(event.code, event);
  };
  onMounted(() => window.addEventListener('keydown', listen));
  onBeforeUnmount(() => window.removeEventListener('keydown', listen));
}
