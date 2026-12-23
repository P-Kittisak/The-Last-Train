import type { CarId, DocumentId, HideId, PropId } from '../story/ids';
import type { ModelName } from './plans';
import type { PersonName } from './ModelLibrary';
import type { ClipName } from './people';

export type PropLook =
  | { kind: 'model'; model: ModelName; ry?: number; scale?: number; /** Lift from the target's centre. */ dy?: number }
  | { kind: 'paper'; document: DocumentId; width: number; height: number; wall?: 'left' | 'right' | 'front' | 'back'; ry?: number }
  | { kind: 'person'; person: PersonName; clip: ClipName; yaw: number; y?: number; shadow: boolean; watches: boolean }
  | { kind: 'shape'; shape: 'machine' | 'phone' | 'fuse' | 'comb' | 'bell' | 'intercom' | 'musicbox' | 'hook'; ry?: number }
  /** Part of the furniture; only the target exists. */
  | { kind: 'none' };

export interface PropPlace {
  car: CarId;
  /** Centre of what the player aims at, relative to the carriage. */
  at: readonly [x: number, y: number, z: number];
  half: readonly [x: number, y: number, z: number];
  look: PropLook;
  /** Shows the small glint that marks things worth touching. */
  glint?: boolean;
}

const LEFT = Math.PI / 2;
const RIGHT = -Math.PI / 2;
const sheet = (car: CarId, document: DocumentId, at: PropPlace['at'], look: Partial<Extract<PropLook, { kind: 'paper' }>> = {}): PropPlace => {
  const { width = 0.21, height = 0.297, wall } = look;
  const half: PropPlace['half'] = wall === 'left' || wall === 'right' ? [0.03, height / 2, width / 2] : wall ? [width / 2, height / 2, 0.03] : [0.13, 0.03, 0.16];
  return { car, at, half, look: { kind: 'paper', document, width, height, ...look }, glint: true };
};
const lost = (at: PropPlace['at'], model: ModelName, ry: number, scale = 1): PropPlace => ({
  car: 'storage', at, half: [0.13, 0.12, 0.13], look: { kind: 'model', model, ry, scale, dy: -0.1 }, glint: true,
});
const bell = (z: number): PropPlace => ({ car: 'medical', at: [-1.36, 1.36, z], half: [0.05, 0.09, 0.07], look: { kind: 'shape', shape: 'bell', ry: LEFT }, glint: true });

export const PROP_PLACES: Readonly<Record<PropId, PropPlace>> = {
  'a.phone': { car: 'passengerA', at: [-1.02, 0.45, 0.1], half: [0.1, 0.05, 0.12], look: { kind: 'shape', shape: 'phone', ry: 0.4 }, glint: true },
  'a.oldwoman': { car: 'passengerA', at: [1.08, 0.75, -6.4], half: [0.28, 0.5, 0.26], look: { kind: 'person', person: 'oldwoman', clip: 'sit', yaw: RIGHT, shadow: true, watches: true } },
  'a.map': sheet('passengerA', 'routemap', [-0.92, 1.5, -8.96], { width: 0.7, height: 0.44, wall: 'front' }),
  'a.fare': sheet('passengerA', 'fare', [0.72, 1.5, -8.96], { width: 0.3, height: 0.42, wall: 'front' }),
  'a.oldticket': sheet('passengerA', 'oldticket', [-1.05, 0.435, 6.6], { width: 0.085, height: 0.055, ry: 0.5 }),
  'a.machine': { car: 'passengerA', at: [1.13, 0.95, -8.45], half: [0.27, 0.8, 0.3], look: { kind: 'shape', shape: 'machine', ry: RIGHT }, glint: true },

  'b.child': { car: 'passengerB', at: [-1.12, 0.55, -4.4], half: [0.2, 0.5, 0.22], look: { kind: 'person', person: 'child', clip: 'weep', yaw: LEFT, shadow: false, watches: false } },
  'b.newspaper': sheet('passengerB', 'newspaper', [1.05, 0.436, -1.3], { width: 0.28, height: 0.4, ry: 1.8 }),
  'b.fuse': { car: 'passengerB', at: [1.02, 0.47, 6.1], half: [0.1, 0.07, 0.12], look: { kind: 'shape', shape: 'fuse', ry: 0.7 }, glint: true },
  'b.breaker': { car: 'passengerB', at: [-0.92, 1.42, 8.86], half: [0.3, 0.32, 0.12], look: { kind: 'model', model: 'powerbox', ry: Math.PI, dy: 0 }, glint: true },

  'd.waiter': { car: 'dining', at: [1.18, 1.2, 3.6], half: [0.2, 0.5, 0.28], look: { kind: 'person', person: 'salaryman', clip: 'idle', yaw: RIGHT, shadow: false, watches: true } },
  'd.slip': sheet('dining', 'kitchen', [0.8, 1.03, 3], { width: 0.13, height: 0.2, ry: 0.9 }),
  'd.clock': { car: 'dining', at: [1.1, 1.45, -8.2], half: [0.2, 0.5, 0.28], look: { kind: 'none' }, glint: true },
  'd.drawer': { car: 'dining', at: [-1.08, 0.62, 5.4], half: [0.3, 0.32, 0.6], look: { kind: 'none' }, glint: true },

  's.ledger': { car: 'storage', at: [0.98, 0.6, -7.75], half: [0.26, 0.06, 0.26], look: { kind: 'model', model: 'books', ry: 0.3, scale: 0.8, dy: -0.04 }, glint: true },
  's.watch': lost([-0.98, 1.05, -4.35], 'watch', LEFT, 1.4),
  's.camera': lost([0.96, 1.05, -0.95], 'camera', RIGHT),
  's.duck': lost([-0.98, 0.54, 4.55], 'duck', LEFT, 0.75),
  's.alarm': lost([0.96, 1.5, 4.55], 'alarm', RIGHT),
  's.gloves': lost([-1, 0.55, 6.75], 'gloves', 0.6),
  's.comb': { car: 'storage', at: [0.95, 1.43, 7.95], half: [0.1, 0.05, 0.12], look: { kind: 'shape', shape: 'comb', ry: 0.5 }, glint: true },
  's.tag': sheet('storage', 'tag', [-0.86, 0.5, 2.6], { width: 0.07, height: 0.13, wall: 'left' }),
  's.letter': sheet('storage', 'letter', [0.92, 0.945, 5.1], { width: 0.18, height: 0.25, ry: 1.3 }),

  'm.log': sheet('medical', 'nurse', [0.95, 0.565, -7.8], { ry: 1.9 }),
  'm.musicbox': { car: 'medical', at: [1.1, 1.0, 0.75], half: [0.14, 0.1, 0.17], look: { kind: 'shape', shape: 'musicbox', ry: RIGHT }, glint: true },
  'm.lullaby': sheet('medical', 'lullaby', [1.375, 1.45, 2.2], { width: 0.24, height: 0.33, wall: 'right' }),
  'm.bell1': bell(-7.4),
  'm.bell2': bell(-4.7),
  'm.bell3': bell(-2),
  'm.bell4': bell(0.7),
  'm.intercom': { car: 'medical', at: [1.36, 1.4, -6.5], half: [0.06, 0.14, 0.12], look: { kind: 'shape', shape: 'intercom', ry: RIGHT }, glint: true },
  'm.woman': { car: 'medical', at: [-0.85, 1.05, 6.7], half: [0.3, 0.8, 0.3], look: { kind: 'person', person: 'faceless', clip: 'weep', yaw: Math.PI, shadow: false, watches: false } },

  'l.yui': { car: 'lastCar', at: [1.08, 0.75, 7.4], half: [0.28, 0.5, 0.28], look: { kind: 'person', person: 'schoolgirl', clip: 'sit', yaw: RIGHT, shadow: true, watches: true } },
  'l.diary': sheet('lastCar', 'yuidiary', [1.05, 0.436, 6.4], { width: 0.15, height: 0.21, ry: 1.2 }),
  'l.manifest': sheet('lastCar', 'manifest', [-1.05, 0.436, 1.7], { width: 0.24, height: 0.34, ry: 1.7 }),
  'l.hook': { car: 'lastCar', at: [-0.85, 1.5, 8.93], half: [0.1, 0.14, 0.06], look: { kind: 'shape', shape: 'hook', ry: Math.PI }, glint: true },

  'f.portrait': { car: 'firstClass', at: [-1.37, 1.45, -0.95], half: [0.05, 0.27, 0.35], look: { kind: 'model', model: 'frame', ry: LEFT, scale: 1.1, dy: 0 }, glint: true },
  'f.orders': sheet('firstClass', 'orders', [0.95, 0.565, -7.25], { ry: 1.4 }),
  'c.conductor': { car: 'cab', at: [0, 1.1, -6.8], half: [0.35, 0.9, 0.3], look: { kind: 'person', person: 'conductor', clip: 'idle', yaw: Math.PI, shadow: false, watches: false } },
};

export interface HidePlace {
  car: CarId;
  at: readonly [number, number, number];
  half: readonly [number, number, number];
  /** Where the player's eyes are while hiding, and which way they look. */
  eye: readonly [number, number, number];
  yaw: number;
}

const seat = (car: CarId, side: -1 | 1, z: number): HidePlace => ({
  car, at: [side * 1.12, 0.6, z], half: [0.26, 0.25, 0.28], eye: [side * 1.1, 1.08, z], yaw: side * Math.PI * 0.5,
});

export const HIDE_PLACES: Readonly<Record<HideId, HidePlace>> = {
  'a.hide': seat('passengerA', -1, 2.6),
  'b.hide': seat('passengerB', -1, 0.4),
  'l.hide': seat('lastCar', -1, -2.4),
  'd.hide1': { car: 'dining', at: [-0.95, 0.4, -2.1], half: [0.38, 0.3, 0.3], eye: [-0.95, 0.5, -2.1], yaw: -Math.PI / 2 },
  'd.hide2': { car: 'dining', at: [0.95, 0.4, -2.9], half: [0.38, 0.3, 0.3], eye: [0.95, 0.5, -2.9], yaw: Math.PI / 2 },
  's.hide1': { car: 'storage', at: [-1.12, 1, -7.05], half: [0.22, 0.85, 0.24], eye: [-1.12, 1.5, -7.05], yaw: -Math.PI / 2 },
  's.hide2': { car: 'storage', at: [1.12, 1, 6.55], half: [0.22, 0.85, 0.24], eye: [1.12, 1.5, 6.55], yaw: Math.PI / 2 },
  'm.hide1': { car: 'medical', at: [0.95, 1.1, -3.75], half: [0.34, 0.8, 0.4], eye: [1.15, 1.45, -3.75], yaw: Math.PI / 2 },
  'm.hide2': { car: 'medical', at: [0.95, 1.1, 5.75], half: [0.34, 0.8, 0.4], eye: [1.15, 1.45, 5.75], yaw: Math.PI / 2 },
  'f.hide': { car: 'firstClass', at: [1, 0.55, 3.05], half: [0.35, 0.4, 0.22], eye: [1, 0.85, 3.05], yaw: Math.PI / 2 },
};
