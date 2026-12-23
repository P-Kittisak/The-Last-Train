import { describe, expect, it } from 'vitest';
import { detectInputMode } from '../src/engine/input/detectInput';
import { shapeStick, TouchInput } from '../src/engine/input/TouchInput';
import { emptyFrame } from '../src/engine/input/types';

describe('detectInputMode', () => {
  it.each([
    ['phone', { coarsePointer: true, finePointer: false, touchPoints: 5 }, 'touch'],
    ['desktop PC', { coarsePointer: false, finePointer: true, touchPoints: 0 }, 'desktop'],
    ['touch laptop', { coarsePointer: false, finePointer: true, touchPoints: 10 }, 'desktop'],
    ['touch device hiding its pointer type', { coarsePointer: false, finePointer: false, touchPoints: 5 }, 'touch'],
  ] as const)('%s', (_name, caps, expected) => expect(detectInputMode(caps)).toBe(expected));
});

describe('shapeStick', () => {
  it('ignores a resting thumb and never exceeds full speed', () => {
    expect(shapeStick(0.1, 0.05)).toEqual({ x: 0, y: 0 });
    const far = shapeStick(3, 4);
    expect(Math.hypot(far.x, far.y)).toBeCloseTo(1);
  });
  it('starts from zero at the edge of the dead zone', () => {
    expect(shapeStick(0.15, 0).x).toBeLessThan(0.03);
  });
});

describe('TouchInput', () => {
  it('delivers a press and look movement once, but keeps the stick', () => {
    const touch = new TouchInput(() => {});
    touch.press('interact');
    touch.addLook(10, 0);
    touch.setMove(0, 1);
    const first = emptyFrame();
    touch.collect(first);
    expect([...first.pressed]).toEqual(['interact']);
    expect(first.lookX).toBeGreaterThan(0);
    const second = emptyFrame();
    touch.collect(second);
    expect(second.pressed.size).toBe(0);
    expect(second.lookX).toBe(0);
    expect(second.moveY).toBe(1);
  });
  it('inverts only the vertical axis', () => {
    const touch = new TouchInput(() => {});
    touch.invertY = true;
    touch.addLook(10, 10);
    const frame = emptyFrame();
    touch.collect(frame);
    expect(frame.lookX).toBeGreaterThan(0);
    expect(frame.lookY).toBeLessThan(0);
  });
});
