// Shrinks CC0 Poly Haven models for the web: fewer triangles, 512 px WebP, meshopt.
// Usage: node tools/build-models.mjs <folder with <id>/<id>.gltf> [names]
import { mkdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, flatten, join, meshopt, prune, simplify, textureCompress, transformMesh, weld } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';

/** name: [Poly Haven id, triangle budget, scale] */
const MODELS = {
  suitcase: ['vintage_suitcase', 2600, 1.5],
  box: ['cardboard_box_01', 900, 1],
  crate: ['wooden_crate_02', 1400, 1],
  crateSmall: ['wooden_crate_01', 1400, 1],
  rack: ['worn_metal_rack', 2200, 1],
  bed: ['old_bed_frame', 5200, 1],
  medbox: ['medical_box', 1500, 0.8],
  wheelchair: ['wheelchair_01', 6000, 1],
  desk: ['metal_office_desk', 2600, 0.7],
  cabinet: ['vintage_cabinet_01', 6000, 0.8],
  stool: ['metal_stool_01', 1600, 0.7],
  teaset: ['tea_set_01', 3000, 1],
  bottles: ['wine_bottles_01', 2400, 1],
  oillamp: ['vintage_oil_lamp', 1800, 0.5],
  wallclock: ['wall_clock', 1400, 1],
  grandfather: ['vintage_grandfather_clock_01', 4500, 0.92],
  watch: ['vintage_pocket_watch', 1800, 1.4],
  extinguisher: ['korean_fire_extinguisher_01', 1800, 0.8],
  powerbox: ['power_box_01', 3000, 1.2],
  radio: ['vintage_radio_transceiver', 5000, 0.9],
  frame: ['fancy_picture_frame_01', 900, 1],
  lantern: ['Lantern_01', 2600, 1.1],
  toolchest: ['metal_tool_chest', 2400, 0.9],
  books: ['book_encyclopedia_set_01', 3000, 1],
  trashcan: ['metal_trash_can', 2200, 0.6],
  trashbag: ['trashbag', 1400, 1],
  drawers: ['drawer_cabinet', 3200, 0.9],
  camera: ['Camera_01', 2000, 1],
  alarm: ['alarm_clock_01', 2000, 1],
  duck: ['rubber_duck_toy', 1200, 1],
  gloves: ['garden_gloves_01', 1600, 1],
};

const source = process.argv[2];
if (!source) throw new Error('Pass the folder that holds the downloaded models.');
const out = path.join(path.dirname(fileURLToPath(import.meta.url)), '../public/models');
await mkdir(out, { recursive: true });
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });

const triangles = (doc) =>
  doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives()).reduce((n, p) => n + p.getIndices().getCount() / 3, 0);

const only = process.argv.slice(3);
for (const [name, [id, budget, scale]] of Object.entries(MODELS)) {
  if (only.length && !only.includes(name)) continue;
  const doc = await io.read(path.join(source, id, `${id}.gltf`));
  doc.setLogger({ debug() {}, info() {}, warn() {}, error: console.error });
  await doc.transform(dedup(), weld(), flatten());
  const before = triangles(doc);
  await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio: Math.min(1, budget / before), error: 0.02 }));
  // Models made of many loose parts resist gentle simplification.
  if (triangles(doc) > budget * 2) await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio: budget / triangles(doc), error: 0.12 }));
  await doc.transform(join({ keepNamed: false }));
  // Bake the size in, so the game can place every model at scale 1.
  for (const node of doc.getRoot().listNodes()) {
    if (!node.getMesh()) continue;
    const m = node.getWorldMatrix().map((v, i) => (i % 4 < 3 ? v * scale : v));
    transformMesh(node.getMesh(), m);
    node.setMatrix([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  }
  await doc.transform(
    textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [512, 512], quality: 78 }),
    prune(),
    meshopt({ encoder: MeshoptEncoder, level: 'medium' }),
  );
  const file = path.join(out, `${name}.glb`);
  await io.write(file, doc);
  console.log(name.padEnd(12), `${Math.round(before)} -> ${Math.round(triangles(doc))} tris`, `${Math.round((await stat(file)).size / 1024)} KB`);
}
