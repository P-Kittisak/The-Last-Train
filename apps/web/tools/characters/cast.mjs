// Who is on the train.
import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { normalsOf } from './atlas.mjs';
import { fitted, shapePerson, skinPart, SOURCES } from './human.mjs';
import { abs, atan2, clamp, fbm, mix, noise, sin, step } from './math.mjs';
import { cloth, eye, lay, leather, nails, skin, teeth } from './paint.mjs';
import { cap, frontOf, sore, stitches } from './props.mjs';

const src = (file) => { const f = path.join(SOURCES, file); if (!existsSync(f)) throw new Error(`Missing ${f}`); return f; };
const EYE = 'expression/units/asian/eye-#';
const MOUTH = 'expression/units/asian/mouth';

const SUIT = 'suits01/clothes/toigo_male_double-breasted_suit';
const TIE = 'suits01/clothes/toigo_male_suit_tie_and_jacket';
const LADY = 'suits01/clothes/toigo_female_suit';
const KIMONO = 'dress01/clothes/mindfront_kimono';
const SKIRT = 'skirts01/clothes/toigo_long_full_skirt';
const SWEATER = 'shirts01/clothes/toigo_fisherman_sweater';
const GLOVES = 'gloves01/clothes/toigo_gloves_short';
const BOOTS = 'shoes01/clothes/toigo_ankle_boots_male';
const SWEATER_MAP = readdirSync(path.join(SOURCES, SWEATER)).find((f) => /^(?!.*(spec|norm|bump)).*\.png$/i.test(f));
const maps = (dir, colour, rest = {}) => ({ colour: src(`${dir}/${colour}`), ...rest });

/** Puts skin, eyes and teeth together with what is worn. */
function person({ shape, worn, skinFile, look, legs, hands, feet, chest, covered, eyes, bite, claws, extra, hair, ...rest }) {
  const body = shapePerson(shape); const { joints: J } = body;
  J.unit = (J.top[1] - J.eyeR[1]) / 0.11;
  const clothes = worn.map(({ dir, source, paint, pieces, keep, density = 620, swell = 0.0015, ...o }) => ({ ...puffed(fitted(body, dir, { keep: pieces }), swell), source: source ?? undefined, paint: paint(J), density, ...o, keep: keep ?? [0.6, 0.07] }));
  const hidden = new Set(clothes.flatMap((c) => (c.covers === false ? [] : [...c.hidden])));
  const mid = (f) => [0, 1, 2].map((k) => f.reduce((s, p) => s + p[k], 0) / f.length);
  const chin = J.mouth.at[1] - 0.052 * J.unit;
  /** Skin that clothes cover is not made at all. covered: height of the hem. */
  const zone = (f) => {
    const [x, y, z] = mid(f);
    if (covered && abs(x) < abs(J.handR[0]) - 0.025 && y > covered && y < J.neck[1] - 0.012) return 'none';
    if (abs(x) > abs(J.foreR[0])) return 'hands';
    if (y < J.hips[1]) return y < J.footR[1] + 0.05 ? 'feet' : 'legs';
    return y > chin - 0.012 && y < J.eyeR[1] + 0.075 * J.unit && abs(atan2(x, z - J.eyeR[2] + 0.085 * J.unit)) < 1.15 ? 'face' : 'rest';
  };
  const source = { colour: src(skinFile), relief: 5 }; const head = skinPart(body, new Set(), (f) => mid(f)[1] > J.neck[1]);
  const more = extra?.({ J, body, head }) ?? {};
  const base = skin(J, { ...look, extra: more.skin ?? look.extra });
  const parts = [
    { ...skinPart(body, hidden, (f) => zone(f) === 'face'), source, density: 3500, paint: base, keep: [1, 0.09] },
    { ...skinPart(body, hidden, (f) => zone(f) === 'rest'), source, density: 1000, paint: chest ? chest(base, J) : base, keep: [0.6, 0.06] },
    { ...skinPart(body, hidden, (f) => zone(f) === 'hands'), source, density: 1500, paint: hands ? hands(base, J) : base, keep: [0.7, 0.05] },
    { ...skinPart(body, hidden, (f) => zone(f) === 'legs'), source, density: 700, paint: legs ? legs(base, J) : base, keep: [0.6, 0.08] },
    { ...skinPart(body, hidden, (f) => zone(f) === 'feet'), source, density: 900, paint: feet ? feet(base, J) : base, keep: [0.6, 0.05] },
    ...clothes, ...(more.parts ?? []),
  ].filter((p) => p.tris.length);
  if (eyes) {
    const ball = fitted(body, 'system/eyes/high-poly'); const { size = 1, out = 0, kind, look: gaze = [0, 0, 1], glow = false } = eyes;
    // The outer shell carries the bulge of the cornea; the inner one is never seen.
    for (const [s, joint] of [[1, J.eyeR], [-1, J.eyeL]]) {
      const shell = ball.tris.filter((t) => t.every(([i]) => ball.v[i][0] * s > 0)); const reach = new Map(); for (const t of shell) for (const [i] of t) reach.set(i, Math.hypot(...ball.v[i].map((x, k) => x - joint[k])));
      const outer = outerShell(shell, reach);
      const v = ball.v.map((p, i) => (reach.has(i) ? [0, 1, 2].map((k) => joint[k] + (p[k] - joint[k]) * size + (k === 2 ? out * J.unit : 0)) : p));
      parts.push({ v, vt: ball.vt.map(([a, b]) => [a + (s > 0 ? 0 : 2), b]), tris: outer, bone: 'head', density: 3600, glow, paint: eye([joint[0], joint[1], joint[2] + out * J.unit], kind, gaze.length === 3 ? [gaze[0] * s, gaze[1], gaze[2]] : gaze), keep: [1, 0.12], thin: true });
    }
  }
  if (bite) parts.push({ ...fitted(body, 'system/teeth/teeth_base'), source: { colour: src('system/teeth/teeth_base/teeth.png'), relief: 4 }, density: 2300, paint: teeth(bite), keep: [0.4, 0], thin: true });
  if (claws) parts.push({ ...fitted(body, claws), density: 1500, paint: (t) => { t.c[0] = 120; t.c[1] = 104; t.c[2] = 88; nails(t, [70, 54, 44]); lay(t, [30, 10, 9], 0.6 * step(0.4, 0.7, noise(t.p[0] * 300, t.p[1] * 300, t.p[2] * 300))); }, keep: [0.6, 0.1] });
  for (const p of parts) p.weights ??= [];
  return { J, parts, head, hair: typeof hair === 'function' ? hair(J) : hair, ...rest };
}
/** Cloth a little further out, so that no skin shows through. */
function puffed(part, by) { const n = normalsOf(part); return { ...part, v: part.v.map((p, i) => (n[i] ? p.map((x, k) => x + n[i][k] * by) : p)) }; }
/** Of two nested balls, the larger. */
function outerShell(tris, reach) {
  const root = new Map(); const find = (a) => { while (root.get(a) !== a) a = root.get(a); return a; };
  for (const t of tris) { for (const [a] of t) if (!root.has(a)) root.set(a, a); for (const [a] of t) root.set(find(a), find(t[0][0])); }
  const size = new Map(); for (const i of root.keys()) { const r = find(i); const s = size.get(r) ?? [0, 0]; s[0] += reach.get(i); s[1]++; size.set(r, s); }
  const best = [...size].sort((a, b) => b[1][0] / b[1][1] - a[1][0] / a[1][1])[0][0];
  return tris.filter((t) => find(t[0][0]) === best);
}

const nylons = (colour, thick = 0.8) => (base) => (t) => { base(t); lay(t, colour, thick * (0.85 + 0.3 * noise(t.p[0] * 300, t.p[1] * 60, t.p[2] * 300))); t.h = Math.sin(t.p[1] * 9000) * 0.00002; t.rough = 0.5; };
const socks = (top, colour) => (base, J) => (t) => { base(t); const k = step(top + 0.004, top - 0.004, t.p[1]); lay(t, colour.map((c) => c * (0.7 + 0.3 * t.open) * (0.85 + 0.2 * noise(t.p[0] * 500, t.p[1] * 500, t.p[2] * 500))), k); if (k > 0.5) { t.h = Math.sin(atan2(t.p[0] - Math.sign(t.p[0]) * J.shinR[0], t.p[2] - J.shinR[2]) * 60) * 0.0003; t.rough = 0.95; } };
const DARK_HAIR = { colour: [17, 14, 14], shine: 30 };
/** What is worn under a robe. */
const lining = (colour, options) => (base, J) => { const c = cloth(options); return (t) => { const edge = J.neck[1] + 0.012 - 0.055 * step(0.075, 0.0, abs(t.p[0])) * step(0, 0.05, t.p[2]); if (t.p[1] > edge) base(t); else { t.c = [...colour]; c(t); if (edge - t.p[1] < 0.004) { t.h += 0.001; t.c = t.c.map((v) => v * 0.8); } } }; };
/** A small woven pattern: hemp leaves, or stripes. */
const stripes = (dark, pale, every) => (t) => { const [x, y, z] = t.p; const a = atan2(x, z) * 7; const line = step(0.72, 0.9, sin(a * every)); const fleck = step(0.7, 0.8, noise(x * 160, y * 60, z * 160)); t.c = lerp3(dark, pale, clamp(line * 0.75 + fleck * 0.2)); };
const lerp3 = (a, b, k) => a.map((v, i) => mix(v, b[i], k));
const tall = (centre, box) => box[1][1] - box[0][1] > 0.3;

/** Modelled down to the stitches: a few hundredths of it is plenty. */
const plainShoes = (tint) => ({ dir: 'shoes01/clothes/toigo_flats', density: 480, keep: [0.035, 0.0025], paint: () => (t) => { t.c = [60, 58, 56]; leather({ tint })(t); } });
const strapShoes = { dir: 'shoes01/clothes/toigo_mj_cloth_shoes', density: 520, paint: () => (t) => { t.c = [50, 42, 40]; leather({ tint: [0.42, 0.36, 0.36] })(t); } };
const lady = (options, o = {}) => ({ dir: LADY, source: maps(LADY, 'MHSuitsFem-diff.png', { bump: src(`${LADY}/MHSuitsFem-bump.png`) }), skirt: true, keep: [0.3, 0.05], paint: (J) => { const { shirt = [150, 142, 130], ...rest } = options(J); const c = cloth(rest); return (t) => { const pale = step(120, 165, t.c[1]); if (pale > 0) t.c = lerp3(t.c, shirt.map((v, i) => v / (rest.tint?.[i] ?? 1) * (0.5 + t.c[1] / 400)), pale); c(t); }; }, ...o });
const pleats = (options) => ({ dir: SKIRT, swell: 0.003, skirt: true, keep: [0.8, 0.12], density: 520, paint: (J) => { const c = cloth(options(J)); return (t) => { t.c = [128, 128, 128]; c(t); }; } });
const knit = (options) => ({ dir: SWEATER, swell: 0.006, source: { colour: src(`${SWEATER}/${SWEATER_MAP}`), relief: 6 }, keep: [0.8, 0.12], density: 760, paint: (J) => { const c = cloth(options(J)); return (t) => { const rib = t.fine; t.c = [128, 128, 128]; t.h += rib * 0.00003; c(t); }; } });
const robe = (options, colours) => ({ dir: KIMONO, source: { normal: src(`${KIMONO}/F_Kimono_NRM.png`), strength: 0.9 }, skirt: true, sleeves: true, keep: [0.9, 0.12], density: 620, paint: (J) => { const c = cloth(options(J)); return (t) => { colours(t, J); c(t); }; } });

export const CHARACTERS = {
  conductor: () => person({
    sheet: 2048, jaw: { rest: 0.05, scream: 0.3 }, bulk: 0.17,
    shape: {
      sex: 'male', age: { old: 0.55, young: 0.45 }, build: 'averagemuscle-minweight', height: 1.9, curl: 0.35,
      face: { 'cheek/*-cheek-bones-incr': 0.9, 'cheek/*-cheek-inner-decr': 1, 'cheek/*-cheek-volume-decr': 1, 'head/head-age-incr': 0.6, 'eyes/*-eye-push1-in': 0.6, 'eyes/*-eye-push2-in': 0.6, [`${EYE}-opened-up`]: 0.9, 'mouth/mouth-scale-horiz-incr': 1, [`${MOUTH}-corner-puller`]: 1.25, [`${MOUTH}-upward-retraction`]: 0.7, [`${MOUTH}-depression-retraction`]: 0.5, [`${MOUTH}-part-later`]: 1, 'neck/neck-scale-horiz-decr': 0.5 },
    },
    skinFile: 'system/skins/old_asian_male/old_lightskinned_male_diffuse2.png',
    look: { tint: [0.66, 0.68, 0.66], drain: 0.62, veins: 0.9, blotch: 0.9, socket: 1.25, socketColour: [9, 5, 7], lips: 0.9, relief: 2.6, dirt: 0.7, cracks: 0.7, tears: 0.06, tearColour: 'black', gore: 0.03, scalp: [26, 24, 24] },
    eyes: { kind: 'ember', glow: true, size: 0.96, out: -0.004 }, bite: { stain: 1, blood: 0.5 },
    worn: [
      { dir: SUIT, source: maps(SUIT, 'DB-suit.png', { normal: src(`${SUIT}/DB-suit-norm.png`), strength: 0.8 }), density: 640, paint: (J) => {
        const c = cloth({ tint: [0.36, 0.38, 0.5], drain: 0.35, dirt: 0.7, hem: [0.03, 0.22], stains: [[0.05, J.chest[1] + 0.1, 0.15, 0.05, 0.9], [-0.1, J.hips[1] - 0.2, 0.12, 0.06, 1]] });
        return (t) => {
          const pale = step(150, 190, t.c[1]); const button = t.u > 0.81 && t.v > 0.8;
          if (button) t.c = [170, 128, 60];
          c(t);
          if (button) { t.c = [t.c[0] * 2.4, t.c[1] * 2.2, t.c[2] * 1.3]; t.metal = 0.9; t.rough = 0.36; } else lay(t, [t.c[0] * 1.6, t.c[1] * 1.4, t.c[2] * 1.1], pale * 0.8);
        };
      } },
      { dir: GLOVES, density: 1100, keep: [0.8, 0.08], paint: (J) => { const c = cloth({ dirt: 0.8, spatter: 0.5, stains: [[J.tipR[0], J.tipR[1] + 0.02, J.tipR[2], 0.07, 0.4], [J.tipL[0], J.tipL[1] + 0.03, J.tipL[2], 0.05, 0.7]] }); return (t) => { t.c = [190, 187, 178]; c(t); }; } },
      { dir: BOOTS, source: maps(BOOTS, 'BootsAnkleM.png', { normal: src(`${BOOTS}/BootsAnkle-norm.png`) }), density: 520, paint: () => leather({ tint: [0.2, 0.19, 0.2] }) },
    ],
    extra: ({ J, head }) => ({ parts: cap(head, J) }),
  }),

  /** Screams without a sound until it is too late. */
  sleeper: () => person({
    sheet: 2048, jaw: { rest: 0.14, scream: 0.66 },
    shape: { sex: 'female', age: { young: 0.75, old: 0.25 }, build: 'averagemuscle-minweight', height: 1.62, curl: 0.5, face: { 'cheek/*-cheek-inner-decr': 1, 'cheek/*-cheek-volume-decr': 0.9, 'eyes/*-eye-scale-incr': 0.8, [`${EYE}-opened-up`]: 1.35, 'expression/units/asian/eyebrows-#-inner-up': 1, [`${MOUTH}-open`]: 0.35, 'chin/chin-height-incr': 0.4 } },
    skinFile: 'system/skins/middleage_asian_female/middleage_lightskinned_female_diffuse2.png',
    look: { tint: [0.76, 0.77, 0.74], drain: 0.72, veins: 1, blotch: 0.9, socket: 0.95, socketColour: [52, 22, 30], lips: 0.8, relief: 2, dirt: 0.4, tears: 0.085, gore: 0.07 },
    eyes: { kind: 'milky', size: 1.06, out: 0.0025 }, bite: { stain: 0.8, blood: 0.8 }, claws: 'bodyparts04/clothes/mindfront_nails_01_short',
    legs: nylons([26, 20, 22]), feet: nylons([26, 20, 22]),
    worn: [lady((J) => ({ tint: [0.62, 0.47, 0.42], drain: 0.4, dirt: 0.8, spatter: 0.5, stains: [[0.01, J.neck[1] - 0.02, 0.1, 0.085, 0.45], [-0.09, J.chest[1] - 0.02, 0.14, 0.05, 0.7], [0.12, J.hips[1] - 0.12, 0.12, 0.05, 0.9]] })), plainShoes([0.4, 0.36, 0.36])],
    hair: { sheet: DARK_HAIR, styles: [{ length: 0.5, ribbons: 420, veil: 0.06, wild: 0.16, width: 0.02, seed: 11 }] },
  }),

  /** Eyes and mouth sewn shut, in the white that the dead are dressed in. */
  faceless: () => person({
    sheet: 2048, jaw: { rest: 0, scream: 0.05 }, bulk: 0.16,
    shape: { sex: 'female', age: { young: 0.85, old: 0.15 }, build: 'averagemuscle-minweight', height: 1.76, curl: 0.75, face: { 'cheek/*-cheek-inner-decr': 1, 'cheek/*-cheek-bones-incr': 0.7, 'cheek/*-cheek-volume-decr': 0.8, [`${EYE}-closure`]: 1, 'eyes/*-eye-push1-in': 0.5, 'eyes/*-eye-push2-in': 0.5, 'mouth/mouth-scale-horiz-incr': 1, 'neck/neck-scale-vert-incr': 0.6, 'neck/neck-scale-horiz-decr': 0.6 } },
    skinFile: 'system/skins/young_asian_female/young_lightskinned_female_diffuse3.png',
    look: { tint: [0.8, 0.8, 0.79], drain: 0.85, veins: 1.2, blotch: 0.6, socket: 0.8, socketColour: [66, 34, 44], lips: 0.95, relief: 2, dirt: 0.45, tears: 0.05, cracks: 0.35 },
    hands: (base, J) => (t) => { base(t); lay(t, [30, 24, 24], 0.75 * step(0.1, 0.0, Math.hypot(...t.p.map((v, i) => v - (t.p[0] > 0 ? J.tipR : J.tipL)[i])))); },
    feet: (base) => (t) => { base(t); lay(t, [28, 21, 16], 0.7 * step(0.05, 0.0, t.p[1] + 0.05 * (fbm(t.p[0] * 30, 0, t.p[2] * 30) - 0.5))); },
    chest: lining([168, 162, 150], { dirt: 0.7, stains: [] }), claws: 'bodyparts04/clothes/mindfront_nails_03_long',
    worn: [robe((J) => ({ drain: 0, dirt: 0.75, hem: [0.02, 0.35], stains: [[0.0, J.neck[1] - 0.1, 0.12, 0.045, 0.85], [J.handR[0], J.handR[1], J.handR[2], 0.07, 0.8], [0.09, J.hips[1] - 0.2, 0.15, 0.06, 1]] }), (t) => { t.c = [176, 170, 154]; })],
    extra: ({ J, head }) => {
      const front = frontOf(head); const s = J.unit; const [, my] = J.mouth.at; const w = J.mouth.half * 1.02; const pairs = [];
      for (let i = 0; i <= 11; i++) { const x = mix(-w, w, i / 11); const h = 0.0095 * s * (1 - 0.45 * (abs(x) / w) ** 2) + 0.0015 * sin(i * 5); const lean = 0.0022 * sin(i * 3.1); pairs.push([[x + lean, my + h], [x - lean, my - h]]); if (i % 3 === 1) pairs.push([[x - 0.0035, my + h * 0.8], [x + 0.0045, my - h * 0.9]]); }
      for (const e of [J.eyeR, J.eyeL]) for (let i = 0; i <= 6; i++) { const x = e[0] + mix(-0.0135, 0.0135, i / 6) * s; const low = e[1] - 0.0055 * s; pairs.push([[x + 0.001 * sin(i * 4), low + 0.0085 * s], [x - 0.001 * sin(i * 4), low - 0.0065 * s]]); }
      const { part, holes } = stitches(pairs, front, 0.00075 * s);
      return { parts: [part], skin: sore(holes, s) };
    },
    hair: { sheet: DARK_HAIR, styles: [{ length: 0.86, ribbons: 520, veil: 0.075, wild: 0.12, width: 0.021, seed: 21 }] },
  }),

  /** What wears the lost girl. */
  lostchild: () => person({
    sheet: 2048, jaw: { rest: 0.08, scream: 0.6 }, bulk: 0.16,
    shape: { sex: 'female', age: { child: 0.9, old: 0.1 }, build: 'averagemuscle-minweight', height: 1.2, curl: 0.5, face: { 'cheek/*-cheek-inner-decr': 1, 'eyes/*-eye-scale-incr': 1, [`${EYE}-opened-up`]: 1.2, 'mouth/mouth-scale-horiz-incr': 1.4, [`${MOUTH}-corner-puller`]: 1.5, [`${MOUTH}-part-later`]: 1, [`${MOUTH}-upward-retraction`]: 0.7 } },
    skinFile: 'system/skins/young_asian_female/young_lightskinned_female_diffuse3.png',
    look: { tint: [0.74, 0.76, 0.76], drain: 0.8, veins: 1.2, blotch: 0.8, socket: 1.15, socketColour: [20, 9, 14], lips: 0.9, relief: 2, dirt: 0.8, tears: 0.09, tearColour: 'black', gore: 0.05, cracks: 0.3 },
    eyes: { kind: 'black', size: 1.05, out: 0.0015 }, bite: { stain: 0.9, blood: 0.5 },
    covered: 0.36, legs: socks(0.26, [120, 112, 98]), feet: socks(0.26, [120, 112, 98]),
    worn: [knit((J) => ({ tint: [0.78, 0.12, 0.1], dirt: 0.95, stains: [[0, J.neck[1] - 0.05, 0.08, 0.06, 0.35], [0.08, J.spine[1], 0.1, 0.05, 0.6]] })), pleats(() => ({ tint: [0.3, 0.27, 0.27], dirt: 1, hem: [0.3, 0.16] })), strapShoes],
    hair: { sheet: DARK_HAIR, styles: [{ length: 0.3, ribbons: 340, veil: 0, bangs: true, wild: 0.2, width: 0.016, seed: 31 }] },
  }),

  salaryman: () => person({
    shape: { sex: 'male', age: { young: 0.6, old: 0.4 }, height: 1.72, curl: 0.4, face: { [`${EYE}-closure`]: 0.42, [`${MOUTH}-depression`]: 0.3, 'cheek/*-cheek-volume-decr': 0.5 } }, bulk: 0.17, near: 0.42,
    skinFile: 'system/skins/middleage_asian_male/middleage_lightskinned_male_diffuse2.png',
    look: { tint: [0.74, 0.74, 0.72], drain: 0.55, veins: 0.4, blotch: 0.5, socket: 0.62, socketColour: [44, 30, 36], lips: 0.4, relief: 1.5, dirt: 0.15 }, eyes: { kind: 'milky' },
    worn: [{ dir: TIE, source: maps(TIE, 'Suit-tie-Jacket-diff.png', { bump: src(`${TIE}/Suit-tie-Jacket-bump.png`) }), paint: () => cloth({ tint: [0.74, 0.74, 0.78], drain: 0.7, dirt: 0.35 }) }, { dir: BOOTS, density: 420, paint: () => (t) => { t.c = [52, 46, 44]; leather({ tint: [0.5, 0.5, 0.5], dirt: 0.3 })(t); } }],
    hair: { sheet: DARK_HAIR, styles: [{ length: 0.075, ribbons: 620, part: 0.03, back: 0.75, wild: 0.2, width: 0.01, gravity: 0.3, lift: 0.002, seed: 41 }] },
  }),
  woman: () => person({
    shape: { sex: 'female', age: { young: 0.8, old: 0.2 }, height: 1.6, curl: 0.35, face: { [`${EYE}-closure`]: 0.4, 'cheek/*-cheek-volume-decr': 0.4 } }, near: 0.42,
    skinFile: 'system/skins/middleage_asian_female/middleage_lightskinned_female_diffuse2.png',
    look: { tint: [0.8, 0.79, 0.77], drain: 0.55, veins: 0.4, blotch: 0.4, socket: 0.6, socketColour: [54, 34, 42], lips: 0.45, relief: 1.2, dirt: 0.1 }, eyes: { kind: 'milky' },
    legs: nylons([34, 27, 28]), feet: nylons([34, 27, 28]), worn: [lady(() => ({ tint: [0.72, 0.58, 0.52], drain: 0.35, dirt: 0.35 })), plainShoes([0.5, 0.42, 0.42])],
    hair: { sheet: DARK_HAIR, styles: [{ length: 0.36, ribbons: 320, veil: 0, wild: 0.1, width: 0.024, seed: 51 }] },
  }),
  oldwoman: () => person({
    shape: { sex: 'female', age: { old: 1 }, height: 1.48, curl: 0.55, face: { 'head/head-age-incr': 0.5, [`${EYE}-closure`]: 0.45 } }, bulk: 0.18, near: 0.42,
    skinFile: 'system/skins/old_asian_female/old_lightskinned_female_diffuse2.png',
    look: { tint: [0.78, 0.77, 0.74], drain: 0.5, veins: 0.55, blotch: 0.6, socket: 0.55, socketColour: [58, 40, 44], lips: 0.4, relief: 2.2, dirt: 0.1, scalp: [120, 116, 110] }, eyes: { kind: 'milky' },
    chest: lining([150, 146, 140], { dirt: 0.2 }),
    feet: () => (t) => { t.c = [158, 154, 144]; cloth({ dirt: 0.4 })(t); },
    worn: [robe(() => ({ dirt: 0.35, tint: [0.9, 0.9, 0.95] }), (t, J) => { const sash = step(0.012, 0.004, abs(t.p[1] - J.spine[1] - 0.09) - 0.05) * step(abs(J.armR[0]) + 0.02, abs(J.armR[0]), abs(t.p[0])); stripes([46, 44, 62], [96, 92, 104], 6)(t); lay(t, [98, 74, 58], sash); })],
    hair: (J) => ({ sheet: { colour: [92, 88, 84], shine: 70 }, tone: [132, 126, 120], mixed: 0.6, styles: [{ bun: [0, J.eyeR[1] + 0.035, J.eyeR[2] - 0.195 * J.unit], ribbons: 420, wild: 0.035, width: 0.017, lift: 0.002, seed: 61 }] }),
  }),
  schoolgirl: () => person({
    shape: { sex: 'female', age: { young: 0.62, child: 0.38 }, height: 1.56, curl: 0.35, face: { [`${EYE}-closure`]: 0.12, 'eyes/*-eye-scale-incr': 0.3 } }, near: 0.5,
    skinFile: 'system/skins/young_asian_female/young_lightskinned_female_diffuse3.png',
    look: { tint: [0.9, 0.87, 0.85], drain: 0.35, veins: 0.15, blotch: 0.15, socket: 0.32, socketColour: [84, 54, 60], lips: 0.12, relief: 0.8 }, eyes: { kind: 'living' },
    covered: 0.42, legs: socks(0.36, [26, 27, 34]), feet: socks(0.36, [26, 27, 34]),
    worn: [lady(() => ({ tint: [0.42, 0.48, 0.74], drain: 0.1, dirt: 0.15 }), { pieces: (centre, box) => !(tall(centre, box) && centre[1] < 0.85), skirt: false }), pleats(() => ({ tint: [0.2, 0.22, 0.34], dirt: 0.15 })), plainShoes([0.42, 0.3, 0.26])],
    hair: { sheet: DARK_HAIR, styles: [{ length: 0.5, ribbons: 340, bangs: true, wild: 0.07, width: 0.024, seed: 71 }] },
  }),
  child: () => person({
    shape: { sex: 'female', age: { child: 1 }, height: 1.18, curl: 0.35, face: { [`${EYE}-closure`]: 0.1 } }, bulk: 0.16, near: 0.5,
    skinFile: 'system/skins/young_asian_female/young_lightskinned_female_diffuse3.png',
    look: { tint: [0.86, 0.84, 0.82], drain: 0.45, veins: 0.3, blotch: 0.2, socket: 0.45, socketColour: [74, 50, 58], lips: 0.2, relief: 0.7, dirt: 0.15 }, eyes: { kind: 'living' },
    covered: 0.36, legs: socks(0.26, [168, 162, 150]), feet: socks(0.26, [168, 162, 150]),
    worn: [knit(() => ({ tint: [0.95, 0.17, 0.14], dirt: 0.35 })), pleats(() => ({ tint: [0.36, 0.32, 0.34], dirt: 0.3 })), strapShoes],
    hair: { sheet: DARK_HAIR, styles: [{ length: 0.3, ribbons: 280, bangs: true, wild: 0.06, width: 0.02, seed: 31 }] },
  }),
};
