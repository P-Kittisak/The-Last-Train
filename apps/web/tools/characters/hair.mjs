// Grows hair as ribbons that leave the scalp, lie on the body and hang.
import sharp from 'sharp';
import { abs, add, atan2, bell, clamp, cross, dot, hypot, max, mix, noise, PI, random, sin, step, sub, unit } from './math.mjs';

const LOCKS = 4;
/** Four locks side by side: separate hairs with ragged ends. One sheet serves everybody. */
export async function hairSheet({ colour = [26, 21, 20], shine = 34, width = 1024, height = 1024 } = {}) {
  const rand = random(7);
  const light = new Float32Array(width * height); const cover = new Float32Array(width * height);
  const each = width / LOCKS;
  for (let l = 0; l < LOCKS; l++) for (let i = 0; i < 105; i++) {
    const home = rand() < 0.75 ? (rand() + rand()) / 2 : rand(); const thick = 0.5 + 1.5 * rand() ** 2; const end = 0.66 + 0.34 * rand() ** 0.6; const bright = 0.35 + 0.65 * rand(); const [a, b, c] = [rand() * 9, rand() * 9, 2 + rand() * 4];
    const stray = rand() < 0.16 ? 0.2 : 0.05;
    for (let y = 0; y < height; y++) {
      const v = y / height; if (v > end) break;
      const gather = mix(1, 0.62, v ** 1.5);
      const x = l * each + each * clamp(0.5 + (home - 0.5) * 0.93 * gather + stray * 0.45 * v * sin(v * c + a) + 0.012 * sin(v * 23 + b), 0.03, 0.97);
      const w = thick * step(end, end - 0.12, v) * 0.75 + 0.3;
      for (let q = Math.floor(x - 2); q <= x + 2; q++) {
        const k = clamp(w + 0.5 - abs(q + 0.5 - x)); if (k <= 0 || q < 0 || q >= width) continue;
        const o = y * width + q; const s = bright * (0.75 + 0.25 * sin(v * 9 + a));
        light[o] = mix(light[o], s, k); cover[o] = max(cover[o], k);
      }
    }
  }
  const out = Buffer.alloc(width * height * 4);
  for (let o = 0; o < light.length; o++) {
    for (let k = 0; k < 3; k++) out[o * 4 + k] = clamp(colour[k] * (0.3 + light[o] * 1.15) + shine * light[o] ** 4, 0, 255);
    out[o * 4 + 3] = cover[o] * 255;
  }
  return sharp(out, { raw: { width, height, channels: 4 } }).webp({ quality: 80, alphaQuality: 85, effort: 5 }).toBuffer();
}

/** Lowest height at which hair grows, for a direction round the head (0 is the face). */
export function hairline({ eyeR, top }, turn, y0 = 0) {
  const t = abs(turn); const s = (top[1] - eyeR[1]) / 0.11;
  const front = eyeR[1] + 0.058 * s; const temple = eyeR[1] + 0.024 * s; const ear = eyeR[1] + 0.002 * s; const nape = eyeR[1] - 0.062 * s;
  return y0 + (t < 0.75 ? mix(front, front - 0.004, t / 0.75) : t < 1.25 ? mix(front - 0.004, temple, step(0.75, 1.25, t)) : t < 1.75 ? mix(temple, ear, step(1.25, 1.5, t)) : mix(ear, nape, step(1.75, 2.5, t)));
}
export const centreOf = ({ eyeR, top }) => [0, mix(eyeR[1], top[1], 0.3), eyeR[2] - 0.078 * ((top[1] - eyeR[1]) / 0.11)];
export const onScalp = (J, p, slack = 0) => { const c = centreOf(J); return p[1] > hairline(J, atan2(p[0], p[2] - c[2])) - slack; };

/**
 * style: { length, ribbons, veil 0..1 (hair over the face), bangs?, bun?, part (x of the parting), wild, gravity }
 * Returns a mesh whose texture coordinates address the hair sheet.
 */
export function growHair(head, J, field, style, detail = 1) {
  const { length, ribbons, veil = 0, bangs = false, bun = null, part = 0, wild = 0.12, gravity = 0.62, width = 0.026, lift = 0.004, seed = 5, back = 0 } = style;
  const rand = random(seed);
  const roots = []; const seam = []; const edge = []; let total = 0; const c0 = centreOf(J);
  for (const t of head.tris) {
    const [a, b, c] = t.map(([i]) => head.v[i]);
    const mid = [0, 1, 2].map((k) => (a[k] + b[k] + c[k]) / 3);
    if (!onScalp(J, mid)) continue;
    if (mid[1] - hairline(J, atan2(mid[0], mid[2] - c0[2])) < 0.014) edge.push(mid);
    if (!bun && abs(mid[0] - part) < 0.012 && mid[1] > J.eyeR[1] + 0.03) seam.push([part + (mid[0] - part) * 0.5, mid[1], mid[2]]);
    const area = hypot(...cross(sub(b, a), sub(c, a)));
    // More of it starts near the parting: that is what covers the rest.
    const bias = 1 + 0.9 * bell((mid[0] - part) / 0.035) * step(J.eyeR[1], J.top[1], mid[1]) + (mid[2] > J.eyeR[2] - 0.05 ? 0.5 : 0);
    total += area * bias; roots.push([total, a, b, c]);
  }
  const anywhere = () => { const r = rand() * total; const [, a, b, c] = roots.find(([s]) => s >= r); let [u, w] = [rand(), rand()]; if (u + w > 1) { u = 1 - u; w = 1 - w; } return [0, 1, 2].map((k) => a[k] + (b[k] - a[k]) * u + (c[k] - a[k]) * w); };
  // Of several places the one furthest from other roots: chance alone leaves bald patches.
  const taken = [];
  const pick = () => {
    // The rest of the head is covered from the parting and the hairline, so these need the most.
    const chance = rand(); const list = chance < 0.24 && seam.length ? seam : chance < (bun ? 0.55 : 0.45) && edge.length ? edge : null;
    if (list) { const p = list[Math.floor(rand() * list.length)]; return add(p, [rand() - 0.5, rand() - 0.5, rand() - 0.5], 0.01); }
    let best = null; let far = -1;
    for (let i = 0; i < 14; i++) { const p = anywhere(); let near = 9; for (const q of taken) near = Math.min(near, (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2); if (near > far) { far = near; best = p; } }
    taken.push(best); return best;
  };
  const out = { v: [], n: [], uv: [], tris: [], locks: [] };
  const size = (J.top[1] - J.eyeR[1]) / 0.11;
  const brow = J.eyeR[1] + 0.012 * size;
  const count = Math.round(ribbons * detail);
  for (let i = 0; i < count; i++) {
    let p = pick(); const front = p[2] > J.eyeR[2] - 0.052 * size && p[1] > J.eyeR[1] + 0.02;
    const over = front && !bun && rand() < veil && abs(p[0]) < 0.055 * size; const fringe = bangs && front && abs(p[0]) < 0.062 * size && rand() < 0.86;
    let n = field.gradient(...p);
    const side = p[0] - part >= 0 ? 1 : -1;
    const along = (q, g) => { const f = sub(bun, q); return unit(add(f, g, -dot(f, g))); };
    let flow = bun ? unit(sub(bun, p)) : over || fringe ? [clamp((p[0] - part) * 5, -0.4, 0.4), -0.5, 1] : [side * (1 - 0.6 * back), -0.25, (front ? -0.15 : -0.35) - back];
    let d = unit(add(flow, n, -dot(flow, n) + 0.12));
    const goal = (fringe ? max(0.03, hypot(p[1] - brow, 0.04) + 0.02 * rand()) : bun ? hypot(...sub(bun, p)) * 1.32 : length * (0.72 + 0.32 * rand()));
    const steps = detail < 0.6 ? 6 : clamp(Math.round(goal / 0.032) + 3, 5, 20);
    const stride = goal / steps; const layer = lift + rand() * 0.011 + (over ? 0.002 : 0);
    const w0 = width * (0.7 + 0.6 * rand()) * (detail < 0.6 ? 1.9 : 1) * (fringe || over ? 0.62 : 1); const lock = Math.floor(rand() * LOCKS); const tone = rand() * 50;
    const line = [];
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      let g = field.gradient(...p);
      const dist = field.at(...p);
      if (dist < layer) { p = add(p, g, layer - dist); const into = dot(d, g); if (into < 0) d = unit(add(d, g, -into)); }
      // Where nothing is under it any more, hair hangs like a curtain round the head.
      const hangs = step(0.012, 0.05, dist) * step(J.eyeR[1] + 0.03, J.eyeR[1] - 0.03, p[1]);
      const round = unit([p[0], 0.1, (p[2] - J.eyeR[2] + 0.085 * size) * 0.8]);
      line.push({ p: [...p], n: unit(g.map((x, k) => mix(x, round[k], max(hangs, step(J.head[1], J.neck[1], p[1]) * 0.7)))), d: [...d], t });
      const loose = [noise(p[0] * 19 + tone, p[1] * 9, 3) - 0.5, 0, noise(p[2] * 19 + tone, p[1] * 9, 8) - 0.5];
      const pull = [0, -1, 0];
      if (bun) d = unit(add(along(p, g), loose, wild));
      else {
        d = unit(add(add(d, pull, gravity * (0.55 + 1.1 * t)), loose, wild));
        // Once it has left the skull it falls: nothing carries it further out.
        if (p[1] < J.eyeR[1] + 0.01) d = unit([d[0] * 0.62, d[1], d[2] * 0.62]);
        // It parts round the face, except where it is meant to cover it.
        if (!over && !fringe && p[2] > J.eyeR[2] - 0.035 * size && p[1] < brow + 0.05 * size && p[1] > J.mouth.at[1] - 0.09 * size && abs(p[0]) < 0.066 * size) d = unit(add(d, [(p[0] >= part ? 1 : -1) * 0.95, 0, -0.35]));
      }
      p = add(p, d, stride);
      // It clings to the skull as far as the widest part of it.
      if (bun || p[1] > J.eyeR[1] - 0.005) { const h = field.gradient(...p); const off = field.at(...p) - layer; if (off > 0 && off < 0.08 && h[1] > -0.25) p = add(p, h, -off * 0.85); }
    }
    const base = out.v.length;
    for (const { p: q, n: g, d: e, t } of line) {
      const across = unit(cross(e, g)); const w = w0 * mix(0.75, 1, step(0, 0.2, t)) * mix(1, 0.72, t ** 2) / 2;
      for (const k of [-1, 1]) { out.v.push(add(q, across, k * w)); out.n.push(unit(add(add(g, across, k * 0.45), [0, 0.15, 0]))); out.uv.push([(lock + 0.5 + k * 0.47) / LOCKS, mix(0.02, 0.985, t)]); }
    }
    lockFrom(out, base);
    for (let s = 0; s < steps; s++) { const o = base + s * 2; out.tris.push([o, o + 1, o + 2], [o + 1, o + 3, o + 2]); }
  }
  if (bun) knot(out, bun, 0.034 * size, rand, detail);
  // Both sides are drawn, and the far side is lit inside out: every triangle must face the way its normals do.
  for (const t of out.tris) { const [a, b, c] = t.map((i) => out.v[i]); if (dot(cross(sub(b, a), sub(c, a)), out.n[t[0]]) < 0) t.reverse(); }
  return out;
}

/** Remembers the ribbon that starts at `base` as a lock: middle, half width, and which way is out. */
function lockFrom(out, base) {
  const lock = [];
  for (let i = base; i < out.v.length; i += 2) { const [a, b] = [out.v[i], out.v[i + 1]]; lock.push({ p: a.map((x, k) => (x + b[k]) / 2), across: a.map((x, k) => (b[k] - x) / 2), out: unit(add(out.n[i], out.n[i + 1])) }); }
  out.locks.push(lock);
}
/** The locks as the game reads them (src/engine/render/hair.ts), from which it draws single hairs. */
export function packLocks(locks, weightsAt) {
  const bytes = Buffer.alloc(locks.reduce((s, l) => s + l.length, 0) * 14); let at = 0;
  const small = (x) => clamp(Math.round(x), -127, 127);
  for (const lock of locks) for (const { p, across, out } of lock) {
    p.forEach((x, k) => bytes.writeInt16LE(clamp(Math.round(x * 16384), -32767, 32767), at + k * 2)); across.forEach((x, k) => bytes.writeInt8(small((x / 0.02) * 127), at + 6 + k)); out.forEach((x, k) => bytes.writeInt8(small(x * 127), at + 9 + k));
    const w = weightsAt(p[1]); const head = Math.round(w.head * 255); bytes.writeUInt8(head, at + 12); bytes.writeUInt8(Math.min(255 - head, Math.round(w.neck * 255)), at + 13); at += 14;
  }
  return { counts: locks.map((l) => l.length), data: bytes.toString('base64') };
}

/** A wound knot of hair. */
function knot(out, at, r, rand, detail) {
  for (let i = 0; i < 34 * detail + 8; i++) {
    const axis = unit([rand() - 0.5, rand() - 0.5, 0.35 * (rand() - 0.5)]); const a = unit(cross(axis, [0.3, 0.2, 1])); const b = cross(axis, a); const base = out.v.length; const from = rand() * PI * 2; const lock = Math.floor(rand() * LOCKS); const steps = detail < 0.6 ? 5 : 10;
    for (let s = 0; s <= steps; s++) {
      const t = s / steps; const g = unit(add(a.map((x) => x * Math.cos(from + t * 4)), b, sin(from + t * 4)));
      for (const k of [-1, 1]) { out.v.push(add(add(at, g, r * (0.94 + 0.08 * rand())), axis, k * 0.011)); out.n.push(g); out.uv.push([(lock + 0.5 + k * 0.45) / LOCKS, mix(0.03, 0.6, t)]); }
    }
    lockFrom(out, base);
    for (let s = 0; s < steps; s++) { const o = base + s * 2; out.tris.push([o, o + 1, o + 2], [o + 1, o + 3, o + 2]); }
  }
}
