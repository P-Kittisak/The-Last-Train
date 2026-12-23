import type { GameSettings } from '../../engine/core/types';
import { LOCALES, type Locale } from '../i18n/messages';

export interface UserSettings extends GameSettings {
  locale: Locale;
  showFps: boolean;
  /** Lights up what is heard, for players who cannot hear it. */
  soundCues: boolean;
}

export const QUALITY_OPTIONS = ['auto', 'low', 'medium', 'high'] as const;

export const RANGES = {
  sensitivity: { min: 0.3, max: 2.5, step: 0.1 },
  fov: { min: 55, max: 95, step: 1 },
  brightness: { min: 0.6, max: 2.2, step: 0.1 },
  volume: { min: 0, max: 1, step: 0.05 },
  effects: { min: 0, max: 1, step: 0.05 },
  ambience: { min: 0, max: 1, step: 0.05 },
} as const;

export const defaultSettings = (locale: Locale, reduceMotion: boolean): UserSettings => ({
  locale,
  quality: 'auto',
  sensitivity: 1,
  invertY: false,
  fov: 70,
  brightness: 1.2,
  reduceMotion,
  showFps: false,
  volume: 0.8,
  effects: 1,
  ambience: 0.8,
  soundCues: false,
});

/** Rebuilds settings from storage, falling back field by field when something is missing or odd. */
export function parseSettings(raw: string | null, defaults: UserSettings): UserSettings {
  let data: Record<string, unknown> = {};
  try {
    const parsed: unknown = JSON.parse(raw ?? '{}');
    if (parsed && typeof parsed === 'object') data = parsed as Record<string, unknown>;
  } catch {
    // Unreadable storage is the same as no storage.
  }
  const oneOf = <T extends string>(key: string, options: readonly T[], fallback: T): T =>
    options.find((o) => o === data[key]) ?? fallback;
  const flag = (key: string, fallback: boolean): boolean => (typeof data[key] === 'boolean' ? data[key] : fallback);
  const number = (key: keyof typeof RANGES): number => {
    const value = data[key];
    if (typeof value !== 'number' || !Number.isFinite(value)) return defaults[key];
    return Math.min(RANGES[key].max, Math.max(RANGES[key].min, value));
  };
  return {
    locale: oneOf('locale', LOCALES, defaults.locale),
    quality: oneOf('quality', QUALITY_OPTIONS, defaults.quality),
    sensitivity: number('sensitivity'),
    invertY: flag('invertY', defaults.invertY),
    fov: number('fov'),
    brightness: number('brightness'),
    reduceMotion: flag('reduceMotion', defaults.reduceMotion),
    showFps: flag('showFps', defaults.showFps),
    volume: number('volume'),
    effects: number('effects'),
    ambience: number('ambience'),
    soundCues: flag('soundCues', defaults.soundCues),
  };
}
