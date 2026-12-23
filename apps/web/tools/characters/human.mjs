// Reads the MakeHuman base mesh and its fitted clothes (both CC0) and shapes a person out of them.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { cross, dot, hypot, max, min, sub, unit } from './math.mjs';

export const SOURCES = process.env.MAKEHUMAN_DIR;
if (!SOURCES || !existsSync(SOURCES)) throw new Error('Set MAKEHUMAN_DIR to the folder made by tools/characters/README.md');
const DATA = path.join(SOURCES, 'core/makehuman-master/makehuman/data');

/** Vertices, texture corners and faces of an OBJ file. Faces keep their corners as [vertex, uv]. */
export function readObj(file) {
  const out = { v: [], vt: [], f: [], groups: [] };
  let group = 'body';
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    const t = line.trim().split(/\s+/);
    if (t[0] === 'v') out.v.push([+t[1], +t[2], +t[3]]);
    else if (t[0] === 'vt') out.vt.push([+t[1], +t[2]]);
    else if (t[0] === 'g' || t[0] === 'o') group = t[1] ?? group;
    else if (t[0] === 'f') { out.f.push(t.slice(1).map((c) => { const [a, b] = c.split('/'); return [a - 1, b ? b - 1 : 0]; })); out.groups.push(group); }
  }
  return out;
}

const base = readObj(path.join(DATA, '3dobjs/base.obj'));
const rig = JSON.parse(readFileSync(path.join(DATA, 'rigs/default.mhskel'), 'utf8'));
const rigWeights = JSON.parse(readFileSync(path.join(DATA, 'rigs/default_weights.mhw'), 'utf8')).weights;

/** Which of the game's bones carries each bone of the source rig. Their left is at +x, which the game calls R. */
function carrier(name) {
  const side = name.endsWith('.L') ? 'R' : 'L';
  if (/^(root|pelvis|spine05)/.test(name)) return 'hips';
  if (/^spine0[43]/.test(name)) return 'spine';
  if (/^(spine0[21]|breast|clavicle|shoulder)/.test(name)) return 'chest';
  if (/^neck/.test(name)) return 'neck';
  if (/^upperarm/.test(name)) return `arm${side}`;
  if (/^lowerarm/.test(name)) return `fore${side}`;
  if (/^(wrist|metacarpal|finger)/.test(name)) return `hand${side}`;
  if (/^upperleg/.test(name)) return `thigh${side}`;
  if (/^lowerleg/.test(name)) return `shin${side}`;
  if (/^(foot|toe)/.test(name)) return `foot${side}`;
  for (let b = name; b; b = rig.bones[b].parent) if (b === 'jaw') return 'jaw';
  return 'head';
}

/** Per vertex of the base mesh: { bone: weight }. */
const WEIGHTS = base.v.map(() => ({}));
for (const [bone, list] of Object.entries(rigWeights)) {
  const to = carrier(bone);
  for (const [i, w] of list) WEIGHTS[i][to] = (WEIGHTS[i][to] ?? 0) + w;
}
// The helper mesh that clothes are fitted to is only partly weighted. Every vertex must follow its bones all the way.
{
  const whole = base.v.map((_, i) => i).filter((i) => Object.values(WEIGHTS[i]).reduce((s, w) => s + w, 0) > 0.05);
  WEIGHTS.forEach((w, i) => {
    let from = w; let sum = Object.values(w).reduce((s, x) => s + x, 0);
    if (sum <= 0.05) {
      let best = Infinity; const p = base.v[i];
      for (const j of whole) { const q = base.v[j]; const d = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2; if (d < best) { best = d; from = WEIGHTS[j]; } }
      sum = Object.values(from).reduce((s, x) => s + x, 0);
    }
    WEIGHTS[i] = Object.fromEntries(Object.entries(from).map(([b, x]) => [b, x / sum]));
  });
}
const FINGERS = Object.entries(rigWeights).filter(([b]) => /^finger/.test(b));

const target = (name) => {
  const file = path.join(DATA, 'targets', `${name}.target`);
  if (!existsSync(file)) throw new Error(`No target ${name}`);
  return readFileSync(file, 'utf8').split('\n').filter((l) => l && l[0] !== '#').map((l) => l.trim().split(/\s+/).map(Number));
};

/**
 * @param {{ sex: 'female'|'male', race?: string, age: Record<'child'|'young'|'old', number>, build?: string, height: number,
 *   face?: Record<string, number>, warp?: (p: number[], face: object) => number[], curl?: number }} spec
 */
export function shapePerson({ sex, race = 'asian', age, build = 'averagemuscle-averageweight', height, face = {}, warp, curl = 0.25 }) {
  let v = base.v.map((p) => [...p]);
  const apply = (name, k) => { for (const [i, x, y, z] of target(name)) { v[i][0] += x * k; v[i][1] += y * k; v[i][2] += z * k; } };
  for (const [a, k] of Object.entries(age)) {
    apply(`macrodetails/${race}-${sex}-${a}`, k);
    apply(`macrodetails/universal-${sex}-${a}-${build}`, k);
  }
  for (const [name, k] of Object.entries(face)) {
    const both = name.includes('*') ? [name.replace('*', 'l'), name.replace('*', 'r')] : name.includes('#') ? [name.replace('#', 'left'), name.replace('#', 'right')] : [name];
    for (const n of both) apply(n, k);
  }
  // From decimetres on any floor to metres on ours.
  const body = base.f.flatMap((f, i) => (base.groups[i] === 'body' ? f.map((c) => c[0]) : []));
  let [low, high] = [Infinity, -Infinity];
  for (const i of body) { low = min(low, v[i][1]); high = max(high, v[i][1]); }
  const scale = height / (high - low);
  v = v.map(([x, y, z]) => [x * scale, (y - low) * scale, z * scale]);
  const at = (joint) => { const ids = rig.joints[joint]; return [0, 1, 2].map((k) => ids.reduce((s, i) => s + v[i][k], 0) / ids.length); };
  const head = (bone) => at(rig.bones[bone].head);
  const tail = (bone) => at(rig.bones[bone].tail);
  curlFingers(v, head, curl);
  const joints = { hips: null, spine: head('spine04'), chest: head('spine02'), neck: head('neck01'), head: head('head'), jaw: head('jaw'), top: tail('head') };
  for (const [ours, theirs] of [['R', 'L'], ['L', 'R']]) {
    Object.assign(joints, {
      [`arm${ours}`]: head(`upperarm01.${theirs}`), [`fore${ours}`]: head(`lowerarm01.${theirs}`), [`hand${ours}`]: head(`wrist.${theirs}`), [`tip${ours}`]: tail(`finger3-3.${theirs}`),
      [`thigh${ours}`]: head(`upperleg01.${theirs}`), [`shin${ours}`]: head(`lowerleg01.${theirs}`), [`foot${ours}`]: head(`foot.${theirs}`), [`toe${ours}`]: tail(`toe2-3.${theirs}`),
      [`eye${ours}`]: head(`eye.${theirs}`),
    });
  }
  joints.hips = [0, (joints.thighL[1] + joints.thighR[1]) / 2, (joints.thighL[2] + joints.thighR[2]) / 2];
  joints.mouth = mouthOf(v);
  straighten(v, joints);
  if (warp) v = v.map((p) => warp(p, joints));
  return { v, joints, scale };
}

/** The base mesh stands with bent elbows. Bound straight, one turn about one axis is enough to bend them again. */
function straighten(v, J) {
  for (const s of ['L', 'R']) {
    const [arm, fore, hand] = [J[`arm${s}`], J[`fore${s}`], J[`hand${s}`]];
    const [a, b] = [unit(sub(fore, arm)), unit(sub(hand, fore))]; const axis = unit(cross(b, a)); const angle = Math.acos(Math.min(1, dot(a, b))) * 0.88;
    const turn = (p, k) => {
      const q = sub(p, fore); const [c, d] = [Math.cos(angle), Math.sin(angle)]; const x = cross(axis, q); const along = dot(axis, q) * (1 - c);
      return p.map((o, i) => o + (fore[i] + q[i] * c + x[i] * d + axis[i] * along - o) * k);
    };
    WEIGHTS.forEach((w, i) => { const k = (w[`fore${s}`] ?? 0) + (w[`hand${s}`] ?? 0); if (k > 0) v[i] = turn(v[i], min(1, k)); });
    J[`hand${s}`] = turn(hand, 1); J[`tip${s}`] = turn(J[`tip${s}`], 1);
  }
}

/** Bends every finger a little, so hands neither point nor salute. */
function curlFingers(v, head, amount) {
  if (!amount) return;
  for (const side of ['L', 'R']) for (let f = 1; f <= 5; f++) {
    for (let k = 3; k >= 1; k--) {
      const bone = `finger${f}-${k}.${side}`;
      const pivot = head(bone);
      const across = f === 1 ? [0, 0, 0] : head(`finger${f === 5 ? 4 : f + 1}-${k}.${side}`).map((x, a) => (x - pivot[a]) * (f === 5 ? -1 : 1));
      if (f === 1) continue;
      // Turn about the line through the knuckles.
      const l = hypot(...across) || 1;
      const axis = across.map((x) => x / l);
      const sign = side === 'L' ? 1 : -1;
      const angle = amount * (k === 1 ? 0.8 : 1.25) * sign * (0.8 + 0.12 * f);
      const parts = FINGERS.filter(([b]) => b.endsWith(side) && b.startsWith(`finger${f}-`) && +b.split('-')[1][0] >= k);
      const turn = new Map();
      for (const [, list] of parts) for (const [i, w] of list) turn.set(i, (turn.get(i) ?? 0) + w);
      const [c, s] = [Math.cos(angle), Math.sin(angle)];
      for (const [i, w] of turn) {
        const p = v[i].map((x, a) => x - pivot[a]);
        const d = p[0] * axis[0] + p[1] * axis[1] + p[2] * axis[2];
        const cr = [axis[1] * p[2] - axis[2] * p[1], axis[2] * p[0] - axis[0] * p[2], axis[0] * p[1] - axis[1] * p[0]];
        for (let a = 0; a < 3; a++) v[i][a] += (pivot[a] + p[a] * c + cr[a] * s + axis[a] * d * (1 - c) - v[i][a]) * min(1, w);
      }
    }
  }
}

const LIPS = Object.entries(rigWeights).filter(([b]) => /^oris0[1357]/.test(b)).flatMap(([, l]) => l.filter(([, w]) => w > 0.6).map(([i]) => i));
/** Middle of the lips, and how far they reach to each side. */
function mouthOf(v) {
  const pts = LIPS.map((i) => v[i]);
  const front = max(...pts.map((p) => p[2]));
  const lip = pts.filter((p) => p[2] > front - 0.035);
  const mean = (k) => lip.reduce((s, p) => s + p[k], 0) / lip.length;
  return { at: [0, mean(1), front], half: max(...lip.map((p) => Math.abs(p[0]))) };
}

const triangles = (faces) => faces.flatMap((f) => (f.length === 4 ? [[f[0], f[1], f[2]], [f[0], f[2], f[3]]] : [f]));

/** The skin, without what the clothes hide. */
export function skinPart(person, hidden, keep = () => true) {
  const faces = base.f.filter((f, i) => base.groups[i] === 'body' && !f.every(([a]) => hidden.has(a)) && keep(f.map(([a]) => person.v[a])));
  return { v: person.v, vt: base.vt, tris: triangles(faces), weights: WEIGHTS };
}

/** Something made for the base mesh (clothes, hair, teeth, eyes), fitted to this person. */
export function fitted(person, dir, { keep } = {}) {
  const folder = path.join(SOURCES, dir);
  const text = readFileSync(path.join(folder, fileIn(folder, '.mhclo')), 'utf8').split(/\r?\n/);
  // The packs are not as free as their names: some pieces in them are not CC0.
  if (!text.some((l) => /licen[cs]e.*CC0|released as CC0/i.test(l))) throw new Error(`${dir} is not CC0`);
  const scales = {};
  const refs = [];
  const hidden = new Set();
  let mode = '';
  let obj;
  for (const line of text) {
    const t = line.trim().split(/\s+/);
    if (!t[0] || t[0].startsWith('#')) continue;
    if (/^[xyz]_scale$/.test(t[0])) { const k = 'xyz'.indexOf(t[0][0]); scales[k] = Math.abs(person.v[+t[1]][k] - person.v[+t[2]][k]) / +t[3]; mode = ''; continue; }
    if (t[0] === 'obj_file') { obj = t[1]; continue; }
    if (t[0] === 'verts') { mode = 'verts'; continue; }
    if (t[0] === 'delete_verts') { mode = 'delete'; continue; }
    if (/^[a-z_]+$/i.test(t[0])) { mode = ''; continue; }
    if (mode === 'verts') refs.push(t.map(Number));
    if (mode === 'delete') for (let i = 0; i < t.length; i++) {
      if (t[i] === '-') { for (let k = +t[i - 1]; k <= +t[i + 1]; k++) hidden.add(k); } else hidden.add(+t[i]);
    }
  }
  const mesh = readObj(path.join(folder, obj));
  const weights = [];
  const v = refs.map((r) => {
    if (r.length === 1) { weights.push(WEIGHTS[r[0]] ?? {}); return [...person.v[r[0]]]; }
    const p = [0, 1, 2].map((k) => r[3] * person.v[r[0]][k] + r[4] * person.v[r[1]][k] + r[5] * person.v[r[2]][k] + r[6 + k] * (scales[k] ?? person.scale));
    const w = {};
    for (let c = 0; c < 3; c++) for (const [b, x] of Object.entries(WEIGHTS[r[c]])) w[b] = (w[b] ?? 0) + x * Math.max(0, r[3 + c]);
    weights.push(w);
    return p;
  });
  const faces = keep ? pieces(mesh.f, v).filter(({ centre, box }) => keep(centre, box)).flatMap((p) => p.faces) : mesh.f;
  return { v, vt: mesh.vt, tris: triangles(faces), weights, hidden };
}

/** Splits faces into connected pieces, each with its middle and its box. */
export function pieces(faces, v) {
  const root = new Map();
  const find = (a) => { while (root.get(a) !== a) { root.set(a, root.get(root.get(a))); a = root.get(a); } return a; };
  for (const f of faces) { for (const [a] of f) if (!root.has(a)) root.set(a, a); for (const [a] of f) root.set(find(a), find(f[0][0])); }
  const out = new Map();
  for (const f of faces) { const r = find(f[0][0]); (out.get(r) ?? out.set(r, []).get(r)).push(f); }
  return [...out.values()].map((list) => {
    const box = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
    for (const f of list) for (const [a] of f) for (let k = 0; k < 3; k++) { box[0][k] = min(box[0][k], v[a][k]); box[1][k] = max(box[1][k], v[a][k]); }
    return { faces: list, box, centre: [0, 1, 2].map((k) => (box[0][k] + box[1][k]) / 2) };
  });
}

const fileIn = (folder, ext) => { const f = readdirSync(folder).find((n) => n.endsWith(ext)); if (!f) throw new Error(`No ${ext} in ${folder}`); return f; };
