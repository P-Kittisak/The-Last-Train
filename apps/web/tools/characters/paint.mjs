// What skin, eyes, teeth and cloth look like up close. Every painter receives one texel at a time:
// p (metres), n, c (0..255, starts as the photograph), fine (its detail), open (0 crevice .. 1), h (metres), rough, metal.
import { abs, atan2, bell, clamp, fbm, hypot, max, min, mix, noise, ridge, step, unit } from './math.mjs';
import { centreOf, onScalp } from './hair.mjs';

const lay = (t, colour, k) => { for (let i = 0; i < 3; i++) t.c[i] = mix(t.c[i], colour[i], k); };
const scale = (t, k) => { t.c[0] *= k; t.c[1] *= k; t.c[2] *= k; };
const tone = (t, [r, g, b]) => { t.c[0] *= r; t.c[1] *= g; t.c[2] *= b; };

/** Runs of something wet, falling from y0 inside |x - x0| < half. */
export function runs(p, x0, half, y0, length, seed, thin = 260) {
  const fall = (y0 - p[1]) / length; if (fall < 0 || fall > 1.2) return 0;
  const wander = p[0] + 0.004 * (noise(p[0] * 40, p[1] * 60, seed) - 0.5) - x0;
  const reach = noise((wander + 5) * thin, seed, 1.5); const gate = step(half, half * 0.55, abs(wander));
  return gate * step(0.36 + 0.5 * fall, 0.52 + 0.5 * fall, reach) * step(1.2, 0.8, fall / (0.35 + reach));
}
/** Blood: dark where thick, and still wet. */
export function bleed(t, k, old = 0.3) {
  if (k <= 0) return;
  const thick = 0.55 + 0.45 * noise(t.p[0] * 420, t.p[1] * 420, t.p[2] * 420);
  lay(t, [mix(96, 44, old) * thick, mix(6, 14, old) * thick, mix(5, 10, old) * thick], clamp(k));
  t.h += 0.00035 * k; t.rough = mix(t.rough, mix(0.16, 0.5, old), clamp(k));
}

/**
 * look: { tint, drain (loss of colour), veins, blotch, socket, socketColour, lips, relief, dirt, scalp, tears, tearColour, gore, stockings, cracks, extra(t, face) }
 */
export function skin(J, look) {
  const s = J.unit; const [ex, ey, ez] = J.eyeR; const [, my, mz] = J.mouth.at; const c0 = centreOf(J);
  const { tint = [1, 1, 1], drain = 0, veins = 0, blotch = 0, socket = 0, socketColour = [30, 14, 18], lips = 0, relief = 1, dirt = 0, scalp = [20, 16, 15], tears = 0, tearColour = 'blood', gore = 0, cracks = 0, shine = 0.5, extra } = look;
  return (t) => {
    const [x, y, z] = t.p; const ax = abs(x);
    const grey = t.c[0] * 0.35 + t.c[1] * 0.45 + t.c[2] * 0.2;
    for (let i = 0; i < 3; i++) t.c[i] = mix(t.c[i], grey, drain);
    tone(t, tint);
    // Pores and wrinkles come from the photograph, and a finer grain that it is too coarse to hold.
    const pore = noise(x * 1500, y * 1500, z * 1500) * 0.6 + noise(x * 3100, y * 3100, z * 3100) * 0.4;
    t.h += t.fine * 0.000011 * relief + (pore - 0.5) * 0.00011 * relief;
    scale(t, 0.94 + 0.12 * pore);
    for (let i = 0; i < 3; i++) t.c[i] += t.fine * 0.35 * relief;
    const large = fbm(x * 26, y * 26, z * 26);
    t.rough = shine + 0.16 * (pore - 0.5) + 0.12 * (large - 0.5);
    if (blotch) {
      const pool = step(0.5, 0.72, fbm(x * 17 + 4, y * 17, z * 17)); lay(t, [92, 70, 92], pool * 0.5 * blotch);
      lay(t, [104, 108, 78], step(0.52, 0.75, fbm(x * 21, y * 21 + 9, z * 21)) * 0.4 * blotch);
    }
    if (veins) {
      const w = 0.35 * (fbm(x * 30, y * 30, z * 30, 3) - 0.5);
      const net = max(ridge(x * 34 + w * 3, y * 26 + w * 3, z * 34, 22), 0.75 * ridge(x * 74 + w * 4, y * 60 - w * 4, z * 74 + 3, 18)) * step(0.4, 0.62, fbm(x * 12 + 7, y * 12, z * 12));
      lay(t, [62, 48, 84], clamp(net * 0.75 * veins)); t.h += net * 0.00022 * veins;
    }
    if (cracks) {
      const w = 0.5 * fbm(x * 60, y * 60, z * 60, 3); const crack = ridge(x * 62 + w * 2, y * 62 + w, z * 62, 46) * step(0.45, 0.6, fbm(x * 15, y * 15 + 3, z * 15));
      lay(t, [48, 22, 20], clamp(crack * 1.4 * cracks)); t.h -= crack * 0.0007 * cracks;
    }
    const facing = step(ez - 0.055 * s, ez - 0.02 * s, z);
    if (facing > 0) {
      const [dx, dy] = [(ax - ex) / s, (y - ey) / s];
      if (socket) {
        const ragged = 0.18 * (fbm(x * 110, y * 110, 5, 3) - 0.5);
        const deep = bell(hypot(dx / 0.0225, (dy + 0.002) / 0.0175) + ragged); const bag = 0.55 * bell(hypot((dx + 0.003) / 0.025, (dy + 0.019) / 0.009) + ragged);
        lay(t, socketColour, clamp((deep * 1.05 + bag * 0.7) * socket * facing));
      }
      // Lid margins are thin, red and wet.
      const rim = bell((hypot(dx / 0.0155, dy / 0.0085) - 1) / 0.28) * facing;
      lay(t, [104, 30, 32], rim * 0.45 * min(1, socket + 0.25)); t.rough = mix(t.rough, 0.25, rim * 0.7);
      const [lx, ly] = [ax / (J.mouth.half * 1.02), (y - my) / (0.0125 * s)];
      const lip = step(1.25, 0.75, hypot(lx, ly)) * step(mz - 0.03 * s, mz - 0.012 * s, z);
      if (lips) {
        lay(t, [58, 26, 32], lip * 0.8 * lips); const split = ridge(x * 520, y * 40, 2, 7) * lip; lay(t, [40, 8, 10], split * 0.75 * lips); t.h -= split * 0.0004 * lips;
      }
      if (tears) {
        const run = max(runs([ax, y, z], ex - 0.002 * s, 0.0125 * s, ey - 0.006 * s, tears * s, x > 0 ? 3 : 8), runs([ax, y, z], ex - 0.011 * s, 0.005 * s, ey - 0.004 * s, tears * 0.8 * s, x > 0 ? 5 : 13)) * facing;
        if (tearColour === 'blood') bleed(t, run * 0.95, 0.25); else { lay(t, [12, 9, 11], run * 0.92); t.rough = mix(t.rough, 0.2, run); t.h += run * 0.0003; }
      }
      if (gore) {
        const from = max(runs(t.p, 0, J.mouth.half * 1.15, my + 0.002, gore * s, 21, 210), bell(hypot(lx / 1.15, ly / 1.6) * 1.1) * step(0.42, 0.62, fbm(x * 150, y * 150, z * 150, 3)));
        bleed(t, from * 0.95 * step(mz - 0.05 * s, mz - 0.02 * s, z), 0.2);
      }
    }
    if (y > J.head[1] - 0.05 && onScalp(J, t.p, 0.016 * s)) {
      // Single hairs reach below the hairline by different lengths.
      const turn = atan2(x, z - c0[2]); const strand = noise(turn * 190, y * 26, 4); const ragged = (noise(turn * 9, 2, 7) - 0.5) * 0.014 + (noise(turn * 130, y * 9, 9) - 0.5) * 0.017;
      const k = (onScalp(J, t.p, ragged * s) ? 0.55 : 0) + (onScalp(J, t.p, (ragged - 0.004) * s) ? 0.4 : 0);
      lay(t, scalp.map((v) => v * (0.6 + 0.8 * strand)), k); t.h += strand * 0.0003; t.rough = mix(t.rough, 0.5, k);
    }
    if (dirt) {
      const grime = step(0.46, 0.74, fbm(x * 38, y * 38, z * 38 + 5)) * dirt; lay(t, [34, 26, 20], grime * 0.62); t.rough = mix(t.rough, 0.85, grime * 0.5);
    }
    extra?.(t, { ax, s });
    // Light gets into flesh, so its crevices turn red before they turn black.
    const shut = 1 - t.open; t.c[0] *= 1 - 0.55 * shut; t.c[1] *= 1 - 0.8 * shut; t.c[2] *= 1 - 0.78 * shut;
  };
}

/** Nails, knuckles and what is under them. */
export const nails = (t, colour = [58, 44, 40]) => { lay(t, colour, 0.6); t.rough = 0.3; };

/** kind: living, milky, black or ember */
export function eye(centre, kind, gaze = [0, 0, 1]) {
  const g = unit(gaze);
  return (t) => {
    const d = unit([t.p[0] - centre[0], t.p[1] - centre[1], t.p[2] - centre[2]]);
    const cosine = clamp(d[0] * g[0] + d[1] * g[1] + d[2] * g[2], -1, 1); const a = Math.acos(cosine); const round = atan2(d[1] - g[1] * cosine, d[0] - g[0] * cosine);
    t.rough = 0.07;
    const iris = { living: 0.5, milky: 0.4, black: 0, ember: 0.34 }[kind]; const pupil = { living: 0.2, milky: 0.055, black: 0, ember: 0.13 }[kind];
    const wire = max(ridge(round * 5.2 + noise(a * 6, round * 2, 1) * 1.6, a * 2.6, 3, 16), 0.7 * ridge(round * 11 + noise(a * 9, round * 3, 4) * 2, a * 5, 9, 14));
    if (kind === 'black') { t.c[0] = 7; t.c[1] = 5; t.c[2] = 7; lay(t, [58, 8, 10], 0.5 * wire * step(0.9, 1.35, a)); return; }
    if (kind === 'ember') { const glow = step(iris, pupil * 0.6, a); t.c[0] = 5 + 250 * glow; t.c[1] = 4 + 226 * glow ** 1.3; t.c[2] = 4 + 180 * glow ** 1.8; return; }
    t.c[0] = 206; t.c[1] = 197; t.c[2] = 184;
    lay(t, kind === 'milky' ? [150, 62, 54] : [178, 120, 108], step(0.55, 1.35, a) * 0.5);
    lay(t, [148, 18, 16], clamp(wire * step(iris * 0.95, 1.0, a) * (kind === 'milky' ? 1.15 : 0.5)));
    if (a < iris) {
      const fibre = noise(round * 22, a * 7, 2) * 0.55 + noise(round * 55, a * 12, 5) * 0.45;
      const colour = kind === 'milky' ? [176, 180, 178] : [52, 32, 20]; const k = step(iris, iris * 0.93, a);
      lay(t, colour.map((v) => v * (0.62 + 0.65 * fibre)), k); lay(t, kind === 'milky' ? [96, 104, 108] : [12, 8, 7], 0.8 * bell((a - iris) / 0.06));
    }
    lay(t, [6, 5, 6], step(pupil * 1.12, pupil * 0.88, a));
    scale(t, mix(1, 0.62 + 0.38 * t.open, 0.8));
  };
}

export function teeth({ stain = 0.6, blood = 0 } = {}) {
  return (t) => {
    const gum = clamp((t.c[0] - t.c[1]) / 60 - 0.25); const [x, y, z] = t.p;
    if (gum < 0.5) {
      const rot = step(0.4, 0.75, fbm(x * 240, y * 240, z * 240, 3));
      tone(t, [mix(0.95, 0.78, stain), mix(0.92, 0.62, stain), mix(0.86, 0.34, stain)]); lay(t, [52, 33, 16], rot * stain * 0.75); t.rough = 0.2;
    } else { tone(t, [0.62, 0.34, 0.36]); t.rough = 0.16; }
    if (blood) bleed(t, blood * step(0.45, 0.6, noise(x * 330, y * 170, z * 330) + gum * 0.15), 0.15);
    const back = 0.35 + 0.65 * t.open; scale(t, back);
  };
}

/** look: { tint, drain, weave, dirt, hem ([y, height] of the mud), stains: [[x, y, z, radius, old]], pattern(t), tatter } */
export function cloth({ tint = [1, 1, 1], drain = 0, weave = 0.00012, thread = 900, dirt = 0.4, hem, stains = [], pattern, rough = 0.88, spatter = 0 } = {}) {
  return (t) => {
    const [x, y, z] = t.p;
    const grey = (t.c[0] + t.c[1] + t.c[2]) / 3; for (let i = 0; i < 3; i++) t.c[i] = mix(t.c[i], grey, drain);
    tone(t, tint); pattern?.(t);
    const warp = Math.sin((x + z * 0.6) * thread * 6) * Math.sin(y * thread * 6); const fuzz = noise(x * 700, y * 700, z * 700);
    t.h += warp * weave + (fuzz - 0.5) * weave; scale(t, 0.9 + 0.2 * fuzz + 0.05 * warp);
    // Soft creases the pattern makers did not sew.
    const fold = fbm(x * 9 + 3, y * 5, z * 9, 3); t.h += (ridge(x * 13 + fold * 2, y * 6 + fold * 3, z * 13, 3) - 0.5) * 0.0016;
    t.rough = rough + 0.1 * (fuzz - 0.5);
    const worn = fbm(x * 14, y * 14, z * 14 + 20); scale(t, 1 - dirt * 0.45 * step(0.42, 0.75, worn)); lay(t, [46, 38, 28], dirt * 0.5 * step(0.5, 0.8, fbm(x * 25, y * 11, z * 25 + 4)));
    if (hem) lay(t, [24, 19, 14], 0.85 * step(hem[0] + hem[1], hem[0], y + 0.12 * hem[1] * (worn - 0.5) * 8));
    for (const [sx, sy, sz, r, old = 0.6] of stains) {
      const edge = hypot(x - sx, (y - sy) * 0.7, z - sz) / r + 0.9 * (fbm(x * 34, y * 26, z * 34, 4) - 0.5);
      const k = max(step(1, 0.82, edge), 0.9 * step(0, 0.02, sy - y) * runs([x, y, z], sx, r * 0.8, sy, r * 3.2, sx * 40 + 7, 120) * step(1.6, 1, abs(z - sz) / r));
      if (k > 0) { const soak = 0.6 + 0.4 * step(0.6, 1, edge); lay(t, [mix(92, 50, old) * soak, mix(8, 15, old) * soak, mix(7, 10, old) * soak], k * 0.93); t.rough = mix(t.rough, mix(0.8, 0.94, old), k); }
    }
    if (spatter) { const d = noise(x * 95, y * 95, z * 95); lay(t, [52, 9, 8], spatter * step(0.8, 0.86, d)); }
    scale(t, 0.42 + 0.58 * t.open);
  };
}
export const leather = ({ tint = [0.5, 0.5, 0.5], dirt = 0.5 } = {}) => (t) => {
  tone(t, tint); const [x, y, z] = t.p; t.rough = 0.38 + 0.25 * fbm(x * 60, y * 60, z * 60); lay(t, [60, 50, 38], dirt * step(0.5, 0.8, fbm(x * 40, y * 40, z * 40 + 2)) * 0.6); t.rough = mix(t.rough, 0.85, dirt * 0.4); scale(t, 0.45 + 0.55 * t.open);
};
export { lay, scale as shade, tone };
