import { describe, expect, it } from 'vitest';
import { DOOR, INTERACTION, PHYSICS } from '../src/engine/config/gameConfig';
import { rayBox } from '../src/engine/core/math';
import { InteractionSystem, type Interactable } from '../src/engine/interaction/InteractionSystem';
import { DoorMotion } from '../src/engine/world/DoorMotion';
import { CAR_IDS, HIDE_IDS, PROP_IDS } from '../src/engine/story/ids';
import { CAR, carAt, createTrainLayout, PITCH, sectionsOn, SIDES, staticColliders, windowsIn } from '../src/engine/world/layout';
import { HIDE_PLACES, PROP_PLACES } from '../src/engine/world/places';
import { PLANS } from '../src/engine/world/plans';
import { lampLevel, type LampFault } from '../src/engine/world/trainMotion';

const run = (door: DoorMotion, seconds: number, blocked = false): void => {
  for (let t = 0; t < seconds; t += PHYSICS.step) door.update(PHYSICS.step, blocked);
};

describe('train layout', () => {
  const layout = createTrainLayout();
  const solid = staticColliders(layout);

  it('couples eight carriages; only the cab has no door at the front', () => {
    expect(layout.cars.map((c) => c.id)).toEqual(CAR_IDS);
    expect(layout.doors).toHaveLength(15);
    expect(layout.doors.some((d) => d.id === 'cab.front')).toBe(false);
    expect(layout.gangways).toHaveLength(7);
  });

  it('knows which carriage any point belongs to', () => {
    for (const car of layout.cars) for (const dz of [-9, 0, 9]) expect(carAt(layout, car.z + dz).id).toBe(car.id);
    expect(carAt(layout, 500).id).toBe('lastCar');
  });

  it.each(CAR_IDS)('fills the side walls of %s without gaps or overlap', (id) => {
    for (const side of SIDES) {
      const spans = sectionsOn(PLANS[id], side).sort((a, b) => a.z0 - b.z0);
      expect(spans[0]!.z0).toBeCloseTo(-8.95);
      expect(spans[spans.length - 1]!.z1).toBeCloseTo(8.95);
      for (let i = 1; i < spans.length; i++) expect(spans[i]!.z0).toBeCloseTo(spans[i - 1]!.z1);
      for (const span of spans) for (const w of windowsIn(span)) expect(w.z0 > span.z0 && w.z1 < span.z1).toBe(true);
    }
  });

  it('keeps the aisle clear from one end of the train to the other', () => {
    for (const { center, half } of solid) {
      if (center.y - half.y > 1.7 || center.y + half.y < 0.01) continue;
      const inAisle = Math.abs(center.x) - half.x < 0.35;
      const isEndOfTrain = center.z < layout.bounds.z0 + 1.5;
      expect(inAisle && !isEndOfTrain, `box at ${JSON.stringify(center)}`).toBe(false);
    }
  });

  it('puts every prop and hiding place within reach of the aisle', () => {
    for (const [id, place] of [...PROP_IDS.map((i) => [i, PROP_PLACES[i]] as const), ...HIDE_IDS.map((i) => [i, HIDE_PLACES[i]] as const)]) {
      const [x, y, z] = place.at;
      const carZ = layout.cars.find((c) => c.id === place.car)!.z;
      expect(Math.abs(x), id).toBeLessThan(CAR.halfWidth);
      expect(Math.abs(z), id).toBeLessThan(CAR.length / 2);
      // From eye height in the aisle, somewhere nearby, with nothing solid in between.
      const reachable = [-0.9, -0.5, 0, 0.5, 0.9].some((dz) => {
        const eye = { x: Math.sign(x) * -0.2, y: 1.6, z: carZ + z + dz };
        const goal = { x: x - Math.sign(x) * place.half[0], y: y + place.half[1] * 0.5, z: carZ + z };
        const d = { x: goal.x - eye.x, y: goal.y - eye.y, z: goal.z - eye.z };
        const length = Math.hypot(d.x, d.y, d.z);
        if (length > INTERACTION.reach || Math.abs(eye.z - carZ) > 8.8) return false;
        const dir = { x: d.x / length, y: d.y / length, z: d.z / length };
        return !solid.some((box) => { const hit = rayBox(eye, dir, box); return hit !== null && hit < length - 0.12; });
      });
      expect(reachable, id).toBe(true);
    }
  });

  it('spaces carriages by the pitch the looping corridor relies on', () => {
    for (let i = 1; i < layout.cars.length; i++) expect(layout.cars[i - 1]!.z - layout.cars[i]!.z).toBeCloseTo(PITCH);
  });

  it('produces only solid boxes', () => {
    for (const { half } of solid) expect(Math.min(half.x, half.y, half.z)).toBeGreaterThan(0);
  });
});

describe('DoorMotion', () => {
  it('opens fully and closes again', () => {
    const door = new DoorMotion();
    door.use();
    run(door, DOOR.openSeconds + 0.1);
    expect(door.state).toBe('open');
    expect(door.offset).toBeCloseTo(DOOR.travel);
    door.use();
    run(door, DOOR.openSeconds + 0.1);
    expect(door.state).toBe('closed');
    expect(door.offset).toBe(0);
  });

  it('opens again rather than closing on the player', () => {
    const door = new DoorMotion();
    door.use();
    run(door, 2);
    door.use();
    run(door, 0.3);
    run(door, 2, true);
    expect(door.state).toBe('open');
  });

  it('only rattles when shaken', () => {
    const door = new DoorMotion();
    door.shake();
    expect(door.shut).toBe(true);
    run(door, 0.1);
    expect(door.state).toBe('closed');
    run(door, 1);
    expect(door.offset).toBe(0);
  });
});

describe('InteractionSystem', () => {
  const item = (z: number, prompt: Interactable['prompt'], log: string[]): Interactable => ({
    target: { center: { x: 0, y: 1, z }, half: { x: 0.4, y: 1, z: 0.05 } },
    prompt,
    interact: () => log.push(`used ${z}`),
  });
  const eye = { x: 0, y: 1.6, z: 0 };
  const ahead = { x: 0, y: 0, z: -1 };

  it('uses the nearest item in reach and reports changes once', () => {
    const log: string[] = [];
    const system = new InteractionSystem((p) => log.push(String(p)));
    system.add(item(-1.8, 'door.close', log));
    system.add(item(-1, 'door.open', log));
    system.update(eye, ahead);
    system.update(eye, ahead);
    system.interact();
    system.update(eye, { x: 0, y: 0, z: 1 });
    system.interact();
    expect(log).toEqual(['door.open', 'used -1', 'null']);
  });

  it('ignores things out of reach or without a prompt', () => {
    const log: string[] = [];
    const system = new InteractionSystem((p) => log.push(String(p)));
    system.add(item(-4, 'door.open', log));
    system.add(item(-1, null, log));
    system.update(eye, ahead);
    system.interact();
    expect(log).toEqual([]);
  });
});

describe('lampLevel', () => {
  const faults: LampFault[] = ['steady', 'dim', 'flicker', 'dead'];
  it('stays within 0..1', () => {
    for (const fault of faults) {
      for (let t = 0; t < 60; t += 0.037) {
        const level = lampLevel(fault, 3, t, true);
        expect(level).toBeGreaterThanOrEqual(0);
        expect(level).toBeLessThanOrEqual(1);
      }
    }
  });
  it('holds perfectly still when flicker is reduced', () => {
    for (const fault of faults) expect(lampLevel(fault, 3, 1, false)).toBe(lampLevel(fault, 3, 7.3, false));
  });
});

it('leaves the aisle wide enough to walk', () => expect(CAR.halfWidth * 2 - 1).toBeGreaterThan(1.2));
