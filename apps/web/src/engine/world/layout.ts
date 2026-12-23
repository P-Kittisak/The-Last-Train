import type { Box } from '../core/math';
import { CAR_IDS, type CarId } from '../story/ids';
import { furnitureColliders } from './furniture';
import { PLANS, type BenchSpan, type CarPlan, type WallSection } from './plans';

/**
 * The shape of the train as plain data. Meshes and colliders are both derived from this
 * file and `plans.ts`, so what the player sees and what they bump into cannot drift apart.
 *
 * Axes: x across the carriage, y up, z along the train. The front of the train is -z.
 */
export const CAR = {
  length: 18,
  halfWidth: 1.4,
  height: 2.35,
  wall: 0.1,
  /** Clear distance between the outer faces of two neighbouring end walls. */
  gangway: 1,
  gangwayHalfWidth: 0.62,
  gangwayHeight: 2.12,
} as const;
/** From the middle of one carriage to the middle of the next. */
export const PITCH = CAR.length + CAR.wall * 2 + CAR.gangway;

export const BENCH = { depth: 0.5, seat: 0.42, back: 0.94 } as const;
export const WINDOW = { bottom: 0.98, top: 1.84, pillar: 0.12, targetWidth: 1.8 } as const;
export const DOORWAY = { halfWidth: 0.45, height: 1.95 } as const;
export const LEAF = { half: { x: 0.5, y: 1, z: 0.02 }, wallGap: 0.04 } as const;
export const RAIL = { x: 0.62, y: 2, strapSpacing: 0.42 } as const;
export const POLE_X = 0.88;

export type Side = -1 | 1;
export const SIDES: readonly Side[] = [-1, 1];

export interface Span {
  z0: number;
  z1: number;
}

export function windowsIn(section: Span): Span[] {
  const length = section.z1 - section.z0;
  const count = Math.max(1, Math.round(length / WINDOW.targetWidth));
  const width = length / count;
  return Array.from({ length: count }, (_, i) => ({
    z0: section.z0 + i * width + WINDOW.pillar / 2,
    z1: section.z0 + (i + 1) * width - WINDOW.pillar / 2,
  }));
}

const onSide = <T extends { side?: Side }>(items: readonly T[], side: Side): T[] => items.filter((s) => s.side === undefined || s.side === side);
export const sectionsOn = (plan: CarPlan, side: Side): WallSection[] => onSide(plan.sections, side);
export const benchesOn = (plan: CarPlan, side: Side): BenchSpan[] => onSide(plan.benches, side);

export type DoorId = `${CarId}.${'front' | 'rear'}`;

export interface CarPlace {
  id: CarId;
  plan: CarPlan;
  z: number;
}

export interface DoorSpec {
  id: DoorId;
  car: CarId;
  /** Centre of the sliding leaf along the train. */
  z: number;
}

export interface TrainLayout {
  /** From the back of the train to the front. */
  cars: readonly CarPlace[];
  doors: readonly DoorSpec[];
  /** Centres of the connecting passages. */
  gangways: readonly number[];
  bounds: Span;
}

export function createTrainLayout(ids: readonly CarId[] = CAR_IDS): TrainLayout {
  const cars = ids.map((id, i) => ({ id, plan: PLANS[id], z: i === 0 ? 0 : -i * PITCH }));
  const leafOffset = CAR.length / 2 + CAR.wall + LEAF.wallGap;
  return {
    cars,
    doors: cars.flatMap(({ id, plan, z }): DoorSpec[] => {
      const rear: DoorSpec = { id: `${id}.rear`, car: id, z: z + leafOffset };
      return plan.front === 'door' ? [rear, { id: `${id}.front`, car: id, z: z - leafOffset }] : [rear];
    }),
    gangways: cars.slice(1).map((car) => car.z + PITCH / 2),
    bounds: { z0: cars[cars.length - 1]!.z - CAR.length / 2, z1: CAR.length / 2 },
  };
}

/** The carriage at a point along the train; the passage counts half to each side. */
export function carAt(layout: TrainLayout, z: number): CarPlace {
  const index = Math.round(-z / PITCH);
  return layout.cars[Math.min(layout.cars.length - 1, Math.max(0, index))]!;
}

export const boxBetween = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): Box => ({
  center: { x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: (z0 + z1) / 2 },
  half: { x: Math.abs(x1 - x0) / 2, y: Math.abs(y1 - y0) / 2, z: Math.abs(z1 - z0) / 2 },
});

/** Everything solid that never moves. Doors are separate because they do. */
export function staticColliders(layout: TrainLayout): Box[] {
  const { halfWidth: w, height: h, wall } = CAR;
  const z0 = layout.bounds.z0 - 1;
  const z1 = layout.bounds.z1 + 1;
  const boxes: Box[] = [boxBetween(-w - 0.3, w + 0.3, -0.2, 0, z0, z1), boxBetween(-w - 0.3, w + 0.3, h, h + 0.2, z0, z1)];

  for (const { plan, z } of layout.cars) {
    const end = CAR.length / 2;
    for (const side of SIDES) {
      boxes.push(boxBetween(side * w, side * (w + 0.2), 0, h, z - end - wall, z + end + wall));
      for (const bench of benchesOn(plan, side)) {
        boxes.push(boxBetween(side * (w - BENCH.depth), side * w, 0, BENCH.seat, z + bench.z0, z + bench.z1));
      }
      for (const pole of plan.poles) {
        boxes.push(boxBetween(side * POLE_X, side * w, 0, BENCH.back, z + pole - 0.03, z + pole + 0.03));
        boxes.push(boxBetween(side * (POLE_X - 0.02), side * (POLE_X + 0.02), 0, h, z + pole - 0.02, z + pole + 0.02));
      }
      for (const zEnd of SIDES) boxes.push(boxBetween(side * DOORWAY.halfWidth, side * w, 0, h, z + zEnd * end, z + zEnd * (end + wall)));
    }
    for (const zEnd of SIDES) {
      const sill = zEnd < 0 && plan.front === 'windscreen' ? 0 : DOORWAY.height;
      boxes.push(boxBetween(-DOORWAY.halfWidth, DOORWAY.halfWidth, sill, h, z + zEnd * end, z + zEnd * (end + wall)));
    }
    for (const box of furnitureColliders(plan)) boxes.push({ half: box.half, center: { ...box.center, z: box.center.z + z } });
  }
  for (const z of layout.gangways) {
    for (const side of SIDES) {
      const x = CAR.gangwayHalfWidth;
      boxes.push(boxBetween(side * x, side * (x + 0.1), 0, h, z - CAR.gangway / 2, z + CAR.gangway / 2));
    }
  }
  return boxes;
}
