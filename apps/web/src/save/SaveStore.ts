import type { GameState } from '../engine/story/state';
import { mergeProfiles, parseProfile, parseSlots } from './schema';
import { isSave, SAVE_VERSION, SLOT_IDS, stampOf, type Profile, type SaveRecord, type SlotId, type Slots } from './types';

export type Shelf = Pick<Storage, 'getItem' | 'setItem'> & Partial<Pick<Storage, 'removeItem'>>;

const KEYS = { slots: 'last-train.saves', profile: 'last-train.profile' } as const;
/** Nobody should be sent back to a checkpoint they can only lose from. */
const LEAST_SANITY = 45;

/** Saves and lasting progress on this device. Works without a network, and survives blocked storage for the visit. */
export class SaveStore {
  slots: Slots;
  profile: Profile;
  /** False once the browser refuses to keep data. */
  durable = true;

  constructor(
    private readonly shelf: Shelf | null,
    private readonly now: () => number = Date.now,
  ) {
    this.slots = parseSlots(this.read(KEYS.slots));
    this.profile = parseProfile(this.read(KEYS.profile));
  }

  save(slot: SlotId, state: GameState): void {
    const at = this.stamp(slot);
    this.slots = { ...this.slots, [slot]: { version: SAVE_VERSION, savedAt: at, state: structuredClone(state) } };
    this.write(KEYS.slots, this.slots);
  }

  remove(slot: SlotId): void {
    if (!this.slots[slot]) return;
    this.slots = { ...this.slots, [slot]: { deletedAt: this.stamp(slot) } };
    this.write(KEYS.slots, this.slots);
  }

  get(slot: SlotId): SaveRecord | null {
    const found = this.slots[slot];
    return isSave(found) ? found : null;
  }

  /** The game to carry on with. */
  newest(): SaveRecord | null {
    return SLOT_IDS.map((id) => this.get(id)).reduce((best, save) => (save && (!best || save.savedAt > best.savedAt) ? save : best), null);
  }

  /** A state that is safe to change and fair to start from. */
  static resume(record: SaveRecord): GameState {
    const state = structuredClone(record.state);
    state.sanity = Math.max(LEAST_SANITY, state.sanity);
    return state;
  }

  /** Adds to what the player has seen. True when something was new. */
  collect(found: Partial<Profile>): boolean {
    const merged = mergeProfiles(this.profile, { chapters: [], documents: [], endings: [], achievements: [], ...found });
    const grew = (Object.keys(merged) as (keyof Profile)[]).some((key) => merged[key].length > this.profile[key].length);
    if (!grew) return false;
    this.profile = merged;
    this.write(KEYS.profile, merged);
    return true;
  }

  /** Takes in the state of another device: the newer slot wins, progress adds up. */
  merge(slots: Slots, profile: Profile): void {
    const next: Slots = { ...this.slots };
    for (const id of SLOT_IDS) {
      const [mine, theirs] = [next[id], slots[id]];
      if (theirs && (!mine || stampOf(theirs) > stampOf(mine))) next[id] = theirs;
    }
    this.slots = next;
    this.write(KEYS.slots, next);
    this.collect(profile);
  }

  /** Always later than what it replaces, even when the clock was turned back. */
  private stamp(slot: SlotId): number {
    const old = this.slots[slot];
    return Math.max(this.now(), old ? stampOf(old) + 1 : 0);
  }

  private read(key: string): unknown {
    try {
      return JSON.parse(this.shelf?.getItem(key) ?? 'null');
    } catch {
      return null;
    }
  }

  private write(key: string, value: unknown): void {
    try {
      if (!this.shelf) throw new Error('No storage');
      this.shelf.setItem(key, JSON.stringify(value));
      this.durable = true;
    } catch {
      this.durable = false;
    }
  }
}
