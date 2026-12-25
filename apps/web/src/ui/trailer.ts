import type { MessageKey } from './i18n/messages';

export const TRAILER_FILE = 'video/trailer.mp4';
export const TRAILER_SECONDS = 58;

interface Cue {
  /** Seconds into the clip. */
  from: number;
  to: number;
  /** A line at the foot of the picture, words alone in the dark, or the name of the game. */
  look: 'line' | 'alone' | 'title';
  show: 'title' | Extract<MessageKey, `trailer.${string}`>;
}

/** The clip itself holds no words, so that everybody reads it in their own language. */
export const TRAILER_CUES: readonly Cue[] = [
  { from: 1.1, to: 3.3, look: 'line', show: 'trailer.date' },
  { from: 3.7, to: 6.7, look: 'line', show: 'trailer.vanished' },
  { from: 7.4, to: 8.9, look: 'alone', show: 'trailer.back' },
  { from: 16.9, to: 19.3, look: 'line', show: 'trailer.sister' },
  { from: 25.3, to: 26.6, look: 'line', show: 'trailer.tickets' },
  { from: 27.4, to: 29.5, look: 'line', show: 'trailer.passengers' },
  { from: 31, to: 33.2, look: 'line', show: 'trailer.conductor' },
  { from: 33.8, to: 36.5, look: 'line', show: 'trailer.standing' },
  { from: 48.7, to: 50.3, look: 'alone', show: 'trailer.counted' },
  { from: 50.5, to: 54.1, look: 'title', show: 'title' },
];

export const cueAt = (time: number): Cue | null => TRAILER_CUES.find(({ from, to }) => time >= from && time < to) ?? null;

const KEY = 'last-train.trailer';
/** Also right where the browser refuses to keep data: then it is offered once a visit. */
let seen = false;

export function trailerSeen(): boolean {
  try {
    seen ||= localStorage.getItem(KEY) !== null;
  } catch {
    // Storage can be blocked. The game still has to run.
  }
  return seen;
}

export function markTrailerSeen(): void {
  seen = true;
  try {
    localStorage.setItem(KEY, 'seen');
  } catch {
    // Remembered for this visit only.
  }
}
