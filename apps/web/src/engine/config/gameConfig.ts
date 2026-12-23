/** Every tunable gameplay number lives here. Lengths are metres, times are seconds. */
export const PHYSICS = {
  step: 1 / 60,
  /** After a long stall, drop time instead of simulating a burst of steps. */
  maxStepsPerFrame: 5,
  gravity: -9.81,
} as const;

export const PLAYER = {
  radius: 0.25,
  standHeight: 1.7,
  crouchHeight: 1.05,
  eyeBelowTop: 0.1,
  walkSpeed: 1.9,
  sprintSpeed: 3.6,
  crouchSpeed: 0.95,
  /** How fast velocity approaches its target; higher is snappier. */
  acceleration: 11,
  crouchBlend: 9,
  maxPitch: 1.48,
} as const;

export const HEAD_BOB = { strideLength: 1.45, vertical: 0.022, lateral: 0.012 } as const;

export const INTERACTION = { reach: 2.1, padding: 0.06 } as const;

export const DOOR = { openSeconds: 0.95, lockedSeconds: 0.45, travel: 0.95 } as const;

export const LOOK = {
  /** Radians per pixel at sensitivity 1. */
  mouse: 0.0021,
  touch: 0.0052,
} as const;

export const VIEW = { near: 0.05, far: 90, minHorizontalFov: 58, maxVerticalFov: 100 } as const;
