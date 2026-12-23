export type GhostId = 'conductor' | 'passenger' | 'faceless';

/** How one kind of ghost perceives and moves. Lengths in metres, times in seconds. */
export interface Archetype {
  id: GhostId;
  /** Metres seen in light, and half the width of the view in radians. */
  sight: { range: number; halfAngle: number };
  /** 1 hears exactly as far as a noise carries. */
  hearing: number;
  /** Seconds of clear view at arm's length until it is sure. */
  noticeSeconds: number;
  speed: { patrol: number; investigate: number; chase: number };
  /** Keeps following this long after losing sight. */
  memory: number;
  searchSeconds: number;
  idleSeconds: [min: number, max: number];
  attackRange: number;
  /** Rest after catching somebody. */
  restSeconds: number;
  /** Never leaves its own carriage. */
  confined: boolean;
  opensDoors: boolean;
  trait: 'relentless' | 'sleeper' | 'unseen';
}

export const ARCHETYPES: Readonly<Record<GhostId, Archetype>> = {
  /** Walks the whole train. Never runs, never tires. Hiding beats running. */
  conductor: {
    id: 'conductor', sight: { range: 11, halfAngle: 0.75 }, hearing: 1, noticeSeconds: 0.9, speed: { patrol: 1.15, investigate: 1.7, chase: 2.7 },
    memory: 4, searchSeconds: 9, idleSeconds: [1.5, 4], attackRange: 0.95, restSeconds: 9, confined: false, opensDoors: true, trait: 'relentless',
  },
  /** Asleep in its seat until light or noise wakes it. Calms down when you stand still in the dark. */
  passenger: {
    id: 'passenger', sight: { range: 5, halfAngle: 1.4 }, hearing: 1.2, noticeSeconds: 0.7, speed: { patrol: 0.7, investigate: 1, chase: 1.75 },
    memory: 2, searchSeconds: 4, idleSeconds: [9999, 9999], attackRange: 0.85, restSeconds: 8, confined: true, opensDoors: false, trait: 'sleeper',
  },
  /** Always knows where you are, but only moves while nobody is looking at her. */
  faceless: {
    id: 'faceless', sight: { range: 30, halfAngle: Math.PI }, hearing: 0, noticeSeconds: 0.01, speed: { patrol: 1, investigate: 1.6, chase: 2.3 },
    memory: 30, searchSeconds: 3, idleSeconds: [2, 5], attackRange: 0.8, restSeconds: 12, confined: true, opensDoors: false, trait: 'unseen',
  },
};

export const FACELESS = {
  /** Steady torchlight for this long makes her leave. */
  banishSeconds: 2.4,
  /** Gone for this long afterwards. */
  goneSeconds: 14,
  /** Sanity lost per second while looking at her. */
  gazeDrain: 7,
} as const;

export const SLEEPER = { torchWakeSeconds: 1.1, calmSeconds: 2.4 } as const;

/** How far the player's movement can be heard. */
export const NOISE = { sprint: 8, walk: 3.4, crouch: 0.7, door: 6.5, alarm: 24 } as const;
