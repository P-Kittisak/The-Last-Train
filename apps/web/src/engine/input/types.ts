export type InputMode = 'desktop' | 'touch';
export type InputAction = 'interact' | 'crouch' | 'flashlight' | 'inventory';

/** What the player asked for during one frame, whatever device it came from. */
export interface InputFrame {
  /** Strafe right (+) and forward (+), length 0..1. */
  moveX: number;
  moveY: number;
  /** Radians to turn this frame. */
  lookX: number;
  lookY: number;
  sprint: boolean;
  /** Actions pressed since the last frame. */
  pressed: ReadonlySet<InputAction>;
}

export interface InputSource {
  /** Adds this source's contribution and clears its one-shot state. */
  collect(frame: MutableInputFrame): void;
  reset(): void;
}

export interface MutableInputFrame extends InputFrame {
  pressed: Set<InputAction>;
}

export const emptyFrame = (): MutableInputFrame => ({
  moveX: 0,
  moveY: 0,
  lookX: 0,
  lookY: 0,
  sprint: false,
  pressed: new Set(),
});
