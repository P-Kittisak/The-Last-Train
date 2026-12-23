// Lays every surface of a person out on one sheet and paints it, texel by texel, in the space of the body.
import sharp from 'sharp';
import { ceil, clamp, floor, hypot, max, min, sqrt, unit, sub, cross } from './math.mjs';

const cache = new Map();
/** Raw pixels of an image, with a blurred copy that separates pores and seams from colour. */
export async function pixels(file, { blur = 0, size } = {}) {
  const key = `${file}|${blur}|${size}`;
  if (!cache.has(key)) cache.set(key, (async () => {
    let image = sharp(file).removeAlpha().toColourspace('srgb');
    if (size) image = image.resize(size, size);
    if (blur) image = image.blur(blur);
    const { data, info } = await image.raw().toBuffer({ resolveWithObject: true });
    return { data, w: info.width, h: info.height, c: info.channels };
  })());
  return cache.get(key);
}
function sample({ data, w, h, c }, u, v, out) {
  const x = (((u % 1) + 1) % 1) * w - 0.5; const y = (1 - (((v % 1) + 1) % 1)) * h - 0.5;
  const i = floor(x); const j = floor(y); const s = x - i; const t = y - j;
  const [x0, x1] = [(i + w) % w, (i + 1) % w]; const [y0, y1] = [clamp(j, 0, h - 1), clamp(j + 1, 0, h - 1)];
  for (let k = 0; k < 3; k++) {
    const q = min(k, c - 1);
    const a = data[(y0 * w + x0) * c + q] * (1 - s) + data[(y0 * w + x1) * c + q] * s;
    const b = data[(y1 * w + x0) * c + q] * (1 - s) + data[(y1 * w + x1) * c + q] * s;
    out[k] = a + (b - a) * t;
  }
  return out;
}

/** Smooth normals, joining vertices that share a place. */
export function normalsOf({ v, tris }) {
  const key = (p) => `${Math.round(p[0] * 2e4)},${Math.round(p[1] * 2e4)},${Math.round(p[2] * 2e4)}`;
  const at = new Map();
  for (const [[a], [b], [c]] of tris) {
    const n = cross(sub(v[b], v[a]), sub(v[c], v[a]));
    for (const i of [a, b, c]) { const k = key(v[i]); const s = at.get(k) ?? at.set(k, [0, 0, 0]).get(k); s[0] += n[0]; s[1] += n[1]; s[2] += n[2]; }
  }
  const out = [];
  for (const t of tris) for (const [i] of t) out[i] ??= unit(at.get(key(v[i])));
  return out;
}

function islands(part) {
  const root = new Map();
  const find = (a) => { while (root.get(a) !== a) { root.set(a, root.get(root.get(a))); a = root.get(a); } return a; };
  for (const t of part.tris) for (const [, i] of t) if (!root.has(i)) root.set(i, i);
  for (const t of part.tris) { root.set(find(t[1][1]), find(t[0][1])); root.set(find(t[2][1]), find(t[0][1])); }
  const out = new Map();
  for (const t of part.tris) { const r = find(t[0][1]); (out.get(r) ?? out.set(r, []).get(r)).push(t); }
  return [...out.values()].map((tris) => {
    const box = [Infinity, Infinity, -Infinity, -Infinity]; let [flat, real] = [0, 0];
    for (const t of tris) {
      const [a, b, c] = t.map(([, i]) => part.vt[i]);
      for (const [u, w] of [a, b, c]) { box[0] = min(box[0], u); box[1] = min(box[1], w); box[2] = max(box[2], u); box[3] = max(box[3], w); }
      flat += Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / 2;
      real += hypot(...cross(sub(part.v[t[1][0]], part.v[t[0][0]]), sub(part.v[t[2][0]], part.v[t[0][0]]))) / 2;
    }
    return { part, tris, box, scale: part.density * sqrt(real / max(flat, 1e-9)) };
  });
}

const PAD = 3;
/** Skyline packing. Returns false when it does not fit. */
function place(charts, size, factor) {
  const line = new Int32Array(size);
  for (const c of charts) {
    c.w = min(size, ceil((c.box[2] - c.box[0]) * c.scale * factor) + PAD * 2); c.h = ceil((c.box[3] - c.box[1]) * c.scale * factor) + PAD * 2;
  }
  for (const c of [...charts].sort((a, b) => b.h - a.h || b.w - a.w)) {
    let best = Infinity; let spot = -1;
    for (let x = 0; x + c.w <= size; x += 2) {
      let top = 0;
      for (let i = x; i < x + c.w && top < best; i++) if (line[i] > top) { top = line[i]; }
      if (top < best) { best = top; spot = x; }
    }
    if (spot < 0 || best + c.h > size) return false;
    c.x = spot; c.y = best;
    line.fill(best + c.h, spot, spot + c.w);
  }
  return true;
}

/**
 * parts: { v, vt, tris, density (texels per metre), source?, paint(texel) }.
 * Gives each part `at(chart corner)` through `out`, and the finished sheets.
 */
export async function bake(parts, size, open) {
  const charts = parts.flatMap(islands);
  let factor = 1.35;
  while (!place(charts, size, factor)) factor *= 0.97;
  const N = size * size;
  const colour = Buffer.alloc(N * 3, 24); const height = new Float32Array(N); const metre = new Float32Array(N); const owner = new Int32Array(N).fill(-1);
  const gloss = Buffer.alloc(N * 3); const bend = new Float32Array(N * 2);
  const src = [0, 0, 0]; const soft = [0, 0, 0]; const nrm = [0, 0, 0];
  const t = { p: [0, 0, 0], n: [0, 0, 0], c: [0, 0, 0], h: 0, rough: 0.6, metal: 0, open: 1, fine: 0, u: 0, v: 0 };
  for (const part of parts) {
    part.n = normalsOf(part);
    part.open = part.n.map((n, i) => (n ? open(part.v[i], n) : 1));
    const s = part.source ?? {};
    part.image = s.colour ? await pixels(s.colour) : null; part.blurred = s.colour && s.relief ? await pixels(s.colour, { blur: s.relief }) : null;
    part.normal = s.normal ? await pixels(s.normal) : null;
    part.bump = s.bump ? await pixels(s.bump) : null;
  }
  charts.forEach((c, id) => {
    const { part } = c; const k = c.scale * factor;
    const X = (u) => c.x + PAD + (u - c.box[0]) * k; const Y = (v) => c.y + PAD + (c.box[3] - v) * k;
    c.X = X; c.Y = Y;
    for (const tri of c.tris) {
      const P = tri.map(([i]) => part.v[i]); const M = tri.map(([i]) => part.n[i]); const O = tri.map(([i]) => part.open[i]);
      const U = tri.map(([, i]) => part.vt[i]); const S = U.map(([u, v]) => [X(u), Y(v)]);
      const area = (S[1][0] - S[0][0]) * (S[2][1] - S[0][1]) - (S[2][0] - S[0][0]) * (S[1][1] - S[0][1]);
      if (Math.abs(area) < 1e-6) continue;
      const real = hypot(...cross(sub(P[1], P[0]), sub(P[2], P[0])));
      const per = sqrt(real / Math.abs(area));
      // Half a texel of overlap leaves no gaps between triangles.
      for (let y = max(0, floor(min(S[0][1], S[1][1], S[2][1]) - 1)); y <= min(size - 1, ceil(max(S[0][1], S[1][1], S[2][1]) + 1)); y++) {
        for (let x = max(0, floor(min(S[0][0], S[1][0], S[2][0]) - 1)); x <= min(size - 1, ceil(max(S[0][0], S[1][0], S[2][0]) + 1)); x++) {
          const [px, py] = [x + 0.5, y + 0.5];
          let a = ((S[1][0] - px) * (S[2][1] - py) - (S[2][0] - px) * (S[1][1] - py)) / area;
          let b = ((S[2][0] - px) * (S[0][1] - py) - (S[0][0] - px) * (S[2][1] - py)) / area;
          let d = 1 - a - b;
          const inside = a >= 0 && b >= 0 && d >= 0;
          const o = y * size + x;
          if (!inside) {
            const slack = 1.5 / sqrt(Math.abs(area));
            if (owner[o] >= 0 || min(a, b, d) < -slack * 1.6) continue;
          }
          const L = (q, i) => q[0][i] * a + q[1][i] * b + q[2][i] * d;
          for (let i = 0; i < 3; i++) { t.p[i] = L(P, i); t.n[i] = L(M, i); }
          t.u = L(U, 0); t.v = L(U, 1);
          t.open = O[0] * a + O[1] * b + O[2] * d;
          t.h = 0; t.rough = 0.7; t.metal = 0; t.fine = 0;
          if (part.image) { sample(part.image, t.u, t.v, src); t.c[0] = src[0]; t.c[1] = src[1]; t.c[2] = src[2]; } else t.c.fill(128);
          if (part.blurred) { sample(part.blurred, t.u, t.v, soft); t.fine = (src[0] + src[1] + src[2] - soft[0] - soft[1] - soft[2]) / 3; }
          if (part.bump) { sample(part.bump, t.u, t.v, nrm); t.h += (nrm[0] / 255) * (part.source.depth ?? 0.0012); }
          part.paint(t);
          owner[o] = id * 2 + (inside ? 1 : 0); height[o] = t.h; metre[o] = per;
          for (let i = 0; i < 3; i++) colour[o * 3 + i] = clamp(t.c[i], 0, 255);
          gloss[o * 3 + 1] = clamp(t.rough, 0.04, 1) * 255; gloss[o * 3 + 2] = clamp(t.metal) * 255; gloss[o * 3] = 255;
          if (part.normal) { sample(part.normal, t.u, t.v, nrm); const w = part.source.strength ?? 1; bend[o * 2] = (nrm[0] / 127.5 - 1) * w; bend[o * 2 + 1] = (nrm[1] / 127.5 - 1) * w; }
        }
      }
    }
  });
  const normal = Buffer.alloc(N * 3);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const o = y * size + x;
    let [nx, ny] = [0, 0];
    if (owner[o] >= 0) {
      const near = (q, fallback) => (q >= 0 && q < N && owner[q] >> 1 === owner[o] >> 1 ? height[q] : fallback);
      const h = height[o];
      nx = -(near(o + 1, h) - near(o - 1, h)) / (2 * metre[o]) + bend[o * 2];
      ny = (near(o + size, h) - near(o - size, h)) / (2 * metre[o]) + bend[o * 2 + 1];
    }
    const l = hypot(nx, ny, 1);
    normal[o * 3] = (nx / l * 0.5 + 0.5) * 255; normal[o * 3 + 1] = (ny / l * 0.5 + 0.5) * 255; normal[o * 3 + 2] = (1 / l * 0.5 + 0.5) * 255;
  }
  spread([colour, normal, gloss], owner, size, 6);
  const raw = { raw: { width: size, height: size, channels: 3 } };
  // The corner of a chart decides where its vertices look.
  const uv = new Map();
  for (const c of charts) for (const tri of c.tris) for (const corner of tri) uv.set(corner, [c.X(c.part.vt[corner[1]][0]) / size, c.Y(c.part.vt[corner[1]][1]) / size]);
  const webp = (b, o, s = size) => sharp(b, raw).resize(s, s).webp({ effort: 5, ...o }).toBuffer();
  const [map, bumpy, shine] = await Promise.all([webp(colour, { quality: 86 }), webp(normal, { quality: 88, smartSubsample: true }), webp(gloss, { quality: 78 }, size / 2)]);
  return { uv, map, normal: bumpy, gloss: shine, fill: factor };
}

/** Bleeds colours over the edges, so smaller copies of the sheet do not show its background. */
function spread(sheets, owner, size, rounds) {
  const filled = Uint8Array.from(owner, (o) => (o >= 0 ? 1 : 0));
  let edge = [];
  for (let o = 0; o < filled.length; o++) if (filled[o]) edge.push(o);
  for (let r = 0; r < rounds; r++) {
    const next = [];
    for (const o of edge) for (const d of [1, -1, size, -size]) {
      const q = o + d;
      if (q < 0 || q >= filled.length || filled[q]) continue;
      filled[q] = 1; next.push(q);
      for (const s of sheets) for (let k = 0; k < 3; k++) s[q * 3 + k] = s[o * 3 + k];
    }
    edge = next;
  }
}
