import { describe, expect, it, vi } from 'vitest';
import { EventBus } from '../src/engine/core/EventBus';
import { FixedStep } from '../src/engine/core/FixedStep';
import { rayBox } from '../src/engine/core/math';

describe('FixedStep', () => {
  it('runs the same number of steps at any frame rate', () => {
    for (const fps of [30, 60, 144, 180]) {
      const clock = new FixedStep(1 / 60, 5);
      let steps = 0;
      for (let i = 0; i < fps * 10; i++) clock.advance(1 / fps, () => steps++);
      expect(Math.abs(steps - 600), `${fps} FPS`).toBeLessThanOrEqual(1);
    }
  });

  it('drops time after a stall instead of catching up', () => {
    const tick = vi.fn();
    new FixedStep(1 / 60, 5).advance(4, tick);
    expect(tick).toHaveBeenCalledTimes(5);
  });

  it('reports a blend factor between 0 and 1', () => {
    expect(new FixedStep(0.1, 5).advance(0.025, () => {})).toBeCloseTo(0.25);
  });
});

describe('EventBus', () => {
  it('delivers until unsubscribed, even when a handler removes itself', () => {
    const bus = new EventBus<{ ping: number }>();
    const seen: number[] = [];
    const off = bus.on('ping', (n) => {
      seen.push(n);
      off();
    });
    bus.on('ping', (n) => seen.push(n * 10));
    bus.emit('ping', 1);
    bus.emit('ping', 2);
    expect(seen).toEqual([1, 10, 20]);
  });
});

describe('rayBox', () => {
  const box = { center: { x: 0, y: 1, z: -3 }, half: { x: 0.5, y: 1, z: 0.1 } };
  it('measures the distance to the near face', () => {
    expect(rayBox({ x: 0, y: 1, z: 0 }, { x: 0, y: 0, z: -1 }, box)).toBeCloseTo(2.9);
  });
  it('misses when aimed away, beside, or from inside', () => {
    expect(rayBox({ x: 0, y: 1, z: 0 }, { x: 0, y: 0, z: 1 }, box)).toBeNull();
    expect(rayBox({ x: 2, y: 1, z: 0 }, { x: 0, y: 0, z: -1 }, box)).toBeNull();
    expect(rayBox({ x: 0, y: 1, z: -3 }, { x: 0, y: 0, z: -1 }, box)).toBeNull();
  });
});
