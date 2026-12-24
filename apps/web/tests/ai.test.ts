import { beforeEach, describe, expect, it } from 'vitest';
import { ARCHETYPES, FACELESS, type GhostId } from '../src/engine/ai/archetypes';
import { Ghost, type Senses } from '../src/engine/ai/Ghost';
import { NavGraph } from '../src/engine/ai/NavGraph';
import { createRandom } from '../src/engine/core/math';
import { EventDirector, type Mood } from '../src/engine/director/EventDirector';
import type { HorrorId } from '../src/engine/story/ids';
import { createTrainLayout, PITCH, type DoorId } from '../src/engine/world/layout';

const layout = createTrainLayout();
const nav = new NavGraph(layout);
const STEP = 1 / 60;
const zOf = (id: string): number => layout.cars.find((c) => c.id === id)!.z;

const calm = (extra: Partial<Senses> = {}): Senses => ({
  player: { x: 0, z: zOf('lastCar') }, clear: false, hidden: false, crouching: false, torch: false, torchOnMe: false, watched: false, playerSpeed: 0, sameCar: false, noise: null, ...extra,
});

describe('NavGraph', () => {
  it('finds a way from one end of the train to the other, through every pair of doors', () => {
    const path = nav.path({ x: 0, z: zOf('lastCar') }, { x: 0, z: zOf('cab') }, () => false)!;
    expect(path.filter((p) => p.door)).toHaveLength(14);
    for (let i = 1; i < path.length; i++) expect(path[i]!.z).toBeLessThanOrEqual(path[i - 1]!.z + 1e-6);
  });
  it('respects locked doors', () => {
    expect(nav.path({ x: 0, z: 0 }, { x: 0, z: -PITCH }, (d) => d === 'medical.rear')).toBeNull();
    expect(nav.path({ x: 0, z: 0 }, { x: 0.4, z: 3 }, () => true)).not.toBeNull();
  });
});

describe('Ghost', () => {
  let caught: number;
  let opened: Set<DoorId>;
  beforeEach(() => { caught = 0; opened = new Set(); });

  const make = (id: GhostId, car: string, z = 0, x = 0): Ghost =>
    new Ghost(ARCHETYPES[id], nav, { locked: () => false, passable: (d) => opened.has(d), openDoor: (d) => opened.add(d) }, { x, z: zOf(car) + z }, [car], createRandom(5), () => caught++);
  const run = (ghost: Ghost, seconds: number, senses: () => Senses): Set<string> => {
    const states = new Set<string>();
    for (let t = 0; t < seconds; t += STEP) { ghost.update(STEP, senses()); states.add(ghost.state); }
    return states;
  };

  it('patrols and rests when nothing happens', () => {
    const states = run(make('conductor', 'storage'), 40, () => calm());
    expect([...states].sort()).toEqual(['idle', 'patrol']);
  });

  it('goes from noticing to chasing to striking a player in the open', () => {
    const ghost = make('conductor', 'storage', -7);
    const player = { x: 0, z: zOf('storage') + 1 };
    const states = run(ghost, 12, () => calm({ player, clear: true, sameCar: true }));
    expect(states).toContain('chase');
    expect(states).toContain('attack');
    expect(caught).toBe(1);
  });

  it('walks to a noise, searches, and gives up', () => {
    const ghost = make('conductor', 'storage', -7);
    ghost.update(STEP, calm({ noise: { x: 0, z: zOf('storage') + 5, radius: 20 } }));
    expect(ghost.state).toBe('investigate');
    const states = run(ghost, 40, () => calm());
    expect(states).toContain('search');
    expect(states).toContain('return');
    expect(caught).toBe(0);
  });

  it('cannot find a hidden player, even standing next to them', () => {
    const ghost = make('conductor', 'storage', -3);
    const player = { x: 0.9, z: zOf('storage') };
    ghost.alert(player);
    const states = run(ghost, 60, () => calm({ player, clear: true, hidden: true, sameCar: true }));
    expect(states).toContain('search');
    expect(caught).toBe(0);
  });

  it('follows into the next carriage by opening the doors', () => {
    const ghost = make('conductor', 'storage');
    ghost.alert({ x: 0, z: zOf('medical') });
    run(ghost, 14, () => calm({ player: { x: 0, z: zOf('medical') }, clear: false }));
    expect([...opened].sort()).toEqual(['medical.front', 'storage.rear']);
  });

  it('wakes the sleeper with light, and calms it by standing still in the dark', () => {
    const ghost = make('passenger', 'passengerB', 6.7, 1.1);
    const player = { x: 0, z: zOf('passengerB') + 1 };
    run(ghost, 5, () => calm({ player, clear: true, sameCar: true }));
    expect(ghost.state).toBe('idle');
    run(ghost, 1.6, () => calm({ player, clear: true, sameCar: true, torch: true, torchOnMe: true, playerSpeed: 1 }));
    expect(ghost.hunting).toBe(true);
    const states = run(ghost, 12, () => calm({ player: { x: 0, z: zOf('passengerB') - 8 }, sameCar: true, clear: true }));
    expect(states).toContain('return');
    expect(ghost.state).toBe('idle');
    expect(caught).toBe(0);
  });

  it('freezes the Faceless Woman while she is watched and lets her come closer when she is not', () => {
    const ghost = make('faceless', 'dining', 8);
    const player = { x: 0, z: zOf('dining') - 6 };
    run(ghost, 3, () => calm({ player, clear: true, watched: true, sameCar: true }));
    expect(ghost.position.z).toBeCloseTo(zOf('dining') + 8);
    run(ghost, 3, () => calm({ player, clear: true, sameCar: true }));
    expect(ghost.position.z).toBeLessThan(zOf('dining') + 5);
  });

  it('banishes the Faceless Woman with steady light, but not for good', () => {
    const ghost = make('faceless', 'dining', 2);
    const lit = calm({ player: { x: 0, z: zOf('dining') - 3 }, clear: true, watched: true, torch: true, torchOnMe: true, sameCar: true });
    run(ghost, FACELESS.banishSeconds + 0.2, () => lit);
    expect(ghost.gone).toBe(true);
    run(ghost, FACELESS.goneSeconds + 1, () => calm());
    expect(ghost.gone).toBe(false);
  });
});

describe('EventDirector', () => {
  const mood: Mood = { car: 'passengerB', sanity: 90, hunted: false, nearest: Infinity, torch: true, still: false, hidden: false };
  const play = (minutes: number, change: Partial<Mood> = {}, seed = 3): { id: HorrorId; at: number }[] => {
    const seen: { id: HorrorId; at: number }[] = [];
    let t = 0;
    const director = new EventDirector(createRandom(seed), (id) => seen.push({ id, at: t }));
    for (; t < minutes * 60; t += 0.1) director.update(0.1, { ...mood, ...change });
    return seen;
  };
  it('keeps things happening, with room to breathe in between', () => {
    const events = play(15);
    expect(events.length).toBeGreaterThan(15);
    expect(new Set(events.map((e) => e.id)).size).toBeGreaterThan(4);
    for (let i = 1; i < events.length; i++) expect(events[i]!.at - events[i - 1]!.at).toBeGreaterThan(12);
  });
  it('stays out of the way of a chase', () => expect(play(5, { hunted: true })).toEqual([]));
  it('only uses events that fit the carriage', () => expect(play(20, { car: 'storage' }).some((e) => ['headsTurn', 'straps', 'bodies'].includes(e.id))).toBe(false));
  it('plays out differently with another seed', () => expect(play(6, {}, 1)).not.toEqual(play(6, {}, 2)));
});
