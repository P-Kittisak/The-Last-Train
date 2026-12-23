// Dresses, wounds, rigs and animates everybody on the train, and writes one GLB each.
// Usage: MAKEHUMAN_DIR=<sources> node tools/build-characters.mjs [name ...]     (sources: see tools/characters/README.md)
import { mkdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Document, Logger, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { meshopt } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import { bake } from './characters/atlas.mjs';
import { CHARACTERS } from './characters/cast.mjs';
import { BONES, clipsFor, NAMES, quat, TAU } from './characters/clips.mjs';
import { fieldOf } from './characters/field.mjs';
import { growHair, hairSheet, packLocks } from './characters/hair.mjs';
import { mix, step } from './characters/math.mjs';

const outDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '../public/models');
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });

/** The four strongest bones of a vertex. */
function influences(weights) {
  const list = Object.entries(weights).filter(([, w]) => w > 0.001).sort((a, b) => b[1] - a[1]).slice(0, 4);
  const sum = list.reduce((s, [, w]) => s + w, 0) || 1;
  const full = [...list.map(([b, w]) => [NAMES.indexOf(b), w / sum]), [0, 0], [0, 0], [0, 0], [0, 0]].slice(0, 4);
  if (!list.length) full[0] = [NAMES.indexOf('hips'), 1];
  return full;
}
/** Skirts hang between both legs: blending them stretches the cloth instead of tearing it. */
function skirt(J, [x, y], weights) {
  if (Object.keys(weights).some((b) => /arm|fore|hand/.test(b)) || y > J.hips[1] + 0.05) return weights;
  const right = step(-0.13, 0.13, x); const leg = step(J.hips[1] + 0.05, J.hips[1] - 0.2, y); const shin = 0.65 * step(J.shinR[1] + 0.08, J.shinR[1] - 0.14, y);
  return { hips: 1 - leg, thighL: leg * (1 - shin) * (1 - right), thighR: leg * (1 - shin) * right, shinL: leg * shin * (1 - right), shinR: leg * shin * right };
}
/** Wide sleeves hang from the arm, not from whatever the body is nearest to. */
function sleeve(J, p, weights) {
  const s = p[0] > 0 ? 'R' : 'L'; const [arm, fore] = [J[`arm${s}`], J[`fore${s}`]]; const out = Math.abs(p[0]) - Math.abs(arm[0]);
  const on = step(0.0, 0.07, out) * step(J.spine[1] - 0.25, J.spine[1] - 0.1, p[1]); if (on <= 0) return weights;
  const along = step(Math.abs(fore[0]) - 0.05, Math.abs(fore[0]) + 0.05, Math.abs(p[0]));
  const mixed = Object.fromEntries(Object.entries(weights).map(([b, w]) => [b, w * (1 - on)]));
  mixed[`arm${s}`] = (mixed[`arm${s}`] ?? 0) + on * (1 - along); mixed[`fore${s}`] = (mixed[`fore${s}`] ?? 0) + on * along;
  return mixed;
}
const hairWeights = (J, y) => { const free = step(J.neck[1] + 0.05, J.head[1] - 0.02, y); const low = step(J.chest[1] + 0.02, J.neck[1], y); return { head: free, neck: (1 - free) * low * 0.5, chest: (1 - free) * (1 - 0.5 * low) }; };

const empty = () => ({ position: [], normal: [], uv: [], joints: [], weights: [], index: [] });
function push(g, p, n, uv, w) {
  g.position.push(...p); g.normal.push(...n); g.uv.push(...uv);
  const four = influences(w); g.joints.push(...four.map((v) => v[0])); g.weights.push(...four.map((v) => v[1]));
  return g.position.length / 3 - 1;
}

function weightsOf(part, J, v) {
  let w = part.weights[v];
  if (part.sleeves) w = sleeve(J, part.v[v], w);
  return part.skirt ? skirt(J, part.v[v], w) : w;
}
/** Turns a painted part into triangles, as many as `share` allows. */
function solidify(g, part, uvs, J, share, level) {
  if (share <= 0) return;
  const at = new Map(); const local = { position: [], attributes: [], index: [], make: [] };
  for (const tri of part.tris) for (const corner of tri) {
    const uv = uvs.get(corner); const key = `${corner[0]}|${Math.round(uv[0] * 16384)}|${Math.round(uv[1] * 16384)}`;
    let i = at.get(key);
    if (i === undefined) {
      i = local.make.length; at.set(key, i); const [v] = corner;
      local.position.push(...part.v[v]); local.attributes.push(...part.n[v], ...uv);
      local.make.push([part.v[v], part.n[v], uv, part.bone ? { [part.bone]: 1 } : weightsOf(part, J, v)]);
    }
    local.index.push(i);
  }
  let index = new Uint32Array(local.index);
  if (share < 1) {
    const goal = Math.floor((index.length / 3) * share) * 3;
    [index] = MeshoptSimplifier.simplifyWithAttributes(index, new Float32Array(local.position), 3, new Float32Array(local.attributes), 5, [0.35, 0.35, 0.35, 0.6, 0.6], null, goal, share < 0.35 ? 0.3 : 0.04, share < 0.35 ? ['Prune', 'Permissive'] : []);
    if (level && index.length > goal * 1.6) [index] = MeshoptSimplifier.simplifySloppy(new Uint32Array(local.index), new Float32Array(local.position), 3, null, goal, 1);
  }
  const map = new Map();
  for (const i of index) { if (!map.has(i)) map.set(i, push(g, ...local.make[i])); g.index.push(map.get(i)); }
}

async function build(name, make) {
  const began = Date.now();
  const { J, parts, hair, head, sheet = 1024, jaw, bulk, near = 1, far = 1 } = make();
  const field = fieldOf(parts.filter((p) => !p.thin));
  const baked = await bake(parts, sheet, field.open);

  const doc = new Document().setLogger(new Logger(Logger.Verbosity.ERROR));
  const buffer = doc.createBuffer(); const scene = doc.createScene(name); const root = doc.createNode(name); scene.addChild(root);
  const nodes = Object.fromEntries(NAMES.map((b) => { const from = BONES[b] ? J[BONES[b]] : [0, 0, 0]; return [b, doc.createNode(b).setTranslation(J[b].map((v, i) => v - from[i]))]; }));
  for (const b of NAMES) (BONES[b] ? nodes[BONES[b]] : root).addChild(nodes[b]);
  // The middle of the face, for whoever has to bring it somewhere.
  nodes.head.addChild(doc.createNode('face').setTranslation([0, mix(J.eyeR[1], J.mouth.at[1], 0.35) - J.head[1], J.eyeR[2] + 0.012 - J.head[2]]));
  const inverse = new Float32Array(NAMES.flatMap((b) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -J[b][0], -J[b][1], -J[b][2], 1]));
  const rig = doc.createSkin().setSkeleton(nodes.hips).setInverseBindMatrices(doc.createAccessor().setType('MAT4').setArray(inverse).setBuffer(buffer));
  for (const b of NAMES) rig.addJoint(nodes[b]);

  const texture = (id, image) => doc.createTexture(id).setMimeType('image/webp').setImage(image);
  const map = texture('skin', baked.map); const normal = texture('relief', baked.normal); const gloss = texture('gloss', baked.gloss);
  const body = (id) => doc.createMaterial(id).setBaseColorTexture(map).setNormalTexture(normal).setMetallicRoughnessTexture(gloss).setRoughnessFactor(1).setMetallicFactor(1);
  const materials = { body: body('body').setDoubleSided(true) };
  if (parts.some((p) => p.glow)) materials.glow = body('glow').setEmissiveTexture(map).setEmissiveFactor([1, 1, 1]);
  if (hair) materials.hair = doc.createMaterial('hair').setBaseColorTexture(texture('hair', await hairSheet(hair.sheet))).setRoughnessFactor(0.46).setMetallicFactor(0).setDoubleSided(true).setAlphaMode('MASK').setAlphaCutoff(0.36);

  const total = [];
  for (const [level, lod] of ['near', 'far'].entries()) {
    const locks = [];
    const groups = { body: empty(), glow: empty(), hair: empty() };
    for (const p of parts) solidify(groups[p.glow ? 'glow' : 'body'], p, baked.uv, J, (p.keep ?? [1, 0.1])[level] * [near, far][level], level);
    if (hair) for (const style of hair.styles) {
      const h = growHair(head, J, field, style, level ? 0.26 : 1); locks.push(...h.locks); const base = groups.hair.position.length / 3;
      h.v.forEach((p, i) => push(groups.hair, p, h.n[i], h.uv[i], hairWeights(J, p[1]))); for (const t of h.tris) groups.hair.index.push(...t.map((i) => i + base));
    }
    const mesh = doc.createMesh(lod); const counts = [];
    for (const [id, g] of Object.entries(groups)) {
      if (!g.index.length) continue;
      const accessor = (type, array) => doc.createAccessor().setType(type).setArray(array).setBuffer(buffer);
      mesh.addPrimitive(doc.createPrimitive().setMaterial(materials[id]).setIndices(accessor('SCALAR', g.position.length / 3 > 65535 ? new Uint32Array(g.index) : new Uint16Array(g.index)))
        .setAttribute('POSITION', accessor('VEC3', new Float32Array(g.position))).setAttribute('NORMAL', accessor('VEC3', new Float32Array(g.normal))).setAttribute('TEXCOORD_0', accessor('VEC2', new Float32Array(g.uv)))
        .setAttribute('JOINTS_0', accessor('VEC4', new Uint8Array(g.joints))).setAttribute('WEIGHTS_0', accessor('VEC4', new Float32Array(g.weights))));
      counts.push(`${id} ${g.index.length / 3}`);
    }
    total.push(counts.join(', '));
    const node = doc.createNode(lod).setMesh(mesh).setSkin(rig); root.addChild(node);
    if (hair && !level) node.setExtras({ hair: { ...packLocks(locks, (y) => hairWeights(J, y)), tone: hair.tone ?? [30, 24, 22], mixed: hair.mixed ?? 0.35, thick: hair.thick ?? 1 } });
  }

  for (const [clip, [seconds, pose]] of Object.entries(clipsFor(J, { jaw, bulk }))) {
    const frames = 24; const animation = doc.createAnimation(clip);
    const times = doc.createAccessor().setType('SCALAR').setArray(Float32Array.from({ length: frames + 1 }, (_, i) => (i / frames) * seconds)).setBuffer(buffer);
    const poses = Array.from({ length: frames + 1 }, (_, i) => pose((i / frames) * TAU));
    const track = (node, target, type, values) => {
      const sampler = doc.createAnimationSampler().setInput(times).setInterpolation('LINEAR').setOutput(doc.createAccessor().setType(type).setArray(new Float32Array(values)).setBuffer(buffer));
      animation.addSampler(sampler).addChannel(doc.createAnimationChannel().setTargetNode(node).setTargetPath(target).setSampler(sampler));
    };
    for (const b of NAMES) track(nodes[b], 'rotation', 'VEC4', poses.flatMap((p) => quat(...(p.bones[b] ?? [0, 0, 0]))));
    track(nodes.hips, 'translation', 'VEC3', poses.flatMap((p) => [J.hips[0], J.hips[1] + p.lift, J.hips[2]]));
  }
  await doc.transform(meshopt({ encoder: MeshoptEncoder, level: 'medium', quantizePosition: 14, quantizeTexcoord: 14, quantizeNormal: 10 }));
  const file = path.join(outDir, `person_${name}.glb`); await io.write(file, doc);
  console.log(name.padEnd(11), total.join(' / '), '|', Math.round((await stat(file)).size / 1024), 'KB, sheet', baked.fill.toFixed(2), `${((Date.now() - began) / 1000).toFixed(0)} s`);
}

await mkdir(outDir, { recursive: true });
await Promise.all([MeshoptEncoder.ready, MeshoptSimplifier.ready]);
const wanted = process.argv.slice(2);
for (const [name, make] of Object.entries(CHARACTERS)) if (!wanted.length || wanted.includes(name)) await build(name, make);
