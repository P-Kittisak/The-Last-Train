import { PlaneGeometry } from 'three';
import type { Box } from '../core/math';
import type { GeometryBatch } from './GeometryBatch';
import type { CarPlan, Furniture } from './plans';
import type { CarMaterials } from './trainMaterials';

type Batches = Record<keyof CarMaterials, GeometryBatch>;
type Of<K extends Furniture['kind']> = Extract<Furniture, { kind: K }>;

/** Both faces of a piece of furniture: what stops the player, and what it looks like. */
interface Piece<K extends Furniture['kind']> {
  solids(f: Of<K>): Box[];
  build(f: Of<K>, b: Batches): void;
}

const WALL = 1.4;
const box = (x0: number, x1: number, y1: number, z0: number, z1: number): Box => ({
  center: { x: (x0 + x1) / 2, y: y1 / 2, z: (z0 + z1) / 2 },
  half: { x: Math.abs(x1 - x0) / 2, y: y1 / 2, z: Math.abs(z1 - z0) / 2 },
});

const TABLE = { inner: 0.6, halfLength: 0.34, height: 0.74 } as const;
const SOFA = { inner: 0.58, depth: 0.5 } as const;
const COUNTER = { inner: 0.62, outer: 1.06, height: 1.02 } as const;
const LOCKER = { depth: 0.52, half: 0.3, height: 1.95 } as const;
const PANEL_DEPTH = 0.62;

const PIECES: { [K in Furniture['kind']]: Piece<K> } = {
  model: {
    solids: ({ solid, x, z }) => (solid ? [{ center: { x, y: solid[1] / 2, z }, half: { x: solid[0], y: solid[1] / 2, z: solid[2] } }] : []),
    // Loaded models are placed by the model library.
    build: () => {},
  },
  table: {
    solids: ({ side, z }) => [box(side * TABLE.inner, side * WALL, TABLE.height, z - TABLE.halfLength, z + TABLE.halfLength)],
    build({ side, z }, b) {
      const { inner, halfLength: l, height: h } = TABLE;
      const x = (v: number): number => side * v;
      b.wood.box([x(inner), h - 0.03, z - l], [x(WALL), h, z + l]);
      // The cloth: a thin top and three hanging sides with a wavy hem.
      b.linen.box([x(inner - 0.012), h, z - l - 0.012], [x(WALL - 0.01), h + 0.008, z + l + 0.012]);
      b.linen.add(drape(l * 2 + 0.024, 0.26, 5 + z).rotateY(side * -Math.PI / 2).translate(x(inner - 0.014), h - 0.122, z));
      for (const s of [-1, 1]) b.linen.add(drape(WALL - inner, 0.26, z * 3 + s).rotateY(s < 0 ? Math.PI : 0).translate(x((WALL + inner) / 2), h - 0.122, z + s * (l + 0.014)));
      b.chrome.bar([x(1), 0, z], [x(1), h - 0.03, z], 0.032, 12);
      b.chrome.bar([x(1), 0, z], [x(1), 0.02, z], 0.18, 20);
    },
  },
  sofa: {
    solids: ({ side, z, tall }) => [box(side * (tall ? 0.52 : SOFA.inner), side * WALL, 0.45, z - 0.27, z + 0.27), box(side * (tall ? 0.52 : SOFA.inner), side * WALL, tall ? 1.2 : 1, z - 0.27, z - 0.13)],
    build({ side, z, facing, tall }, b) {
      const inner = tall ? 0.52 : SOFA.inner;
      const x = (v: number): number => side * v;
      const at = (d: number): number => z + facing * d;
      const top = tall ? 1.24 : 1.02;
      b.wood.box([x(inner + 0.03), 0, at(-0.24)], [x(WALL - 0.02), 0.28, at(0.18)]);
      b.seat.box([x(inner + 0.02), 0.28, at(-0.18)], [x(WALL - 0.02), 0.44, at(0.24)]);
      b.seat.bar([x(inner + 0.02), 0.37, at(0.24)], [x(WALL - 0.02), 0.37, at(0.24)], 0.07, 14);
      b.seat.box([x(inner), 0.28, at(-0.27)], [x(WALL - 0.02), top, at(-0.15)]);
      b.seat.bar([x(inner), top, at(-0.21)], [x(WALL - 0.02), top, at(-0.21)], 0.062, 14);
      if (tall) {
        for (const edge of [inner - 0.02, WALL - 0.09]) {
          b.seat.box([x(edge), 0.3, at(-0.2)], [x(edge + 0.09), 0.62, at(0.2)]);
          b.wood.box([x(edge - 0.005), 0.62, at(-0.2)], [x(edge + 0.095), 0.645, at(0.23)]);
        }
        // White headrest cover, as in the old express trains.
        b.linen.box([x(inner + 0.12), top - 0.24, at(-0.146)], [x(WALL - 0.14), top + 0.05, at(-0.142)]);
        b.linen.bar([x(inner + 0.12), top, at(-0.21)], [x(WALL - 0.14), top, at(-0.21)], 0.066, 14);
      }
    },
  },
  counter: {
    solids: ({ side, z0, z1 }) => [box(side * COUNTER.inner, side * COUNTER.outer, COUNTER.height, z0, z1)],
    build({ side, z0, z1 }, b) {
      const x = (v: number): number => side * v;
      b.wood.box([x(COUNTER.inner + 0.05), 0.08, z0], [x(COUNTER.outer), COUNTER.height - 0.04, z1]);
      b.dark.box([x(COUNTER.inner + 0.08), 0, z0], [x(COUNTER.outer), 0.08, z1]);
      b.dark.box([x(COUNTER.inner), COUNTER.height - 0.04, z0 - 0.03], [x(COUNTER.outer + 0.02), COUNTER.height, z1 + 0.03]);
      for (let z = z0 + 0.1; z < z1 - 0.5; z += 0.7) b.panel.box([x(COUNTER.inner + 0.035), 0.18, z], [x(COUNTER.inner + 0.05), 0.88, z + 0.56]);
      b.chrome.bar([x(COUNTER.inner - 0.03), 0.16, z0], [x(COUNTER.inner - 0.03), 0.16, z1], 0.018, 10);
      // Shelves behind, with the light from below.
      for (const y of [1.25, 1.62]) b.wood.box([x(1.22), y, z0], [x(WALL), y + 0.03, z1]);
    },
  },
  locker: {
    solids: ({ side, z }) => [box(side * (WALL - LOCKER.depth), side * WALL, LOCKER.height, z - LOCKER.half, z + LOCKER.half)],
    build({ side, z, open }, b) {
      const { depth, half: l, height: h } = LOCKER;
      const front = side * (WALL - depth);
      const t = 0.015;
      if (open) {
        for (const s of [-1, 1]) b.frame.box([front, 0, z + s * l], [side * WALL, h, z + s * (l - t)]);
        b.frame.box([front, h - t, z - l], [side * WALL, h, z + l]);
        b.dark.box([side * (WALL - 0.02), 0, z - l], [side * WALL, h, z + l]);
        b.frame.box([front, 0.02, z + l], [side * (WALL - depth - 0.5), h - 0.02, z + l - 0.02]);
      } else {
        b.frame.box([front, 0, z - l], [side * WALL, h, z + l]);
        b.dark.box([front - side * 0.004, 0.05, z - 0.003], [front, h - 0.05, z + 0.003]);
      }
      if (!open) for (let i = 0; i < 6; i++) for (const s of [-1, 1]) b.dark.box([front - side * 0.003, 1.55 + i * 0.045, z + s * 0.06], [front, 1.565 + i * 0.045, z + s * 0.23]);
    },
  },
  curtain: {
    solids: () => [],
    build({ side, z }, b) {
      const [inner, outer] = [0.44, WALL - 0.02];
      const width = outer - inner;
      b.chrome.bar([side * inner, 2.08, z], [side * outer, 2.08, z], 0.011, 8);
      b.linen.add(folds(width, 1.75, z).translate(side * (inner + width / 2), 1.2, z));
      b.linen.add(folds(width, 1.75, z).rotateY(Math.PI).translate(side * (inner + width / 2), 1.2, z - 0.004));
    },
  },
  body: {
    solids: () => [],
    build({ x, z, empty }, b) {
      b.seat.box([x - 0.4, 0.5, z - 0.92], [x + 0.4, 0.6, z + 0.9]);
      b.linen.box([x - 0.24, 0.6, z - 0.88], [x + 0.24, 0.68, z - 0.56]);
      b.linen.add(shroud(empty ?? false, z).translate(x, 0.605, z));
    },
  },
  cabinetWall: {
    solids: ({ side, z0, z1 }) => [box(side * (WALL - PANEL_DEPTH), side * WALL, 2, z0, z1)],
    build({ side, z0, z1 }, b) {
      const front = side * (WALL - PANEL_DEPTH);
      b.frame.box([front, 0.06, z0], [side * WALL, 2.02, z1]);
      b.dark.box([front + side * 0.03, 0, z0], [side * WALL, 0.06, z1]);
      const face = (d: number): number => front - side * d;
      for (let z = z0 + 0.06, i = 0; z < z1 - 0.9; z += 1.02, i++) {
        b.dark.box([face(0.003), 0.12, z - 0.012], [front, 1.96, z]);
        b.chrome.bar([face(0.03), 1, z + 0.86], [face(0.03), 1.16, z + 0.86], 0.011, 8);
        if (i % 3 === 0) for (let k = 0; k < 9; k++) b.dark.box([face(0.004), 0.3 + k * 0.05, z + 0.15], [front, 0.318 + k * 0.05, z + 0.75]);
        else if (i % 3 === 1) b.warning.box([face(0.003), 1.45, z + 0.3], [front, 1.62, z + 0.6]);
        else for (let k = 0; k < 3; k++) b.glow.box([face(0.012), 1.5, z + 0.2 + k * 0.16], [front, 1.53, z + 0.23 + k * 0.16]);
      }
      b.chrome.bar([side * 1.2, 2.14, z0], [side * 1.2, 2.14, z1], 0.035, 12);
      b.chrome.bar([side * 1.08, 2.2, z0], [side * 1.08, 2.2, z1], 0.022, 10);
    },
  },
  console: {
    solids: () => [box(-WALL, WALL, 0.98, -9, -7.75)],
    build(_, b) {
      b.frame.box([-WALL, 0, -9], [WALL, 0.72, -7.95]);
      b.dark.box([-WALL, 0.72, -9], [WALL, 0.78, -7.75]);
      b.frame.box([-WALL, 0.78, -9], [WALL, 0.98, -8.45]);
      // Round gauges, all resting at zero, with the lit pins of the last timetable.
      for (let i = 0; i < 7; i++) {
        const x = -1.05 + i * 0.35;
        b.chrome.bar([x, 0.87, -8.46], [x, 0.87, -8.43], 0.075, 24);
        b.glow.bar([x, 0.87, -8.44], [x, 0.87, -8.426], 0.06, 24);
        b.dark.box([x - 0.004, 0.865, -8.426], [x + 0.004, 0.92, -8.422]);
      }
      for (const x of [-0.75, 0.75]) {
        b.chrome.bar([x, 0.78, -8.05], [x, 0.98, -8.02], 0.016, 10);
        b.dark.bar([x - 0.07, 0.99, -8.02], [x + 0.07, 0.99, -8.02], 0.024, 12);
      }
      // The emergency brake: the only red thing in here.
      b.warning.box([-0.09, 0.78, -8.2], [0.09, 0.8, -7.98]);
      b.brake.bar([0, 0.8, -8.09], [0, 0.93, -8.09], 0.016, 10);
      b.brake.bar([0, 0.93, -8.09], [0, 0.965, -8.09], 0.055, 20);
    },
  },
};

const piece = <K extends Furniture['kind']>(f: Of<K>): Piece<K> => PIECES[f.kind as K];

export const furnitureColliders = (plan: CarPlan): Box[] => plan.furniture.flatMap((f) => piece(f).solids(f as never));

export function buildFurniture(plan: CarPlan, batches: Batches): void {
  for (const f of plan.furniture) piece(f).build(f as never, batches);
}

const wavy = (v: number, seed: number): number => Math.sin(v * 23 + seed) * 0.5 + Math.sin(v * 47 + seed * 2.3) * 0.3;

/** A short hanging edge of cloth facing +z, centred on its origin. */
function drape(width: number, height: number, seed: number): PlaneGeometry {
  const geometry = new PlaneGeometry(width, height, Math.max(6, Math.round(width * 26)), 2);
  const position = geometry.getAttribute('position');
  for (let i = 0; i < position.count; i++) {
    const down = 0.5 - position.getY(i) / height;
    position.setZ(i, wavy(position.getX(i), seed) * 0.018 * down);
    if (down > 0.9) position.setY(i, position.getY(i) + wavy(position.getX(i) * 0.6, seed + 4) * 0.012);
  }
  return metres(geometry, width, height);
}

function folds(width: number, height: number, seed: number): PlaneGeometry {
  const geometry = new PlaneGeometry(width, height, 60, 6);
  const position = geometry.getAttribute('position');
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const down = 0.5 - position.getY(i) / height;
    position.setZ(i, Math.sin(x * 46 + seed) * 0.024 + wavy(x, seed) * 0.03 * down);
  }
  return metres(geometry, width, height);
}

/** A sheet laid over somebody lying on their back, or thrown back from an empty bed. */
function shroud(empty: boolean, seed: number): PlaneGeometry {
  const [w, l] = [1.02, 1.95];
  const geometry = new PlaneGeometry(w, l, 40, 72).rotateX(-Math.PI / 2);
  const position = geometry.getAttribute('position');
  const bump = (x: number, z: number, cx: number, cz: number, rx: number, rz: number, h: number): number => h * Math.exp(-(((x - cx) / rx) ** 2) - ((z - cz) / rz) ** 2);
  for (let i = 0; i < position.count; i++) {
    const [x, z] = [position.getX(i), position.getZ(i)];
    const over = Math.max(0, Math.abs(x) - 0.4);
    let y = wavy(x + z * 0.7, seed) * 0.009 + wavy(z * 0.8 - x, seed + 2) * 0.008;
    if (empty) {
      if (z < 0.1) { position.setZ(i, 0.1 + (z - 0.1) * 0.12); y += 0.05 + Math.abs(wavy(x * 2 + z * 3, seed)) * 0.07; }
    } else {
      y += Math.max(
        bump(x, z, 0, -0.76, 0.11, 0.13, 0.2), bump(x, z, 0, -0.35, 0.24, 0.3, 0.21), bump(x, z, 0, 0.02, 0.22, 0.26, 0.16),
        bump(x, z, -0.1, 0.4, 0.09, 0.45, 0.13), bump(x, z, 0.1, 0.4, 0.09, 0.45, 0.13), bump(x, z, -0.1, 0.84, 0.07, 0.07, 0.24), bump(x, z, 0.1, 0.84, 0.07, 0.07, 0.24),
      );
    }
    position.setY(i, y - over * 2.4);
    if (over > 0) position.setX(i, Math.sign(x) * (0.405 + over * 0.25 + wavy(z, seed) * 0.012));
  }
  return metres(geometry, w, l);
}

function metres(geometry: PlaneGeometry, width: number, height: number): PlaneGeometry {
  const uv = geometry.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * width, uv.getY(i) * height);
  geometry.computeVertexNormals();
  return geometry;
}
