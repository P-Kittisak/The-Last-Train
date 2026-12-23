import { Group, TorusGeometry } from 'three';
import { GeometryBatch, type Point } from './GeometryBatch';
import { buildFurniture } from './furniture';
import { BENCH, benchesOn, CAR, DOORWAY, POLE_X, RAIL, sectionsOn, SIDES, WINDOW, windowsIn, type Side, type Span } from './layout';
import type { CarPlan } from './plans';
import type { CarMaterials } from './trainMaterials';
import { posterUv } from './trainTextures';

type Batches = Record<keyof CarMaterials, GeometryBatch>;

const W = CAR.halfWidth;
const H = CAR.height;
const END = CAR.length / 2;

/** Builds the fixed interior of one carriage around z = 0. */
export function buildCarMesh(materials: CarMaterials, plan: CarPlan, posterOffset: number): Group {
  const batches = Object.fromEntries(Object.keys(materials).map((k) => [k, new GeometryBatch()])) as Batches;
  shell(batches, plan.lamps);
  for (const side of SIDES) {
    sectionsOn(plan, side).forEach((section, i) => {
      if (section.kind === 'door') sideDoor(batches, side, section);
      else if (section.kind === 'windows') windowWall(batches, side, section);
      else blankWall(batches, side, section);
      if (section.overhead) overhead(batches, side, section, posterOffset + i * 3 + (side > 0 ? 1 : 0));
      else if (section.kind !== 'door') cornice(batches, side, section);
    });
    for (const bench of benchesOn(plan, side)) bench3d(batches, side, bench);
    for (const z of plan.poles) pole(batches, side, z);
    if (plan.straps) rail(batches, side);
  }
  endWall(batches, 1);
  if (plan.front === 'door') endWall(batches, -1);
  else windscreen(batches);
  buildFurniture(plan, batches);

  const group = new Group();
  for (const key of Object.keys(batches) as (keyof CarMaterials)[]) {
    if (batches[key].empty) continue;
    const mesh = batches[key].build(materials[key]);
    if (key === 'glass' || key === 'sign') mesh.castShadow = false;
    if (key === 'glass') mesh.renderOrder = 2;
    mesh.name = key;
    group.add(mesh);
  }
  return group;
}

function shell(b: Batches, lamps: readonly number[]): void {
  b.floor.box([-W, -0.1, -END], [W, 0, END]);
  b.ceiling.box([-W, H, -END], [W, H + 0.08, END]);
  // Air duct along the ceiling with the lamp housings hanging from it.
  b.dark.box([-0.34, H - 0.05, -END], [0.34, H, END]);
  for (const z of lamps) b.frame.box([-0.2, H - 0.09, z - 0.72], [0.2, H - 0.05, z + 0.72]);
  for (let z = -END + 1; z < END; z += 1.8) {
    for (const x of [-0.29, 0.25]) b.chrome.box([x, H - 0.056, z], [x + 0.04, H - 0.049, z + 0.9]);
  }
}

function bench3d(b: Batches, side: Side, { z0, z1 }: Span): void {
  const front = W - BENCH.depth;
  const x = (v: number): number => side * v;
  b.dark.box([x(front + 0.06), 0, z0], [x(W), 0.3, z1]);
  b.warning.box([x(front + 0.045), 0, z0], [x(front + 0.062), 0.035, z1]);
  b.seat.box([x(front + 0.06), 0.3, z0 + 0.02], [x(W - 0.06), BENCH.seat, z1 - 0.02]);
  // A rounded front edge, so the cushion does not read as a crate.
  b.seat.bar([x(front + 0.06), 0.36, z0 + 0.02], [x(front + 0.06), 0.36, z1 - 0.02], 0.06, 12);
  b.seat.box([x(W - 0.1), BENCH.seat, z0 + 0.02], [x(W), BENCH.back - 0.04, z1 - 0.02]);
  b.seat.bar([x(W - 0.05), BENCH.back - 0.04, z0 + 0.02], [x(W - 0.05), BENCH.back - 0.04, z1 - 0.02], 0.05, 10);
  for (let z = z0 + 0.62; z < z1 - 0.3; z += 0.62) {
    b.dark.box([x(W - 0.106), BENCH.seat, z - 0.006], [x(W - 0.09), BENCH.back - 0.05, z + 0.006]);
  }
}

function windowWall(b: Batches, side: Side, bench: Span): void {
  const inner = side * W;
  const outer = side * (W + CAR.wall);
  const { bottom, top } = WINDOW;
  b.panel.box([inner, 0, bench.z0], [outer, bottom, bench.z1]);
  b.wall.box([inner, top, bench.z0], [outer, H, bench.z1]);
  const lip = side * (W - 0.03);
  b.frame.box([lip, bottom - 0.05, bench.z0], [inner, bottom, bench.z1]);
  let previous = bench.z0;
  for (const win of windowsIn(bench)) {
    b.wall.box([inner, bottom, previous], [outer, top, win.z0]);
    previous = win.z1;
    const t = 0.035;
    b.frame.box([lip, bottom, win.z0], [outer, bottom + t, win.z1]);
    b.frame.box([lip, top - t, win.z0], [outer, top, win.z1]);
    b.frame.box([lip, bottom, win.z0], [outer, top, win.z0 + t]);
    b.frame.box([lip, bottom, win.z1 - t], [outer, top, win.z1]);
    b.frame.box([side * (W + 0.01), 1.47, win.z0], [side * (W + 0.05), 1.505, win.z1]);
    pane(b, side, W + 0.045, bottom, top, win.z0, win.z1);
  }
  b.wall.box([inner, bottom, previous], [outer, top, bench.z1]);
}

/** Glass facing into the carriage. */
function pane(b: Batches, side: Side, x: number, y0: number, y1: number, z0: number, z1: number): void {
  const at = (y: number, z: number): Point => [side * x, y, z];
  const corners: [Point, Point, Point, Point] =
    side > 0 ? [at(y0, z0), at(y0, z1), at(y1, z1), at(y1, z0)] : [at(y0, z1), at(y0, z0), at(y1, z0), at(y1, z1)];
  b.glass.quad(corners.map(([px, y, z]): Point => [px, y, z]) as [Point, Point, Point, Point], [0, 0, 1, 1]);
}

/** Solid wall: panelling below, plain above, with a moulding between and posts every couple of metres. */
function blankWall(b: Batches, side: Side, { z0, z1 }: Span): void {
  const inner = side * W;
  const outer = side * (W + CAR.wall);
  b.panel.box([inner, 0, z0], [outer, WINDOW.bottom, z1]);
  b.wall.box([inner, WINDOW.bottom, z0], [outer, H, z1]);
  b.frame.box([side * (W - 0.02), WINDOW.bottom - 0.03, z0], [inner, WINDOW.bottom + 0.02, z1]);
  b.frame.box([side * (W - 0.015), 0, z0], [inner, 0.09, z1]);
  const posts = Math.max(1, Math.round((z1 - z0) / 2.4));
  for (let i = 0; i <= posts; i++) {
    const z = z0 + ((z1 - z0) * i) / posts;
    b.frame.box([side * (W - 0.018), 0, z - 0.03], [inner, H, z + 0.03]);
  }
}

function cornice(b: Batches, side: Side, { z0, z1 }: Span): void {
  slope(b.wall, side, W, 2.12, W - 0.24, H, z0, z1, [0, 0, z1 - z0, 0.35]);
  b.frame.box([side * (W - 0.02), 2.09, z0], [side * W, 2.13, z1]);
}

function overhead(b: Batches, side: Side, { z0, z1 }: Span, posterIndex: number): void {
  const x = (v: number): number => side * v;
  // Luggage rack.
  for (let i = 0; i < 6; i++) {
    const r = i === 5 ? 0.013 : 0.007;
    const rx = W - 0.05 - i * 0.068;
    b.chrome.bar([x(rx), 1.88 + i * 0.008, z0 + 0.03], [x(rx), 1.88 + i * 0.008, z1 - 0.03], r, 6);
  }
  const brackets = Math.round((z1 - z0) / 1.8);
  for (let i = 0; i <= brackets; i++) {
    const z = z0 + 0.04 + ((z1 - z0 - 0.08) * i) / brackets;
    b.frame.box([x(W - 0.42), 1.865, z - 0.012], [x(W), 1.9, z + 0.012]);
  }
  // Sloped advertising panel between wall and ceiling.
  slope(b.wall, side, W, 1.98, W - 0.36, H, z0, z1, [0, 0, z1 - z0, 0.5]);
  const width = 0.92;
  const count = Math.floor((z1 - z0) / (width + 0.12));
  const gap = (z1 - z0 - count * width) / count;
  for (let i = 0; i < count; i++) {
    const z = z0 + gap / 2 + i * (width + gap);
    slope(b.poster, side, W - 0.045, 2.0, W - 0.33, 2.3, z, z + width, posterUv(posterIndex + i * 5));
  }
}

function slope(
  batch: GeometryBatch, side: Side, xLow: number, yLow: number, xHigh: number, yHigh: number,
  z0: number, z1: number, uv: readonly [number, number, number, number],
): void {
  // Seen from inside, "left" is +z on the right-hand wall and -z on the other.
  const [left, right] = side > 0 ? [z0, z1] : [z1, z0];
  batch.quad(
    [[side * xLow, yLow, left], [side * xLow, yLow, right], [side * xHigh, yHigh, right], [side * xHigh, yHigh, left]],
    uv,
  );
}

function sideDoor(b: Batches, side: Side, bay: Span): void {
  const inner = side * (W + 0.03);
  const outer = side * (W + CAR.wall);
  const top = 1.95;
  const middle = (bay.z0 + bay.z1) / 2;
  b.wall.box([side * W, top, bay.z0], [outer, H, bay.z1]);
  slope(b.wall, side, W, 1.98, W - 0.36, H, bay.z0, bay.z1, [0, 0, 1.4, 0.5]);
  slope(b.sign, side, W - 0.07, 2.03, W - 0.2, 2.17, middle - 0.45, middle + 0.45, [0, 0, 1, 1]);
  for (const [a, c] of [[bay.z0, middle - 0.012], [middle + 0.012, bay.z1]] as const) {
    const w0 = a + 0.13;
    const w1 = c - 0.13;
    b.frame.box([inner, 0, a], [outer, 0.98, c]);
    b.frame.box([inner, 1.78, a], [outer, top, c]);
    b.frame.box([inner, 0.98, a], [outer, 1.78, w0]);
    b.frame.box([inner, 0.98, w1], [outer, 1.78, c]);
    pane(b, side, W + 0.06, 0.98, 1.78, w0, w1);
  }
  b.dark.box([side * (W + 0.022), 0, middle - 0.014], [outer, top, middle + 0.014]);
  b.warning.box([side * (W - 0.12), 0, bay.z0], [side * (W + 0.03), 0.006, bay.z1]);
}

function pole(b: Batches, side: Side, z: number): void {
  const x = side * POLE_X;
  const wall = side * W;
  b.chrome.bar([x, 0, z], [x, H, z], 0.017, 12);
  b.chrome.bar([x, BENCH.back, z], [wall, BENCH.back, z], 0.014, 10);
  b.chrome.bar([x, 0.5, z], [wall, 0.5, z], 0.012, 10);
  b.frame.box([side * (POLE_X + 0.05), 0.06, z - 0.012], [wall, 0.48, z + 0.012]);
  for (const y of [0.012, H - 0.012]) b.chrome.bar([x, y - 0.012, z], [x, y + 0.012, z], 0.034, 12);
}

function rail(b: Batches, side: Side): void {
  const x = side * RAIL.x;
  b.chrome.bar([x, RAIL.y, -END + 0.25], [x, RAIL.y, END - 0.25], 0.013, 8);
  for (let z = -END + 0.3; z <= END; z += (CAR.length - 0.6) / 8) b.chrome.bar([x, RAIL.y, z], [x, H, z], 0.011, 8);
}

function endWall(b: Batches, end: Side): void {
  const z0 = end * END;
  const z1 = end * (END + CAR.wall);
  const { halfWidth: d, height } = DOORWAY;
  for (const side of SIDES) b.wall.box([side * d, 0, z0], [side * W, H, z1]);
  b.wall.box([-d, height, z0], [d, H, z1]);
  const lip = end * (END - 0.02);
  for (const side of SIDES) b.frame.box([side * d, 0, lip], [side * (d + 0.05), height + 0.05, z1]);
  b.frame.box([-d - 0.05, height, lip], [d + 0.05, height + 0.05, z1]);
  const face = end * (END - 0.025);
  const left = end < 0 ? -0.36 : 0.36;
  b.sign.quad(
    [[left, 2.05, face], [-left, 2.05, face], [-left, 2.19, face], [left, 2.19, face]],
    [0, 0, 1, 1],
  );
  b.dark.box([-0.4, 2.03, end * (END - 0.022)], [0.4, 2.21, z0]);
}

/** The driver's view ahead: two raked panes above the desk. */
function windscreen(b: Batches): void {
  const z0 = -END;
  const z1 = -END - CAR.wall;
  b.panel.box([-W, 0, z0], [W, 1, z1]);
  b.wall.box([-W, 2, z0], [W, H, z1]);
  for (const x of [-W, -0.05, W - 0.1]) b.frame.box([x, 1, z0 + 0.02], [x + 0.1, 2, z1]);
  for (const y of [1, 1.95]) b.frame.box([-W, y, z0 + 0.02], [W, y + 0.05, z1]);
  b.glass.quad([[-W, 1, z0 - 0.04], [W, 1, z0 - 0.04], [W, 2, z0 - 0.04], [-W, 2, z0 - 0.04]], [0, 0, 2, 1]);
}

/** Belt and ring of one hanging strap, with the pivot at the rail. */
export function strapGeometry() {
  const batch = new GeometryBatch();
  batch.box([-0.014, -0.2, -0.003], [0.014, 0, 0.003]);
  batch.box([-0.02, -0.215, -0.012], [0.02, -0.165, 0.012]);
  const ring = new TorusGeometry(0.056, 0.0085, 8, 20);
  ring.translate(0, -0.262, 0);
  return batch.add(ring).geometry();
}

/** The dark ribbed passage between two carriages, around z = 0. */
export function buildGangwayMesh(materials: CarMaterials): Group {
  const dark = new GeometryBatch();
  const metal = new GeometryBatch();
  const half = CAR.gangway / 2;
  const x = CAR.gangwayHalfWidth;
  // Leave room at both ends for the sliding leaves.
  const inner = half - 0.075;
  metal.box([-W, -0.1, -half], [W, -0.004, half]);
  metal.box([-x, -0.004, -0.2], [x, 0.012, 0.2]);
  dark.box([-W, CAR.gangwayHeight, -half], [W, CAR.gangwayHeight + 0.1, half]);
  const ribs = 7;
  for (const side of SIDES) {
    dark.box([side * (x + 0.06), 0, -inner], [side * (x + 0.1), CAR.gangwayHeight, inner]);
    dark.box([side * (W + 0.1), 0, -half], [side * (W + 0.14), H, half]);
    for (let i = 0; i < ribs; i++) {
      const z = -inner + 0.05 + ((inner * 2 - 0.1) * i) / (ribs - 1);
      dark.box([side * x, 0, z - 0.03], [side * (x + 0.07), CAR.gangwayHeight, z + 0.03]);
    }
  }
  const group = new Group();
  group.add(dark.build(materials.dark), metal.build(materials.frame));
  return group;
}
