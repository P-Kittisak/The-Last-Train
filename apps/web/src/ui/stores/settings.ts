import { defineStore } from 'pinia';
import { reactive, watch } from 'vue';
import { MESSAGES, preferredLocale, type MessageKey } from '../i18n/messages';
import { defaultSettings, parseSettings, type UserSettings } from './settingsSchema';

const KEY = 'last-train.settings.v1';

export const useSettings = defineStore('settings', () => {
  const defaults = defaultSettings(
    preferredLocale(navigator.languages),
    matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  const values = reactive<UserSettings>(parseSettings(read(), defaults));

  watch(values, () => write(JSON.stringify(values)));
  watch(() => values.locale, (locale) => (document.documentElement.lang = locale), { immediate: true });

  const t = (key: MessageKey): string => MESSAGES[values.locale][key];
  return { values, t };
});

// Storage can be blocked (private mode, strict settings). The game still has to run.
function read(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

function write(value: string): void {
  try {
    localStorage.setItem(KEY, value);
  } catch {
    // Settings then last for this visit only.
  }
}
