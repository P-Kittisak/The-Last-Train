import type { CarId } from '../story/ids';
import type { Side, Span } from './layout';
import type { LampFault } from './trainMotion';

export type ModelName =
  | 'alarm' | 'bed' | 'books' | 'bottles' | 'box' | 'cabinet' | 'camera' | 'crate' | 'crateSmall' | 'desk' | 'drawers' | 'duck' | 'extinguisher' | 'frame' | 'gloves'
  | 'grandfather' | 'lantern' | 'medbox' | 'oillamp' | 'powerbox' | 'rack' | 'radio' | 'stool' | 'suitcase' | 'teaset' | 'toolchest' | 'trashbag' | 'trashcan'
  | 'wallclock' | 'watch' | 'wheelchair';

/** Part of a side wall between two points along the carriage. */
export interface WallSection extends Span {
  kind: 'windows' | 'door' | 'blank';
  /** Leave out for both sides. */
  side?: Side;
  /** Luggage rack and advertising panels above. */
  overhead?: boolean;
}

export interface BenchSpan extends Span {
  side?: Side;
}

export type Furniture =
  | { kind: 'model'; model: ModelName; x: number; y?: number; z: number; ry?: number; scale?: number; solid?: [hx: number, height: number, hz: number] }
  | { kind: 'table'; side: Side; z: number }
  | { kind: 'sofa'; side: Side; z: number; facing: 1 | -1; tall?: boolean }
  | { kind: 'counter'; side: Side; z0: number; z1: number }
  | { kind: 'locker'; side: Side; z: number; open?: boolean }
  | { kind: 'curtain'; side: Side; z: number }
  | { kind: 'body'; x: number; z: number; empty?: boolean }
  | { kind: 'cabinetWall'; side: Side; z0: number; z1: number }
  | { kind: 'console' };

export interface CarPlan {
  sections: readonly WallSection[];
  benches: readonly BenchSpan[];
  poles: readonly number[];
  lamps: readonly number[];
  faults: readonly LampFault[];
  straps: boolean;
  front: 'door' | 'windscreen';
  furniture: readonly Furniture[];
  /** Seated passengers: how many, and whether they still cast a shadow. */
  crowd: { count: number; shadows: boolean };
}

const COMMUTER_SECTIONS: readonly WallSection[] = [
  { z0: -8.95, z1: -5.1, kind: 'windows', overhead: true },
  { z0: -5.1, z1: -3.7, kind: 'door' },
  { z0: -3.7, z1: 3.7, kind: 'windows', overhead: true },
  { z0: 3.7, z1: 5.1, kind: 'door' },
  { z0: 5.1, z1: 8.95, kind: 'windows', overhead: true },
];
const COMMUTER_BENCHES: readonly BenchSpan[] = [{ z0: -8.95, z1: -5.1 }, { z0: -3.7, z1: 3.7 }, { z0: 5.1, z1: 8.95 }];
const COMMUTER_POLES = [-5.13, -3.67, 3.67, 5.13] as const;
const LAMPS = [-7.2, -3.6, 0, 3.6, 7.2] as const;

const commuter = (faults: readonly LampFault[], crowd: CarPlan['crowd'], furniture: readonly Furniture[] = [], benches = COMMUTER_BENCHES): CarPlan => ({
  sections: COMMUTER_SECTIONS, benches, poles: COMMUTER_POLES, lamps: LAMPS, faults, straps: true, front: 'door', furniture, crowd,
});

const booth = (side: Side, z: number): Furniture[] => [
  { kind: 'sofa', side, z: z - 0.68, facing: 1 },
  { kind: 'table', side, z },
  { kind: 'sofa', side, z: z + 0.68, facing: -1 },
];
const rack = (side: Side, z: number): Furniture => ({ kind: 'model', model: 'rack', x: side * 1.08, z, ry: Math.PI / 2, solid: [0.31, 1.9, 0.46] });
const onRack = (model: ModelName, side: Side, z: number, shelf: 0 | 1 | 2 | 3, extra: Partial<Extract<Furniture, { kind: 'model' }>> = {}): Furniture => ({
  kind: 'model', model, x: side * 1.08, y: RACK_SHELVES[shelf], z, ry: Math.PI / 2, ...extra,
});
/** Heights at which things can stand on a storage rack. */
export const RACK_SHELVES = [0.42, 0.93, 1.39, 1.89] as const;
const armchairs = (z: number): Furniture[] => ([-1, 1] as const).map((side) => ({ kind: 'sofa', side, z, facing: -1, tall: true }));

/** Positions are metres from the middle of each carriage; -z is the front of the train. */
export const PLANS: Readonly<Record<CarId, CarPlan>> = {
  passengerA: commuter(['steady', 'steady', 'flicker', 'steady', 'dim'], { count: 7, shadows: true }, [
    { kind: 'model', model: 'suitcase', x: 1.18, y: 1.93, z: -2, ry: Math.PI / 2, scale: 0.34 },
    { kind: 'model', model: 'extinguisher', x: -1.25, y: 0, z: 4.4, ry: Math.PI / 2, scale: 0.9 },
  ], [{ z0: -8.95, z1: -5.1, side: -1 }, { z0: -7.8, z1: -5.1, side: 1 }, { z0: -3.7, z1: 3.7 }, { z0: 5.1, z1: 8.95 }]),

  passengerB: commuter(['dim', 'dead', 'flicker', 'dead', 'dim'], { count: 15, shadows: false }, [
    { kind: 'model', model: 'box', x: -1.15, y: 1.93, z: 6.4 },
    { kind: 'model', model: 'suitcase', x: -1.18, y: 1.93, z: -1.4, ry: Math.PI / 2, scale: 0.34 },
  ]),

  dining: {
    sections: [{ z0: -8.95, z1: 1.7, kind: 'windows' }, { z0: 1.7, z1: 8.95, kind: 'blank', side: 1 }, { z0: 1.7, z1: 8.95, kind: 'windows', side: -1 }],
    benches: [], poles: [], lamps: LAMPS, faults: ['dim', 'steady', 'flicker', 'steady', 'dim'], straps: false, front: 'door',
    furniture: [
      ...booth(-1, -6.9), ...booth(-1, -4.5), ...booth(-1, -2.1), ...booth(-1, 0.3), ...booth(1, -5.3), ...booth(1, -2.9), ...booth(1, -0.5),
      { kind: 'model', model: 'grandfather', x: 1.17, z: -8.2, ry: -Math.PI / 2, solid: [0.2, 2, 0.3] },
      { kind: 'counter', side: 1, z0: 2.5, z1: 7.4 },
      { kind: 'model', model: 'bottles', x: 0.88, y: 1.05, z: 6.7, ry: Math.PI / 2 },
      { kind: 'model', model: 'teaset', x: 0.86, y: 1.05, z: 4.5, ry: Math.PI / 2, scale: 0.8 },
      { kind: 'model', model: 'cabinet', x: -1.12, z: 5.4, ry: Math.PI / 2, solid: [0.28, 1.8, 0.82] },
      { kind: 'model', model: 'stool', x: -0.95, z: 7.1, solid: [0.1, 0.6, 0.1] },
      { kind: 'model', model: 'teaset', x: -0.98, y: 0.765, z: -4.5, scale: 0.7 },
      { kind: 'model', model: 'oillamp', x: -1.2, y: 0.765, z: -6.9 },
      { kind: 'model', model: 'oillamp', x: 1.2, y: 0.765, z: -2.9 },
      { kind: 'model', model: 'oillamp', x: -1.2, y: 0.765, z: 0.3 },
    ],
    crowd: { count: 0, shadows: false },
  },

  storage: {
    sections: [{ z0: -8.95, z1: 8.95, kind: 'blank' }],
    benches: [], poles: [], lamps: LAMPS, faults: ['dead', 'dead', 'flicker', 'dead', 'dead'], straps: false, front: 'door',
    furniture: [
      { kind: 'model', model: 'desk', x: 1.05, z: -7.6, ry: -Math.PI / 2, solid: [0.33, 0.56, 0.7] },
      { kind: 'model', model: 'lantern', x: 1.2, y: 0.56, z: -7.1 },
      { kind: 'locker', side: -1, z: -7.7 },
      { kind: 'locker', side: -1, z: -7.05, open: true },
      rack(-1, -5.6), rack(-1, -4.55), rack(-1, -1.4), rack(-1, -0.35), rack(-1, 0.7), rack(-1, 4.2), rack(-1, 5.25),
      rack(1, -4.6), rack(1, -3.55), rack(1, -0.9), rack(1, 0.15), rack(1, 3.1), rack(1, 4.15), rack(1, 5.2), rack(1, 7.7),
      { kind: 'model', model: 'crate', x: -1.05, z: -2.75, solid: [0.27, 0.46, 0.58] },
      { kind: 'model', model: 'crateSmall', x: -1.05, y: 0.45, z: -2.9, ry: Math.PI / 2 },
      { kind: 'model', model: 'suitcase', x: -1.08, z: 2.6, ry: Math.PI / 2, scale: 0.8, solid: [0.2, 0.7, 0.95] },
      { kind: 'model', model: 'crate', x: -1.05, z: 7, solid: [0.27, 0.46, 0.58] },
      { kind: 'model', model: 'trashbag', x: -1.05, z: 8.2, ry: 1, solid: [0.24, 0.5, 0.24] },
      { kind: 'model', model: 'trashcan', x: 1.12, z: 1.65, ry: Math.PI / 2, solid: [0.18, 0.55, 0.5] },
      { kind: 'locker', side: 1, z: 6.55, open: true },
      onRack('box', -1, -5.7, 1), onRack('box', -1, -5.4, 0, { ry: 1.2 }), onRack('suitcase', -1, -4.6, 2, { scale: 0.36 }), onRack('crateSmall', -1, -4.5, 0),
      onRack('suitcase', -1, -1.4, 0, { scale: 0.38 }), onRack('box', -1, -0.5, 2, { ry: 0.3 }), onRack('box', -1, -0.1, 1, { ry: 1.9 }), onRack('books', -1, 0.95, 1), onRack('crateSmall', -1, 0.7, 0),
      onRack('radio', -1, 4.2, 1), onRack('box', -1, 5.2, 0), onRack('suitcase', -1, 5.2, 2, { scale: 0.36 }), onRack('box', -1, 4.3, 3, { ry: 0.6 }),
      onRack('crateSmall', 1, -4.6, 1), onRack('box', 1, -3.6, 0, { ry: 1.4 }), onRack('suitcase', 1, -3.5, 2, { scale: 0.36 }), onRack('books', 1, -4.4, 2, { ry: -Math.PI / 2 }),
      onRack('box', 1, -1.1, 2), onRack('box', 1, 0.2, 0, { ry: 2.2 }), onRack('trashbag', 1, 0.1, 1, { scale: 0.7 }), onRack('suitcase', 1, 3.1, 1, { scale: 0.36 }),
      onRack('box', 1, 4.1, 0), onRack('box', 1, 5.2, 1, { ry: 0.2 }), onRack('crateSmall', 1, 5.2, 0), onRack('books', 1, 3.3, 0, { ry: -Math.PI / 2 }), onRack('box', 1, 7.8, 0, { ry: 1.1 }), onRack('suitcase', 1, 7.7, 1, { scale: 0.36 }),
    ],
    crowd: { count: 0, shadows: false },
  },

  medical: {
    sections: [{ z0: -8.95, z1: -5.2, kind: 'blank' }, { z0: -5.2, z1: 3.8, kind: 'windows', side: -1 }, { z0: -5.2, z1: 3.8, kind: 'blank', side: 1 }, { z0: 3.8, z1: 8.95, kind: 'blank' }],
    benches: [], poles: [], lamps: LAMPS, faults: ['steady', 'flicker', 'dim', 'steady', 'flicker'], straps: false, front: 'door',
    furniture: [
      ...[-6.9, -4.2, -1.5, 1.2].map((z): Furniture => ({ kind: 'model', model: 'bed', x: -0.92, z, solid: [0.46, 0.62, 1] })),
      { kind: 'body', x: -0.92, z: -6.9 }, { kind: 'body', x: -0.92, z: -4.2 }, { kind: 'body', x: -0.92, z: -1.5, empty: true }, { kind: 'body', x: -0.92, z: 1.2 },
      { kind: 'curtain', side: -1, z: -5.55 }, { kind: 'curtain', side: -1, z: -2.85 }, { kind: 'curtain', side: -1, z: -0.15 }, { kind: 'curtain', side: -1, z: 2.55 },
      { kind: 'model', model: 'desk', x: 1.05, z: -7.7, ry: -Math.PI / 2, solid: [0.33, 0.56, 0.7] },
      { kind: 'model', model: 'medbox', x: 1.1, y: 0.56, z: -7.25, ry: -1.3 },
      { kind: 'curtain', side: 1, z: -4.3 }, { kind: 'curtain', side: 1, z: -3.2 },
      { kind: 'model', model: 'wheelchair', x: 0.92, z: -1.6, ry: -2.2, solid: [0.4, 0.9, 0.4] },
      { kind: 'model', model: 'drawers', x: 1.17, z: 1, ry: -Math.PI / 2, solid: [0.23, 1.5, 0.52] },
      { kind: 'model', model: 'bed', x: 0.92, z: 3.9, solid: [0.46, 0.62, 1] }, { kind: 'body', x: 0.92, z: 3.9 },
      { kind: 'curtain', side: 1, z: 5.2 }, { kind: 'curtain', side: 1, z: 6.3 },
      { kind: 'model', model: 'trashcan', x: 1.12, z: -5.6, ry: Math.PI / 2, solid: [0.18, 0.55, 0.5] },
      { kind: 'model', model: 'medbox', x: 1.18, y: 1.45, z: 1.2, ry: -1.6 },
    ],
    crowd: { count: 0, shadows: false },
  },

  lastCar: commuter(['dim', 'steady', 'dim', 'steady', 'dim'], { count: 17, shadows: false }, [
    { kind: 'model', model: 'suitcase', x: 1.18, y: 1.93, z: 1.6, ry: Math.PI / 2, scale: 0.34 },
    { kind: 'model', model: 'box', x: -1.15, y: 1.93, z: 7.6, ry: 0.4 },
  ]),

  firstClass: {
    sections: [{ z0: -8.95, z1: -5, kind: 'blank' }, { z0: -5, z1: -1.9, kind: 'windows' }, { z0: -1.9, z1: 0, kind: 'blank' }, { z0: 0, z1: 8.95, kind: 'windows' }],
    benches: [], poles: [], lamps: LAMPS, faults: ['steady', 'steady', 'steady', 'dim', 'steady'], straps: false, front: 'door',
    furniture: [
      ...[7.6, 6.3, 5, 3.7, 2.4, 1.1, -2.7, -4].flatMap(armchairs),
      { kind: 'model', model: 'desk', x: 1.05, z: -7.4, ry: -Math.PI / 2, solid: [0.33, 0.56, 0.7] },
      { kind: 'model', model: 'oillamp', x: 1.2, y: 0.56, z: -6.95 },
      { kind: 'model', model: 'cabinet', x: -1.12, z: -7.3, ry: Math.PI / 2, solid: [0.28, 1.8, 0.82] },
      { kind: 'model', model: 'books', x: 1.15, y: 0.56, z: -7.6, ry: -Math.PI / 2 },
      { kind: 'model', model: 'frame', x: 1.385, y: 1.45, z: -0.95, ry: -Math.PI / 2, scale: 1.2 },
    ],
    crowd: { count: 0, shadows: false },
  },

  cab: {
    sections: [{ z0: -8.95, z1: -5.6, kind: 'windows' }, { z0: -5.6, z1: 8.95, kind: 'blank' }],
    benches: [], poles: [], lamps: [-6.6, -2, 2.6, 7.2], faults: ['dim', 'dead', 'flicker', 'dim'], straps: false, front: 'windscreen',
    furniture: [
      { kind: 'cabinetWall', side: -1, z0: -3.8, z1: 8.6 }, { kind: 'cabinetWall', side: 1, z0: -3.8, z1: 8.6 },
      { kind: 'model', model: 'toolchest', x: 1.05, z: -4.7, ry: -Math.PI / 2, solid: [0.2, 0.6, 0.32] },
      { kind: 'model', model: 'lantern', x: -1.15, z: -4.9 },
      { kind: 'console' },
    ],
    crowd: { count: 0, shadows: false },
  },
};
