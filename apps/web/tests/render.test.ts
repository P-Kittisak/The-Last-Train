import { describe, expect, it } from 'vitest';
import { AdaptiveResolution } from '../src/engine/render/AdaptiveResolution';
import { verticalFov } from '../src/engine/render/fov';
import { chooseTier } from '../src/engine/render/quality';

/** Plays `seconds` of frames whose duration depends on the current scale. */
const play = (a: AdaptiveResolution, seconds: number, ms: (scale: number) => number): void => {
  for (let t = 0; t < seconds; ) {
    const d = ms(a.scale) / 1000;
    a.sample(d);
    t += d;
  }
};

describe('AdaptiveResolution', () => {
  it('leaves a fast machine alone', () => {
    const a = new AdaptiveResolution();
    play(a, 20, () => 5.5);
    expect(a.scale).toBe(1);
  });
  it('lowers resolution when that helps, and settles', () => {
    const a = new AdaptiveResolution();
    play(a, 60, (s) => Math.max(16.7, 26 * s * s));
    expect(a.scale).toBeLessThan(1);
    expect(26 * a.scale * a.scale).toBeLessThan(18.3);
  });
  it('restores resolution after a temporary slowdown', () => {
    const a = new AdaptiveResolution();
    play(a, 4, () => 30);
    expect(a.scale).toBeLessThan(1);
    play(a, 60, () => 16.7);
    expect(a.scale).toBe(1);
  });
  it('gives sharpness back when a display is simply capped at 30 Hz', () => {
    const a = new AdaptiveResolution();
    play(a, 12, () => 33.3);
    expect(a.scale).toBe(1);
  });
  it('ignores a long hitch', () => {
    const a = new AdaptiveResolution();
    expect(a.sample(3)).toBe(false);
    expect(a.scale).toBe(1);
  });
});

describe('verticalFov', () => {
  it('uses the chosen value on a wide screen and widens when upright', () => {
    expect(verticalFov(70, 16 / 9)).toBe(70);
    expect(verticalFov(70, 9 / 19.5)).toBeGreaterThan(90);
    expect(verticalFov(70, 0.2)).toBe(100);
  });
});

describe('chooseTier', () => {
  it.each([
    [{ mode: 'desktop', gpu: 'NVIDIA GeForce RTX 3060', cores: 12, memory: 8 }, 'high'],
    [{ mode: 'desktop', gpu: 'Intel(R) UHD Graphics 620', cores: 8, memory: 8 }, 'medium'],
    [{ mode: 'desktop', gpu: 'Google SwiftShader', cores: 16, memory: 8 }, 'low'],
    [{ mode: 'touch', gpu: 'Adreno 740', cores: 8, memory: 8 }, 'medium'],
    [{ mode: 'touch', gpu: 'Mali-G52', cores: 8, memory: 2 }, 'low'],
    [{ mode: 'touch', gpu: 'Apple GPU', cores: 6, memory: undefined }, 'medium'],
  ] as const)('%o', (hints, tier) => expect(chooseTier(hints)).toBe(tier));
});
