export const clamp = (v: number, min: number, max: number): number => Math.min(max, Math.max(min, v));
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const smoothstep = (edge0: number, edge1: number, x: number): number => {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
};
/** Frame-rate independent smoothing factor for `lerp`. */
export const damp = (rate: number, dt: number): number => 1 - Math.exp(-rate * dt);

/** Small deterministic random generator (mulberry32), so the world looks the same every run. */
export function createRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Box {
  center: Vec3;
  half: Vec3;
}

/**
 * Distance along a normalised ray to a box. Null when it misses, or when the ray
 * starts inside: standing in a doorway must not count as aiming at the door.
 */
export function rayBox(origin: Vec3, dir: Vec3, box: Box, padding = 0): number | null {
  let near = -Infinity;
  let far = Infinity;
  for (const axis of ['x', 'y', 'z'] as const) {
    const min = box.center[axis] - box.half[axis] - padding;
    const max = box.center[axis] + box.half[axis] + padding;
    if (Math.abs(dir[axis]) < 1e-9) {
      if (origin[axis] < min || origin[axis] > max) return null;
      continue;
    }
    const a = (min - origin[axis]) / dir[axis];
    const b = (max - origin[axis]) / dir[axis];
    near = Math.max(near, Math.min(a, b));
    far = Math.min(far, Math.max(a, b));
  }
  return near > far || near < 0 ? null : near;
}
