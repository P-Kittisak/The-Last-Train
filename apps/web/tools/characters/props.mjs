// The things no wardrobe has: a railwayman's cap, and thread through a face.
import { abs, add, bell, clamp, cos, cross, fbm, hypot, max, min, mix, noise, PI, ridge, sin, step, sub, unit } from './math.mjs';
import { lay } from './paint.mjs';

/** Frontmost point of a surface at (x, y). */
export function frontOf({ v, tris }) {
  return (x, y) => {
    let best = null;
    for (const [[i], [j], [k]] of tris) {
      const [a, b, c] = [v[i], v[j], v[k]];
      if (min(a[0], b[0], c[0]) > x || max(a[0], b[0], c[0]) < x || min(a[1], b[1], c[1]) > y || max(a[1], b[1], c[1]) < y) continue;
      const d = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]); if (abs(d) < 1e-12) continue;
      const s = ((x - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (y - a[1])) / d; const t = ((b[0] - a[0]) * (y - a[1]) - (x - a[0]) * (b[1] - a[1])) / d;
      if (s < 0 || t < 0 || s + t > 1) continue;
      const z = a[2] + (b[2] - a[2]) * s + (c[2] - a[2]) * t; if (best === null || z > best) best = z;
    }
    return best;
  };
}

/** A grid of points as a surface; closed joins its first column to its last. */
function sheet(rows, cols, point) {
  const out = { v: [], vt: [], tris: [] };
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) { out.v.push(point(i / cols, j / rows)); out.vt.push([i / cols, 1 - j / rows]); }
  const c = (i, j) => { const o = j * (cols + 1) + i; return [o, o]; };
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) out.tris.push([c(i, j), c(i, j + 1), c(i + 1, j)], [c(i + 1, j), c(i, j + 1), c(i + 1, j + 1)]);
  return out;
}

export function cap(head, J) {
  const s = J.unit; const y0 = J.eyeR[1] + 0.052 * s;
  const ring = head.tris.flat().map(([i]) => head.v[i]).filter((p) => abs(p[1] - y0 - 0.012) < 0.016);
  const [zf, zb] = [max(...ring.map((p) => p[2])), min(...ring.map((p) => p[2]))]; const a = max(...ring.map((p) => abs(p[0]))) + 0.004; const b = (zf - zb) / 2 + 0.004; const cz = (zf + zb) / 2;
  const tall = J.top[1] - y0 + 0.016 * s;
  // height, spread; the crown stands out over the band and droops a little at the back.
  const profile = [[-0.002, 0.985], [0, 1.0], [0.016, 1.004], [0.034, 1.0], [0.04, 1.012], [0.052, 1.07], [0.066, 1.155], [0.076, 1.215], [0.084, 1.232], [0.0905, 1.215], [0.094, 1.17], [0.096, 1.0], [0.099, 0.6], [0.1, 0.02]];
  const crown = sheet(profile.length - 1, 72, (u, w) => {
    const [h, r] = profile[Math.round(w * (profile.length - 1))]; const f = (u - 0.5) * 2 * PI; const above = step(0.04, 0.1, h);
    const slack = above * 0.004 * (noise(sin(f) * 3, cos(f) * 3, h * 20) - 0.5);
    return [sin(f) * a * r * (1 + slack * 4), y0 + (h / 0.1) * tall * (h > 0.04 ? 1 : 1) + above * (0.02 * cos(f) - 0.004) * min(1, r) + slack, cz + cos(f) * b * r * (1 + slack * 4)];
  });
  const crownPaint = (t) => {
    const row = (1 - t.v) * (profile.length - 1); const [x, y, z] = t.p; const f = (t.u - 0.5) * 2 * PI; const fuzz = noise(x * 900, y * 900, z * 900);
    t.c[0] = 17; t.c[1] = 21; t.c[2] = 34; t.rough = 0.88; t.h = (fuzz - 0.5) * 0.0002 + 0.0009 * fbm(x * 22, y * 22, z * 22);
    for (let i = 0; i < 3; i++) t.c[i] *= 0.72 + 0.55 * fuzz;
    if (row > 1 && row < 3.6) { const rib = sin(f * 260); t.c[0] = 9 + 5 * rib; t.c[1] = 9 + 5 * rib; t.c[2] = 12 + 5 * rib; t.h = rib * 0.00015; t.rough = 0.55; }
    // Two lines of braid, tarnished.
    const braid = max(bell((row - 1.35) / 0.18), bell((row - 3.0) / 0.2));
    if (braid > 0.3) { const twist = sin(f * 170 + row * 9); const tar = fbm(x * 90, y * 90, z * 90); lay(t, [150 * (0.7 + 0.3 * twist), 112 * (0.7 + 0.3 * twist), 44], step(0.3, 0.6, braid)); lay(t, [42, 32, 18], 0.75 * step(0.45, 0.7, tar)); t.metal = 0.85 * step(0.3, 0.6, braid); t.rough = 0.42 + 0.3 * tar; t.h += twist * 0.0003; }
    const dust = step(0.45, 0.75, fbm(x * 30, y * 30, z * 30 + 9)); lay(t, [58, 52, 44], dust * 0.35 * (1 - t.metal)); for (let i = 0; i < 3; i++) t.c[i] *= 0.5 + 0.5 * t.open;
  };
  const visor = sheet(10, 40, (u, w) => {
    const f = (u - 0.5) * 2.35; const under = w > 0.5; const k = under ? (1 - w) * 2 : w * 2; const reach = 0.056 * s * cos(f * 1.12) ** 0.6 * k;
    return [sin(f) * (a * 1.005 + reach * 0.62), y0 + 0.004 - (0.006 * k + 0.3 * reach) - (under ? 0.0022 : 0) - 0.006 * s * sin(f) ** 2 * k, cz + cos(f) * b * 1.005 + reach * 1.02];
  });
  const visorPaint = (t) => {
    const [x, y, z] = t.p; const scuff = fbm(x * 120, y * 40, z * 40); t.c[0] = 9; t.c[1] = 9; t.c[2] = 11; t.rough = 0.2 + 0.35 * step(0.45, 0.8, scuff); lay(t, [70, 64, 56], 0.4 * ridge(x * 90, y * 90, z * 30, 40)); t.h = 0.0002 * scuff;
    if (abs(t.v - 0.5) < 0.035) { t.c[0] = 15; t.c[1] = 14; t.c[2] = 14; t.h += 0.0006; }
  };
  const bz = cz + b * 1.0; const by = y0 + 0.047 * s;
  const badge = sheet(8, 24, (u, w) => { const f = u * 2 * PI; const r = w * 0.0175 * s; return [sin(f) * r, by + cos(f) * r * 1.12, bz + 0.0085 * s + 0.005 * s * Math.sqrt(max(0, 1 - w * w)) - 0.009 * s * step(0.8, 1, w) + (cos(f) * r) * 0.35]; });
  const badgePaint = (t) => {
    const [x, y, z] = t.p; const [px, py] = [x / (0.0175 * s), (y - by) / (0.0196 * s)]; const r = hypot(px, py); const f = Math.atan2(px, py);
    const wheel = max(bell((r - 0.82) / 0.09), bell((r - 0.5) / 0.07), r < 0.5 ? bell(sin(f * 3) / 0.22) : 0, bell(r / 0.16)); const tar = fbm(x * 260, y * 260, z * 260);
    t.c[0] = 176; t.c[1] = 132; t.c[2] = 58; for (let i = 0; i < 3; i++) t.c[i] *= 0.35 + 0.65 * wheel; lay(t, [38, 26, 16], 0.6 * step(0.45, 0.7, tar)); t.metal = 1; t.rough = 0.3 + 0.35 * tar; t.h = wheel * 0.0011;
  };
  return [{ ...crown, density: 900, paint: crownPaint, bone: 'head', keep: [1, 0.12] }, { ...visor, density: 1100, paint: visorPaint, bone: 'head', keep: [1, 0.12] }, { ...badge, density: 2600, paint: badgePaint, bone: 'head', keep: [1, 0] }];
}

/** Thread through skin, from one hole to the other, standing a little off the surface. */
export function stitches(pairs, front, thick = 0.0009) {
  const out = { v: [], vt: [], tris: [] }; const holes = []; const SIDES = 5; const STEPS = 7;
  pairs.forEach(([p, q], n) => {
    const [za, zb] = [front(...p), front(...q)]; if (za === null || zb === null) return;
    const [a, b] = [[...p, za], [...q, zb]]; holes.push(a, b);
    const along = unit(sub(b, a)); const out0 = unit(cross(along, [along[1], -along[0], 0])); const o = out0[2] < 0 ? out0.map((x) => -x) : out0;
    const base = out.v.length;
    for (let i = 0; i <= STEPS; i++) {
      const t = i / STEPS; const [x, y] = [mix(a[0], b[0], t), mix(a[1], b[1], t)]; const lifted = max(front(x, y) ?? za, mix(a[2], b[2], t)) + 0.0014 * sin(t * PI) - 0.0014 * step(0.12, 0, min(t, 1 - t));
      const c = [x, y, lifted]; const w = cross(along, o);
      for (let k = 0; k <= SIDES; k++) { const f = (k / SIDES) * 2 * PI; out.v.push(add(add(c, o, cos(f) * thick), w, sin(f) * thick)); out.vt.push([n + k / SIDES * 0.9, t]); }
    }
    for (let i = 0; i < STEPS; i++) for (let k = 0; k < SIDES; k++) { const s = base + i * (SIDES + 1) + k; const c = (x) => [x, x]; out.tris.push([c(s), c(s + 1), c(s + SIDES + 1)], [c(s + 1), c(s + SIDES + 2), c(s + SIDES + 1)]); }
  });
  const paint = (t) => { const twist = sin((t.v * 26 + (t.u % 1) * 6) * 1.2); t.c[0] = 20 + 9 * twist; t.c[1] = 13 + 6 * twist; t.c[2] = 12 + 5 * twist; t.h = twist * 0.0001; t.rough = 0.6; };
  return { part: { ...out, density: 2600, paint, bone: 'head', keep: [1, 0.25] }, holes };
}
/** Sore, dark flesh drawn towards every hole. */
export const sore = (holes, s) => (t) => {
  let near = 1; for (const [x, y] of holes) { const d = hypot(t.p[0] - x, t.p[1] - y); if (d < near) near = d; }
  const k = clamp(1 - near / (0.0062 * s)); if (k <= 0) return;
  lay(t, [112, 30, 34], 0.75 * k); lay(t, [30, 6, 8], step(0.62, 0.86, k)); t.h += 0.0008 * bell((k - 0.62) / 0.2) - 0.001 * step(0.7, 1, k); t.rough = mix(t.rough, 0.28, k);
};
