import { ShaderChunk } from 'three';
import { describe, expect, it } from 'vitest';
import { installHaze, skipUnlit } from '../src/engine/render/haze';
import { torchProfile } from '../src/engine/render/torchBeam';
import { outsideLight, TUNNEL_LAMP, type OutsideView } from '../src/engine/world/outside';

describe('outsideLight', () => {
  it.each(['forest', 'sea', 'tunnel'] as const)('never jumps in the %s', (view: OutsideView) => {
    const step = 1 / 120;
    let before = outsideLight(view, 0, -30, false);
    for (let t = step; t < 240; t += step) {
      const now = outsideLight(view, t, -30, false);
      expect(now.level).toBeGreaterThanOrEqual(0);
      expect(now.level).toBeLessThanOrEqual(1);
      expect(Math.abs(now.level - before.level)).toBeLessThan(0.1);
      // A light may only be exchanged for another, or for the next of its row, while it is dark.
      if (now.kind !== before.kind || Math.abs(now.z - before.z) > 1) expect(Math.max(now.level, before.level)).toBeLessThan(0.06);
      before = now;
    }
  });
  it('sends lamps past on both sides, and moonlight between them', () => {
    const seen = new Set<string>();
    for (let t = 0; t < 240; t += 0.1) {
      const { kind, x, level } = outsideLight('forest', t, 0, false);
      if (level > 0.5) seen.add(`${kind}${Math.sign(x)}`);
    }
    expect([...seen].sort()).toEqual(['lamp-1', 'lamp1', 'moon1']);
  });
  it('stays below three flashes a second', () => expect(TUNNEL_LAMP.speed / TUNNEL_LAMP.spacing).toBeLessThan(3));
  it('holds still for players who asked for less motion', () => {
    for (let t = 0; t < 60; t += 0.5) {
      expect(outsideLight('tunnel', t, 0, true).level).toBe(0);
      expect(outsideLight('forest', t, 0, true)).toEqual(outsideLight('forest', 0, 0, true));
    }
  });
});

describe('torchProfile', () => {
  it('is brightest in the middle, dim at the side and dark at the rim', () => {
    expect(torchProfile(0)).toBeGreaterThan(0.95);
    expect(torchProfile(0.55)).toBeLessThan(0.4);
    expect(torchProfile(0.55)).toBeGreaterThan(0.1);
    expect(torchProfile(1)).toBeLessThan(0.01);
  });
});

describe('skipUnlit', () => {
  it('finds the lights in the installed three.js, once', () => {
    const before = ShaderChunk.lights_fragment_begin;
    skipUnlit();
    const once = ShaderChunk.lights_fragment_begin;
    expect(once).not.toBe(before);
    skipUnlit();
    expect(ShaderChunk.lights_fragment_begin).toBe(once);
  });
});

describe('installHaze', () => {
  it('changes the shader once, however often a train is built', () => {
    installHaze();
    const once = ShaderChunk.opaque_fragment;
    installHaze();
    expect(ShaderChunk.opaque_fragment).toBe(once);
    expect(once).toContain('gl_FragColor');
  });
});
