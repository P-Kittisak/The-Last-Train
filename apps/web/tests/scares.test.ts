import { describe, expect, it } from 'vitest';
import { createRandom } from '../src/engine/core/math';
import { EventDirector, type Mood } from '../src/engine/director/EventDirector';
import { isStartle, type HorrorId } from '../src/engine/story/ids';

const CALM: Mood = { car: 'passengerA', sanity: 90, hunted: false, nearest: Infinity, torch: true, still: false };
function play(minutes: number, seed: number, mood: (t: number) => Mood = () => CALM): { id: HorrorId; at: number }[] {
  const events: { id: HorrorId; at: number }[] = [];
  let t = 0;
  const director = new EventDirector(createRandom(seed), (id) => events.push({ id, at: t }));
  for (; t < minutes * 60; t += 0.1) director.update(0.1, mood(t));
  return events;
}
const SEEDS = Array.from({ length: 12 }, (_, i) => i + 1);

describe('surprise scares', () => {
  it('leave the first minutes alone and never come close together', () => {
    for (const seed of SEEDS) {
      const times = play(30, seed).filter((e) => isStartle(e.id)).map((e) => e.at);
      expect(times[0]).toBeGreaterThan(80);
      times.slice(1).forEach((at, i) => expect(at - times[i]!).toBeGreaterThan(85));
    }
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
      expect(after(70, seed).ambush(CALM)).toBe(false);
      const director = after(90, seed);
      expect(director.ambush({ hunted: true })).toBe(false);
      if (!director.ambush(CALM)) continue;
      caught++;
      expect(director.ambush(CALM)).toBe(false);
    }
    expect(caught).toBeGreaterThan(0);
    expect(caught).toBeLessThan(SEEDS.length);
  });
});
