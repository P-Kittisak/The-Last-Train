import { beforeEach, describe, expect, it } from 'vitest';
import { PHYSICS, PLAYER } from '../src/engine/config/gameConfig';
import { emptyFrame, type MutableInputFrame } from '../src/engine/input/types';
import { PhysicsWorld } from '../src/engine/physics/PhysicsWorld';
import { Player } from '../src/engine/player/Player';
import { CAR, createTrainLayout, staticColliders, type TrainLayout } from '../src/engine/world/layout';
import { SlidingDoor } from '../src/engine/world/SlidingDoor';

const LOCKED = 'passengerA.front';

/** Real physics, real layout, real doors: only the picture is missing. */
describe('walking through the train', () => {
  let physics: PhysicsWorld;
  let player: Player;
  let layout: TrainLayout;
  let doors: SlidingDoor[];
  let notices: string[];

  beforeEach(async () => {
    notices = [];
    physics = await PhysicsWorld.create();
    layout = createTrainLayout(['passengerB', 'passengerA']);
    for (const box of staticColliders(layout)) physics.addStaticBox(box);
    doors = layout.doors.map((d) => new SlidingDoor(d, physics, {
      locked: (id) => id === LOCKED,
      tryOpen: (id) => id !== LOCKED || (notices.push('locked'), false),
      moved: () => {},
    }));
    player = new Player(physics.addCharacter({ x: 0, y: 0.02, z: CAR.length / 2 - 1.4 }), () => notices.push('headroom'));
    physics.step();
    return () => physics.dispose();
  });

  const walk = (seconds: number, input: Partial<MutableInputFrame>): void => {
    const frame = { ...emptyFrame(), ...input };
    player.handleInput(frame);
    for (let i = 0; i < Math.round(seconds / PHYSICS.step); i++) {
      for (const door of doors) door.fixedUpdate(PHYSICS.step, player.feet);
      player.fixedUpdate(PHYSICS.step, frame);
      physics.step();
    }
  };
  const door = (id: string): SlidingDoor => doors.find((d) => d.spec.id === id)!;

  it('stands on the floor', () => {
    walk(1, {});
    expect(player.feet.y).toBeGreaterThan(-0.01);
    expect(player.feet.y).toBeLessThan(0.05);
  });

  it('walks, sprints and crouches at the configured speeds', () => {
    walk(1, { moveY: 1 });
    expect(player.speed).toBeCloseTo(PLAYER.walkSpeed, 1);
    walk(1, { moveY: 1, sprint: true });
    expect(player.speed).toBeCloseTo(PLAYER.sprintSpeed, 1);
    walk(1, { moveY: 1, sprint: true, pressed: new Set(['crouch']) });
    expect(player.state.sprinting).toBe(false);
    expect(player.speed).toBeCloseTo(PLAYER.crouchSpeed, 1);
  });

  it('is stopped by a closed door, then passes through both once opened', () => {
    walk(12, { moveY: 1 });
    expect(player.feet.z).toBeGreaterThan(door('passengerB.front').spec.z);
    door('passengerB.front').interact();
    door('passengerA.rear').interact();
    walk(20, { moveY: 1 });
    // All the way to the locked end of the second carriage.
    expect(player.feet.z).toBeLessThan(layout.bounds.z0 + 0.6);
    expect(player.feet.z).toBeGreaterThan(door('passengerA.front').spec.z);
  });

  it('is not dragged sideways by a door it is leaning on', () => {
    walk(12, { moveY: 1 });
    door('passengerB.front').interact();
    walk(1.5, {});
    expect(Math.abs(player.feet.x)).toBeLessThan(0.02);
    door('passengerA.front').interact();
    walk(1, {});
    expect(Math.abs(player.feet.x)).toBeLessThan(0.02);
  });

  it('cannot open the locked end door', () => {
    door('passengerA.front').interact();
    walk(2, {});
    expect(door('passengerA.front').motion.state).toBe('closed');
    expect(notices).toEqual(['locked']);
  });

  it('never closes a door on the player', () => {
    const d = door('passengerB.front');
    d.interact();
    walk(8.5, { moveY: 1 });
    while (player.feet.z > d.spec.z) walk(0.02, { moveY: 1 });
    walk(0.1, {});
    expect(Math.abs(player.feet.z - d.spec.z)).toBeLessThan(0.3);
    d.interact();
    walk(2, {});
    expect(d.motion.state).toBe('open');
  });

  it('never leaves the carriage, whichever way it is pushed', () => {
    for (const lookX of [0, 0.7, 1.3, 2.1, 2.9, -0.4, -1.6]) {
      walk(4, { moveY: 1, sprint: true, lookX });
      expect(Math.abs(player.feet.x)).toBeLessThan(1.4 - PLAYER.radius + 0.03);
      expect(player.feet.y).toBeGreaterThan(-0.05);
      expect(player.feet.z).toBeLessThan(layout.bounds.z1);
    }
  });

  it('stays crouched under something low', () => {
    walk(0.2, { pressed: new Set(['crouch']) });
    const { x, z } = player.feet;
    physics.addStaticBox({ center: { x, y: 1.3, z }, half: { x: 0.5, y: 0.1, z: 0.5 } });
    walk(0.1, {});
    walk(0.1, { pressed: new Set(['crouch']) });
    expect(player.state.crouching).toBe(true);
    expect(notices).toEqual(['headroom']);
  });
});
