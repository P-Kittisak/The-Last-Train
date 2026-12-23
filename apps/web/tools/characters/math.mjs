// Small vector and noise helpers shared by the character tools.
export const { abs, atan2, ceil, cos, exp, floor, hypot, max, min, PI, round, sin, sqrt } = Math;
export const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const mix = (a, b, t) => a + (b - a) * t;
/** 0 at a, 1 at b, smooth between; works in either direction. */
export const step = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
/** A soft bump: 1 at zero, 0 beyond about 2. */
export const bell = (x) => exp(-x * x);
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const unit = (a) => { const l = hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

const PERM = new Uint8Array(512);
{
  let seed = 1013904223;
  const p = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; const j = seed % (i + 1); [p[i], p[j]] = [p[j], p[i]]; }
  for (let i = 0; i < 512; i++) PERM[i] = p[i & 255];
}
const lattice = (x, y, z) => PERM[PERM[PERM[x & 255] + (y & 255)] + (z & 255)] / 255;
/** Smooth value noise in space, 0..1. */
export const noise = (x, y, z) => {
  const [i, j, k] = [floor(x), floor(y), floor(z)];
  let [u, v, w] = [x - i, y - j, z - k];
  u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); w = w * w * (3 - 2 * w);
  const row = (b, c) => { const a = lattice(i, j + b, k + c); return a + (lattice(i + 1, j + b, k + c) - a) * u; };
  const a = row(0, 0), b = row(1, 0), c = row(0, 1), d = row(1, 1);
  const e = a + (b - a) * v;
  return e + (c + (d - c) * v - e) * w;
};
export const fbm = (x, y, z, octaves = 4) => {
  let [sum, gain, total] = [0, 0.5, 0];
  for (let o = 0; o < octaves; o++) { sum += gain * noise(x, y, z); total += gain; gain *= 0.5; x = x * 2.03 + 11.3; y = y * 2.03 + 5.7; z = z * 2.03 + 3.1; }
  return sum / total;
};
/** Thin branching lines, 1 on the line. */
export const ridge = (x, y, z, sharp = 10) => (1 - abs(2 * noise(x, y, z) - 1)) ** sharp;
/** Repeatable random numbers. */
export const random = (seed) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
