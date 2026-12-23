import { z } from 'zod';

export const SLOTS = ['auto', '1', '2', '3'] as const;
export type Slot = (typeof SLOTS)[number];

/** Names from the story. The server keeps them without knowing them, so the story can grow without it. */
export const Id = z.string().regex(/^[A-Za-z0-9_.]{1,40}$/);
const Stamp = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);

export const State = z.object({
  chapter: Id,
  flags: z.record(Id, z.boolean()).refine((f) => Object.keys(f).length <= 200, 'too many flags'),
  inventory: z.array(Id.nullable()).max(12),
  omamori: z.number().int().min(0).max(99),
  documents: z.array(Id).max(100),
  choices: z.record(Id, Id).refine((c) => Object.keys(c).length <= 100, 'too many choices'),
  sanity: z.number().min(0).max(100),
  timesCaught: z.number().int().min(0),
  place: z.object({ car: Id, x: z.number(), z: z.number(), yaw: z.number() }),
  playSeconds: z.number().min(0),
  seed: z.number(),
});

export const Save = z.object({ version: z.number().int().min(1).max(1000), savedAt: Stamp, state: State });
export const Tombstone = z.object({ deletedAt: Stamp });
export const SlotContent = z.union([Save, Tombstone]);
export type SlotContent = z.infer<typeof SlotContent>;
export const Slots = z.partialRecord(z.enum(SLOTS), SlotContent);
export type Slots = z.infer<typeof Slots>;

export const stampOf = (slot: SlotContent): number => ('state' in slot ? slot.savedAt : slot.deletedAt);
