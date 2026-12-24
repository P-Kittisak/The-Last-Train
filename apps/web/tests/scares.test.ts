import { Group, PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { limit } from '../src/engine/audio/AudioSystem';
import { createDeck, createRandom } from '../src/engine/core/math';
import { EventDirector, type Mood } from '../src/engine/director/EventDirector';
import { Compulsion } from '../src/engine/player/Compulsion';
import { isStartle, STARTLE_IDS, type HorrorId } from '../src/engine/story/ids';
import { createTrainLayout } from '../src/engine/world/layout';
import { Scares, type ScareStage } from '../src/engine/world/Scares';

const CALM: Mood = { car: 'passengerA', sanity: 90, hunted: false, nearest: Infinity, torch: true, still: false, hidden: false };
function play(minutes: number, seed: number, mood: (t: number) => Mood = () => CALM): { id: HorrorId; at: number }[] {
  const events: { id: HorrorId; at: number }[] = [];
  let t = 0;
  const director = new EventDirector(createRandom(seed), (id) => events.push({ id, at: t }));
  for (; t < minutes * 60; t += 0.1) director.update(0.1, mood(t));
  return events;
}
const SEEDS = Array.from({ length: 12 }, (_, i) => i + 1);

describe('surprise scares', () => {
  it('leave the first minute alone and then keep no rhythm', () => {
    const gaps: number[] = [];
    for (const seed of SEEDS) {
      const times = play(30, seed).filter((e) => isStartle(e.id)).map((e) => e.at);
      expect(times[0]).toBeGreaterThan(70);
      times.slice(1).forEach((at, i) => gaps.push(at - times[i]!));
    }
    expect(Math.min(...gaps)).toBeGreaterThan(26);
    // Some follow quickly, some let the player forget.
    expect(gaps.filter((gap) => gap < 60).length).toBeGreaterThan(gaps.length * 0.08);
    expect(gaps.filter((gap) => gap > 120).length).toBeGreaterThan(gaps.length * 0.2);
  });

  it('come in every shape, and hardly ever in the same one twice running', () => {
    const runs = SEEDS.map((seed) => play(40, seed).filter((e) => isStartle(e.id)).map((e) => e.id));
    // Doors are the player's own doing.
    expect(new Set(runs.flat())).toEqual(new Set(STARTLE_IDS.filter((id) => id !== 'doorway')));
    const pairs = runs.flatMap((ids) => ids.slice(1).map((id, i) => id === ids[i]));
    expect(pairs.filter(Boolean).length).toBeLessThan(pairs.length * 0.06);
  });

  it('do come', () => {
    const counts = SEEDS.map((seed) => play(30, seed).filter((e) => isStartle(e.id)).length);
    expect(Math.min(...counts)).toBeGreaterThanOrEqual(4);
  });

  it('keep out of a chase', () => {
    const events = SEEDS.flatMap((seed) => play(20, seed, (t) => ({ ...CALM, hunted: t % 240 > 120 })));
    expect(events.length).toBeGreaterThan(0);
    expect(events.filter((e) => e.at % 240 > 121)).toEqual([]);
  });

  it('sometimes wait behind a paper, but not early, not twice in a row and not while hunted', () => {
    const after = (seconds: number, seed: number): EventDirector => {
      const director = new EventDirector(createRandom(seed), () => undefined);
      // Hunted, so that nothing else happens meanwhile.
      for (let t = 0; t < seconds; t += 0.5) director.update(0.5, { ...CALM, hunted: true });
      return director;
    };
    let caught = 0;
    for (const seed of SEEDS) {
      expect(after(60, seed).ambush(CALM)).toBe(false);
      const director = after(140, seed);
      expect(director.ambush({ hunted: true })).toBe(false);
      if (!director.ambush(CALM)) continue;
      caught++;
      expect(director.ambush(CALM)).toBe(false);
    }
    expect(caught).toBeGreaterThan(0);
    expect(caught).toBeLessThan(SEEDS.length);
  });
});

describe('a face', () => {
  const layout = createTrainLayout();
  function scene(seed: number, options: { cramped?: boolean; calm?: boolean; z?: number } = {}) {
    const random = createRandom(seed);
    const camera = new PerspectiveCamera(70, 1.6);
    camera.rotation.order = 'YXZ';
    const player = { yaw: random() * 6, pitch: random() - 0.5 };
    camera.position.set(0.2, 1.6, layout.cars[1]!.z + (options.z ?? 2));
    const gaze = new Compulsion();
    const voices: string[] = [];
    const cast = Array.from({ length: 3 }, () => ({ root: new Group(), gaze: null, play: () => {}, update: () => {}, headTo(this: { root: Group }, at: Vector3) { this.root.position.copy(at); } }));
    const lights = { glare: null, blackout: () => {} };
    const audio = { play: () => {}, hush: () => {}, startle: (voice: string) => voices.push(voice) };
    const stage = { layout, lights, audio, gaze, cast, room: () => (options.cramped ? 0.3 : 1), safe: () => options.calm ?? true, shake: () => {}, drain: () => {} };
    const scares = new Scares(stage as unknown as ScareStage, random);
    const aim = (): void => { camera.rotation.set(player.pitch, player.yaw, 0); camera.updateMatrixWorld(); };
    aim();
    const looking = new Vector3();
    let [nearest, off, held, longest] = [Infinity, Infinity, 0, 0];
    const step = 1 / 60;
    const tick = (): void => {
      gaze.update(step, player, camera.position);
      aim();
      scares.update(step, camera);
      held = scares.busy || gaze.active ? held + step : 0;
      longest = Math.max(longest, held);
      for (const { root } of cast) {
        const distance = root.position.distanceTo(camera.position);
        if (!root.visible || distance > nearest) continue;
        nearest = distance;
        off = camera.getWorldDirection(looking).angleTo(root.position.clone().sub(camera.position));
      }
    };
    return { scares, camera, gaze, cast, lights, voices, tick, seconds: (n: number) => { for (let t = 0; t < n; t += step) tick(); }, seen: () => ({ nearest, off, longest }) };
  }

  it('is always right in front of the eyes, wherever it came from, and always lets go', () => {
    for (const id of STARTLE_IDS) {
      let hits = 0;
      for (let seed = 1; seed <= 40; seed++) {
        const r = scene(seed);
        r.scares.play(id, r.camera, 'passengerB');
        r.seconds(25);
        const { nearest, off, longest } = r.seen();
        hits += r.voices.length > 0 ? 1 : 0;
        if (r.voices.length > 0 && id !== 'windowSlam') {
          expect(nearest, `${id} ${seed}`).toBeLessThan(0.36);
          expect(off, `${id} ${seed}`).toBeLessThan(0.12);
        }
        if (id === 'windowSlam') expect(off).toBeLessThan(0.2);
        // Nobody is held for longer than they can bear.
        expect(longest, `${id} ${seed}`).toBeLessThan(6);
        expect([r.scares.busy, r.gaze.active, r.lights.glare, r.cast.some((a) => a.root.visible)]).toEqual([false, false, null, false]);
      }
      // Waiting behind the player may come to nothing. The rest never does.
      if (id === 'behind') expect(hits).toBeGreaterThan(20);
      else expect(hits, id).toBe(40);
      if (id === 'behind') expect(hits).toBeLessThan(40);
    }
  });

  it('comes from different sides, but only from the front where there is no room', () => {
    const turned = (cramped: boolean): number[] => SEEDS.map((seed) => {
      const r = scene(seed, { cramped });
      const before = r.camera.getWorldDirection(new Vector3()).setY(0).clone();
      r.scares.play('inFace', r.camera, 'passengerB');
      while (r.voices.length === 0) r.tick();
      for (let i = 0; i < 20; i++) r.tick();
      return before.angleTo(r.camera.getWorldDirection(new Vector3()).setY(0));
    });
    const open = turned(false);
    expect(Math.min(...open)).toBeGreaterThan(0.6);
    expect(Math.max(...open) - Math.min(...open)).toBeGreaterThan(1);
    expect(Math.max(...turned(true))).toBeLessThan(0.05);
  });

  it('does not add to a chase', () => {
    for (const seed of SEEDS) {
      const r = scene(seed, { calm: false });
      r.scares.play('behind', r.camera, 'passengerB');
      r.seconds(15);
      expect(r.voices).toEqual([]);
    }
  });

  it('of whatever caught the player is the last thing seen', () => {
    const r = scene(3);
    const ghost = r.cast[0]!;
    ghost.root.position.set(0.2, 0, r.camera.position.z + 0.9);
    ghost.root.visible = true;
    let over = 0;
    r.scares.seize(ghost as never, r.camera, () => over++);
    r.seconds(0.5);
    expect(r.camera.getWorldDirection(new Vector3()).z).toBeGreaterThan(0.95);
    r.seconds(2);
    expect(over).toBe(1);
  });
});

describe('turning the head', () => {
  it('takes the short way, arrives on time and lets go', () => {
    const gaze = new Compulsion();
    const player = { yaw: 3, pitch: 0.4 };
    gaze.to({ x: Math.sin(0.1), y: 0, z: Math.cos(0.1) }, 0.2, 0.3);
    let travelled = 0;
    for (let t = 0; t < 0.21; t += 0.01) {
      const before = player.yaw;
      gaze.update(0.01, player, { x: 0, y: 0, z: 0 });
      travelled += Math.abs(player.yaw - before);
    }
    expect(travelled).toBeLessThan(0.3);
    expect(-Math.sin(player.yaw)).toBeCloseTo(Math.sin(0.1));
    expect(player.pitch).toBeCloseTo(0);
    expect(gaze.active).toBe(true);
    gaze.update(0.5, player, { x: 0, y: 0, z: 0 });
    expect(gaze.active).toBe(false);
  });

  it('cuts instead of swinging for players who asked for less motion', () => {
    const gaze = new Compulsion();
    gaze.instant = true;
    const player = { yaw: 0, pitch: 0 };
    gaze.to({ x: -1, y: 0, z: 0 }, 0.5);
    gaze.update(0.01, player, { x: 0, y: 0, z: 0 });
    expect(player.yaw).toBeCloseTo(Math.PI / 2);
  });
});

it('a deck deals everything and never the same twice running', () => {
  const deal = createDeck(['a', 'b', 'c'], createRandom(5));
  const dealt = Array.from({ length: 300 }, deal);
  for (const card of ['a', 'b', 'c']) expect(dealt.filter((c) => c === card)).toHaveLength(100);
  expect(dealt.slice(1).some((card, i) => card === dealt[i])).toBe(false);
});

it('the limiter leaves quiet sounds alone and never clips loud ones', () => {
  for (const v of [-0.7, -0.2, 0, 0.5]) expect(limit(v)).toBe(v);
  expect(limit(2)).toBeLessThanOrEqual(1);
  expect(limit(2)).toBeGreaterThan(limit(1));
  expect(limit(-1.2)).toBeCloseTo(-limit(1.2));
});
