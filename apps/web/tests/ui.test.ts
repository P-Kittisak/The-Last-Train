import { describe, expect, it } from 'vitest';
import { cueAt, TRAILER_CUES, TRAILER_SECONDS } from '../src/ui/trailer';
import { LOCALES, MESSAGES, preferredLocale } from '../src/ui/i18n/messages';
import { defaultSettings, parseSettings } from '../src/ui/stores/settingsSchema';

describe('settings storage', () => {
  const defaults = defaultSettings('en', false);
  it('survives missing, broken and foreign data', () => {
    for (const raw of [null, '', '{', 'null', '[]', '"x"', '42']) expect(parseSettings(raw, defaults)).toEqual(defaults);
  });
  it('keeps good fields and repairs bad ones', () => {
    const raw = JSON.stringify({ locale: 'th', quality: 'ultra', fov: 900, sensitivity: 'fast', invertY: true });
    expect(parseSettings(raw, defaults)).toEqual({ ...defaults, locale: 'th', fov: 95, invertY: true });
  });
  it('round-trips', () => {
    const custom = { ...defaults, locale: 'ja' as const, brightness: 1.5, showFps: true };
    expect(parseSettings(JSON.stringify(custom), defaults)).toEqual(custom);
  });
});

describe('translations', () => {
  it('has text for every key in every language', () => {
    for (const locale of LOCALES) for (const [key, text] of Object.entries(MESSAGES[locale])) expect(text.trim(), `${locale} ${key}`).not.toBe('');
  });
  it('follows the browser language', () => {
    expect(preferredLocale(['fr-FR', 'th-TH', 'en'])).toBe('th');
    expect(preferredLocale(['ja'])).toBe('ja');
    expect(preferredLocale(['de'])).toBe('en');
  });
});

describe('trailer', () => {
  it('shows one text at a time, long enough to read, inside the clip', () => {
    let end = 0;
    for (const { from, to, show } of TRAILER_CUES) {
      expect(from, show).toBeGreaterThanOrEqual(end);
      expect(to - from, show).toBeGreaterThanOrEqual(1.2);
      end = to;
    }
    expect(end).toBeLessThan(TRAILER_SECONDS);
  });
  it('finds the text for a moment', () => {
    const [first] = TRAILER_CUES;
    expect(cueAt(first!.from)).toBe(first);
    expect(cueAt(first!.to)).toBeNull();
    expect(cueAt(0)).toBeNull();
  });
});

describe('architecture', () => {
  it('keeps Vue out of the engine', () => {
    const files = import.meta.glob('../src/engine/**/*.ts', { query: '?raw', import: 'default', eager: true });
    expect(Object.keys(files).length).toBeGreaterThan(20);
    for (const [path, source] of Object.entries(files)) {
      expect(source, path).not.toMatch(/from '(vue|pinia|vue-router|@lucide\/vue|(\.\.\/)+ui\/)/);
    }
  });
});
