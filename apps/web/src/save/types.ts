import type { AchievementId, ChapterId, DocumentId, EndingId } from '../engine/story/ids';
import type { GameState } from '../engine/story/state';

export const SAVE_VERSION = 1;
export const SLOT_IDS = ['auto', '1', '2', '3'] as const;
export type SlotId = (typeof SLOT_IDS)[number];
export const MANUAL_SLOTS = ['1', '2', '3'] as const satisfies readonly SlotId[];

export interface SaveRecord {
  version: typeof SAVE_VERSION;
  /** Milliseconds since 1970. The newer save wins when two devices disagree. */
  savedAt: number;
  state: GameState;
}

/** A deleted slot remembers when, so the deletion reaches other devices too. */
export interface Tombstone {
  deletedAt: number;
}
export type Slot = SaveRecord | Tombstone;
export type Slots = Partial<Record<SlotId, Slot>>;

export const isSave = (slot: Slot | undefined): slot is SaveRecord => slot !== undefined && 'state' in slot;
export const stampOf = (slot: Slot): number => (isSave(slot) ? slot.savedAt : slot.deletedAt);

/** What a player keeps across playthroughs. It only ever grows. */
export interface Profile {
  chapters: ChapterId[];
  documents: DocumentId[];
  endings: EndingId[];
  achievements: AchievementId[];
}
