import {
  ACHIEVEMENT_IDS, CAR_IDS, CHAPTER_IDS, CHOICE_IDS, DOCUMENT_IDS, ENDING_IDS, FLAG_IDS, ITEM_IDS,
} from '../engine/story/ids';
import { createState, INVENTORY_SLOTS, type GameState } from '../engine/story/state';
import { SAVE_VERSION, SLOT_IDS, type Profile, type SaveRecord, type Slot, type Slots } from './types';

type Loose = Record<string, unknown>;
export type Migration = (state: Loose) => Loose;

/** `MIGRATIONS[n]` turns the state of a version n save into version n + 1. */
const MIGRATIONS: Readonly<Record<number, Migration>> = {};

const object = (value: unknown): Loose | null => (value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Loose) : null);
const number = (value: unknown, fallback: number, min = -Infinity, max = Infinity): number =>
  typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
const known = <T extends string>(ids: readonly T[], value: unknown): T | null => ids.find((id) => id === value) ?? null;
/** The known ids in a list, once each and in their proper order. */
const subset = <T extends string>(ids: readonly T[], value: unknown): T[] => (Array.isArray(value) ? ids.filter((id) => value.includes(id)) : []);

/** Null when the essentials are missing. Everything else is repaired field by field. */
export function parseState(value: unknown): GameState | null {
  const data = object(value);
  const chapter = known(CHAPTER_IDS, data?.chapter);
  const place = object(data?.place);
  const car = known(CAR_IDS, place?.car);
  if (!data || !chapter || !place || !car) return null;

  const base = createState();
  const flags = object(data.flags) ?? {};
  const choices = object(data.choices) ?? {};
  const bag = Array.isArray(data.inventory) ? data.inventory : [];
  return {
    chapter,
    flags: Object.fromEntries(FLAG_IDS.filter((id) => flags[id] === true).map((id) => [id, true])),
    inventory: Array.from({ length: INVENTORY_SLOTS }, (_, i) => known(ITEM_IDS, bag[i])),
    omamori: Math.round(number(data.omamori, 0, 0, 3)),
    documents: subset(DOCUMENT_IDS, data.documents),
    choices: Object.fromEntries(CHOICE_IDS.filter((id) => typeof choices[id] === 'string').map((id) => [id, choices[id] as string])),
    sanity: number(data.sanity, base.sanity, 0, 100),
    timesCaught: Math.round(number(data.timesCaught, 0, 0)),
    place: { car, x: number(place.x, 0, -1.4, 1.4), z: number(place.z, 0, -9.6, 9.6), yaw: number(place.yaw, 0) },
    playSeconds: number(data.playSeconds, 0, 0),
    seed: number(data.seed, 1),
  };
}

/** Reads a save of any past version. Null for damaged data and for saves from a newer game. */
export function parseSave(value: unknown, migrations = MIGRATIONS, target: number = SAVE_VERSION): SaveRecord | null {
  const data = object(value);
  let state = object(data?.state);
  let version = number(data?.version, 0);
  const savedAt = number(data?.savedAt, 0);
  if (!state || savedAt <= 0 || version < 1 || version > target) return null;
  for (; version < target; version++) {
    const migrate = migrations[version];
    if (!migrate) return null;
    state = migrate(state);
  }
  const parsed = parseState(state);
  return parsed && { version: SAVE_VERSION, savedAt, state: parsed };
}

export function parseSlot(value: unknown): Slot | null {
  const deletedAt = number(object(value)?.deletedAt, 0);
  return deletedAt > 0 ? { deletedAt } : parseSave(value);
}

export function parseSlots(value: unknown): Slots {
  const data = object(value) ?? {};
  const slots: Slots = {};
  for (const id of SLOT_IDS) {
    const slot = parseSlot(data[id]);
    if (slot) slots[id] = slot;
  }
  return slots;
}

export function parseProfile(value: unknown): Profile {
  const data = object(value) ?? {};
  const chapters = subset(CHAPTER_IDS, data.chapters);
  return {
    // The first chapter is always open.
    chapters: chapters.includes('prologue') ? chapters : ['prologue', ...chapters],
    documents: subset(DOCUMENT_IDS, data.documents),
    endings: subset(ENDING_IDS, data.endings),
    achievements: subset(ACHIEVEMENT_IDS, data.achievements),
  };
}

export function mergeProfiles(a: Profile, b: Profile): Profile {
  return parseProfile({
    chapters: [...a.chapters, ...b.chapters],
    documents: [...a.documents, ...b.documents],
    endings: [...a.endings, ...b.endings],
    achievements: [...a.achievements, ...b.achievements],
  });
}
