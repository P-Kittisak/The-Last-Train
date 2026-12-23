// How far any point is from the finished body: hair lies on it, and crevices darken by it.
import { clamp, floor, hypot, max, min, round } from './math.mjs';

const CELL = 0.008;
const FAR = 1e9;

/** Squared distance transform of one row (Felzenszwalb and Huttenlocher). */
function transform(f, n, d, v, z) {
  let k = 0;
  v[0] = 0; z[0] = -FAR; z[1] = FAR;
  for (let q = 1; q < n; q++) {
    let s;
    do { const r = v[k]; s = (f[q] + q * q - f[r] - r * r) / (2 * q - 2 * r); } while (s <= z[k] && --k > -1);
    k++; v[k] = q; z[k] = s; z[k + 1] = FAR;
  }
  k = 0;
  for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; const r = v[k]; d[q] = (q - r) * (q - r) + f[r]; }
}

export function fieldOf(meshes) {
  const lo = [FAR, FAR, FAR]; const hi = [-FAR, -FAR, -FAR];
  for (const { v, tris } of meshes) for (const t of tris) for (const [i] of t) for (let k = 0; k < 3; k++) { lo[k] = min(lo[k], v[i][k]); hi[k] = max(hi[k], v[i][k]); }
  for (let k = 0; k < 3; k++) { lo[k] -= 0.12; hi[k] += 0.12; }
  const [nx, ny, nz] = [0, 1, 2].map((k) => Math.ceil((hi[k] - lo[k]) / CELL) + 1);
  const id = (i, j, k) => i + nx * (j + ny * k);
  const solid = new Uint8Array(nx * ny * nz);
  for (const { v, tris } of meshes) for (const [[a], [b], [c]] of tris) {
    const [p, q, r] = [v[a], v[b], v[c]];
    const n = Math.ceil((max(hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]), hypot(r[0] - p[0], r[1] - p[1], r[2] - p[2]), hypot(r[0] - q[0], r[1] - q[1], r[2] - q[2])) / CELL) * 1.7) + 1;
    for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) {
      const [s, t] = [i / n, j / n];
      const at = [0, 1, 2].map((k) => round((p[k] + (q[k] - p[k]) * s + (r[k] - p[k]) * t - lo[k]) / CELL));
      solid[id(...at)] = 1;
    }
  }
  // Whatever cannot be reached from the edge is inside.
  const outside = new Uint8Array(solid.length);
  const stack = [0]; outside[0] = 1;
  while (stack.length) {
    const c = stack.pop();
    const i = c % nx; const j = floor(c / nx) % ny; const k = floor(c / (nx * ny));
    const go = (d) => { if (!solid[d] && !outside[d]) { outside[d] = 1; stack.push(d); } };
    if (i > 0) go(c - 1); if (i < nx - 1) go(c + 1); if (j > 0) go(c - nx); if (j < ny - 1) go(c + nx); if (k > 0) go(c - nx * ny); if (k < nz - 1) go(c + nx * ny);
  }
  const distance = (inside) => {
    const g = new Float32Array(solid.length);
    for (let c = 0; c < g.length; c++) g[c] = (inside ? outside[c] : !outside[c]) ? 0 : 1e7;
    const m = max(nx, ny, nz); const [f, d, v, z] = [new Float32Array(m), new Float32Array(m), new Int32Array(m), new Float32Array(m + 1)];
    const pass = (n, a, b, at) => { for (let s = 0; s < a; s++) for (let t = 0; t < b; t++) { for (let q = 0; q < n; q++) f[q] = g[at(q, s, t)]; transform(f, n, d, v, z); for (let q = 0; q < n; q++) g[at(q, s, t)] = d[q]; } };
    pass(nx, ny, nz, (q, s, t) => id(q, s, t)); pass(ny, nx, nz, (q, s, t) => id(s, q, t)); pass(nz, nx, ny, (q, s, t) => id(s, t, q));
    return g;
  };
  const [out, inn] = [distance(false), distance(true)];
  const sd = new Float32Array(out.length);
  for (let c = 0; c < sd.length; c++) sd[c] = (Math.sqrt(out[c]) - Math.sqrt(inn[c])) * CELL;
  const at = (x, y, z) => {
    const [a, b, c] = [clamp((x - lo[0]) / CELL, 0, nx - 1.001), clamp((y - lo[1]) / CELL, 0, ny - 1.001), clamp((z - lo[2]) / CELL, 0, nz - 1.001)];
    const [i, j, k] = [floor(a), floor(b), floor(c)]; const [u, v, w] = [a - i, b - j, c - k];
    const o = id(i, j, k); const X = nx * ny;
    const l = (q) => sd[q] + (sd[q + 1] - sd[q]) * u;
    const e = l(o) + (l(o + nx) - l(o)) * v; const f = l(o + X) + (l(o + X + nx) - l(o + X)) * v;
    return e + (f - e) * w;
  };
  const gradient = (x, y, z, e = 0.01) => {
    const g = [at(x + e, y, z) - at(x - e, y, z), at(x, y + e, z) - at(x, y - e, z), at(x, y, z + e) - at(x, y, z - e)];
    const l = hypot(...g) || 1; return [g[0] / l, g[1] / l, g[2] / l];
  };
  /** How open the surroundings are, 0..1, from the way distance grows along the normal. */
  const open = (p, n) => {
    let hidden = 0; let total = 0;
    for (const [reach, weight] of [[0.012, 1], [0.024, 0.8], [0.045, 0.6], [0.08, 0.45]]) {
      const d = at(p[0] + n[0] * reach, p[1] + n[1] * reach, p[2] + n[2] * reach);
      hidden += weight * clamp((reach - d) / reach); total += weight;
    }
    return clamp(1 - 1.15 * hidden / total + 0.12);
  };
  return { at, gradient, open };
}
