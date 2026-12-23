// Bakes the game's surfaces from CC0 photo scans (see public/textures/CREDITS.md).
// Usage: node tools/bake-textures.mjs <folder with <id>_diff.jpg, <id>_nor_gl.jpg, <id>_rough.jpg>
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const SIZE = 1024;
const source = process.argv[2];
if (!source) throw new Error('Pass the folder that holds the source scans.');
const out = path.join(path.dirname(fileURLToPath(import.meta.url)), '../public/textures');
await mkdir(out, { recursive: true });

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const mix = (a, b, t) => a + (b - a) * t;
const step = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

function random(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Seamlessly tiling fractal noise, 0..1. */
function noise(seed, cellsX, cellsY, octaves) {
  const next = random(seed);
  const layers = Array.from({ length: octaves }, (_, o) => {
    const [nx, ny] = [cellsX << o, cellsY << o];
    return { nx, ny, w: 0.5 ** o, grid: Float32Array.from({ length: nx * ny }, next) };
  });
  const total = layers.reduce((s, l) => s + l.w, 0);
  return (u, v) => {
    let sum = 0;
    for (const { nx, ny, w, grid } of layers) {
      const [x, y] = [u * nx, v * ny];
      const [xi, yi] = [Math.floor(x), Math.floor(y)];
      const [fx, fy] = [step(0, 1, x - xi), step(0, 1, y - yi)];
      const [x0, y0, x1, y1] = [xi % nx, yi % ny, (xi + 1) % nx, (yi + 1) % ny];
      sum += w * mix(mix(grid[y0 * nx + x0], grid[y0 * nx + x1], fx), mix(grid[y1 * nx + x0], grid[y1 * nx + x1], fx), fy);
    }
    return sum / total;
  };
}

const image = (file) => sharp(path.join(source, file)).resize(SIZE, SIZE).removeAlpha().toColourspace('srgb').raw().toBuffer();

async function scan(id) {
  const [color, normal, roughImage] = await Promise.all([image(`${id}_diff.jpg`), image(`${id}_nor_gl.jpg`), image(`${id}_rough.jpg`)]);
  let mean = 0;
  for (let i = 0; i < color.length; i += 3) mean += color[i] * 0.3 + color[i + 1] * 0.59 + color[i + 2] * 0.11;
  mean /= SIZE * SIZE;
  return {
    rgb: (i) => [color[i * 3], color[i * 3 + 1], color[i * 3 + 2]],
    /** Brightness relative to the average: detail without the original colour. */
    detail: (i) => (color[i * 3] * 0.3 + color[i * 3 + 1] * 0.59 + color[i * 3 + 2] * 0.11) / mean,
    normal: (i) => [normal[i * 3] / 127.5 - 1, normal[i * 3 + 1] / 127.5 - 1],
    rough: (i) => roughImage[i * 3] / 255,
  };
}

/** `shade` returns { rgb 0..255, rough 0..1, metal 0..1, normal [x, y] } for one pixel. */
async function bake(name, shade) {
  const color = Buffer.alloc(SIZE * SIZE * 3);
  const surface = Buffer.alloc(SIZE * SIZE * 3);
  const normal = Buffer.alloc(SIZE * SIZE * 3);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const i = y * SIZE + x;
      const s = shade(i, x / SIZE, y / SIZE);
      for (let c = 0; c < 3; c++) color[i * 3 + c] = clamp(s.rgb[c], 0, 255);
      surface[i * 3] = 255;
      surface[i * 3 + 1] = clamp(s.rough) * 255;
      surface[i * 3 + 2] = clamp(s.metal ?? 1) * 255;
      const [nx, ny] = s.normal;
      const inv = 127.5 / Math.hypot(nx, ny, Math.sqrt(Math.max(0.05, 1 - nx * nx - ny * ny)));
      normal[i * 3] = nx * inv + 127.5;
      normal[i * 3 + 1] = ny * inv + 127.5;
      normal[i * 3 + 2] = Math.sqrt(Math.max(0.05, 1 - nx * nx - ny * ny)) * inv + 127.5;
    }
  }
  const raw = { raw: { width: SIZE, height: SIZE, channels: 3 } };
  // Normals keep full chroma: subsampling would smear their x/y channels.
  const jpeg = { quality: 84, chromaSubsampling: '4:4:4', mozjpeg: true };
  await Promise.all([
    sharp(color, raw).webp({ quality: 80 }).toFile(path.join(out, `${name}_color.webp`)),
    sharp(surface, raw).jpeg({ ...jpeg, quality: 78 }).toFile(path.join(out, `${name}_surface.jpg`)),
    sharp(normal, raw).jpeg(jpeg).toFile(path.join(out, `${name}_normal.jpg`)),
  ]);
  console.log('baked', name);
}

const scale = ([x, y], k) => [x * k, y * k];
const [concrete, paint, rust, jacquard, stones, leaves, bark, slab] = await Promise.all(
  ['worn_concrete_floor', 'green_metal_rust', 'rusty_metal_04', 'quatrefoil_jacquard_fabric', 'gravel_stones', 'forest_leaves_03', 'pine_bark', 'concrete_floor_worn_001'].map(scan),
);

const grime = noise(11, 4, 4, 6);
const patches = noise(12, 3, 3, 5);
const streaks = noise(22, 40, 3, 4);
const chips = noise(23, 7, 7, 6);
const wear = noise(41, 4, 4, 5);

await bake('floor', (i, u, v) => {
  const dirt = step(0.4, 0.72, grime(u, v));
  const wet = step(0.5, 0.6, patches(u, v));
  const d = concrete.detail(i) ** 0.75;
  const base = 82 * d * (1 - dirt * 0.5) * (1 - wet * 0.3);
  return {
    rgb: [base * 1.04, base * 0.98, base * 0.9],
    rough: mix(0.52 + dirt * 0.25 + (concrete.rough(i) - 0.5) * 0.3, 0.09 + dirt * 0.12, wet),
    normal: scale(concrete.normal(i), mix(1, 0.18, wet)),
  };
});

/** Painted sheet metal: old paint, grime running down, and rust where the paint has gone. */
const painted = (amount, tone) => (i, u, v) => {
  const run = step(0.52, 0.8, streaks(u, v)) * 0.55 + step(0.45, 0.8, grime(u, v)) * 0.45;
  const edge = chips(u, v) + (rust.detail(i) - 1) * 0.05;
  const chip = step(1 - amount, 1 - amount + 0.02, edge);
  const halo = step(0.93 - amount, 1 - amount, edge) * (1 - chip);
  const d = paint.detail(i) ** 0.6;
  const light = tone * d * (1 - run * 0.5);
  const [r, g, b] = rust.rgb(i);
  const p = paint.normal(i);
  const n = rust.normal(i);
  return {
    rgb: [mix(light * (1 - halo * 0.2), r * 0.8, chip), mix(light * 0.99 * (1 - halo * 0.38), g * 0.75, chip), mix(light * 0.9 * (1 - halo * 0.55), b * 0.7, chip)],
    rough: mix(clamp(paint.rough(i) * 0.8 + run * 0.3, 0.25, 0.9), 0.85, chip),
    metal: 1 - chip * 0.8,
    normal: [mix(p[0], n[0] * 1.2, chip), mix(p[1], n[1] * 1.2, chip)],
  };
};
await bake('wall', painted(0.315, 178));
await bake('metal', painted(0.28, 188));

await bake('seat', (i, u, v) => {
  const worn = step(0.42, 0.75, wear(u, v));
  const [r, g, b] = jacquard.rgb(i);
  const grey = (r + g + b) / 3;
  const k = 0.92 - worn * 0.1;
  return {
    rgb: [r, g, b].map((c) => mix(c, grey, 0.22 + worn * 0.12) * k * 0.85),
    rough: clamp(jacquard.rough(i) + 0.15, 0.6, 1),
    normal: jacquard.normal(i),
  };
});

const plain = (s) => (i) => ({ rgb: s.rgb(i), rough: s.rough(i), normal: s.normal(i) });
await bake('ballast', plain(stones));
await bake('leaves', plain(leaves));
await bake('bark', plain(bark));
await bake('concrete', (i, u, v) => {
  const dirt = step(0.4, 0.75, grime(u, v));
  const wet = step(0.52, 0.64, patches(u, v));
  const k = (1 - dirt * 0.45) * (1 - wet * 0.35);
  return { rgb: slab.rgb(i).map((c) => c * k), rough: mix(slab.rough(i), 0.16, wet), normal: scale(slab.normal(i), 1 - wet * 0.7) };
});

// ---------------------------------------------------------------- the special carriages
const [tiles, veneer, rug, linen] = await Promise.all(['square_tiled_wall', 'sapele_veneer', 'dirty_carpet', 'rough_linen'].map(scan));
await bake('tile', (i, u, v) => {
  const run = step(0.5, 0.85, streaks(u, v)) * 0.6 + step(0.45, 0.8, grime(u, v)) * 0.4;
  const [r, g, b] = tiles.rgb(i);
  const grey = (r + g + b) / 3;
  return { rgb: [mix(r, grey, 0.4) * (1 - run * 0.35), mix(g, grey, 0.4) * (1 - run * 0.45), mix(b, grey, 0.4) * (1 - run * 0.62)], rough: mix(tiles.rough(i) * 0.7, 0.8, run), normal: tiles.normal(i) };
});
await bake('wood', (i, u, v) => {
  const dirt = step(0.42, 0.8, grime(u, v));
  return { rgb: veneer.rgb(i).map((c) => c * (1 - dirt * 0.45)), rough: mix(0.28, 0.7, dirt), normal: scale(veneer.normal(i), 0.7) };
});
await bake('carpet', (i, u, v) => {
  const worn = step(0.4, 0.75, wear(u, v));
  const d = rug.detail(i);
  // A woven diamond lattice, faded where people walked.
  const line = Math.min(...[u * 8 + v * 8, u * 8 - v * 8 + 8].map((k) => Math.abs((k % 1) - 0.5)));
  const weave = step(0.09, 0.05, line);
  return { rgb: [mix(78, 118, weave), mix(14, 78, weave), mix(16, 34, weave)].map((c) => mix(c, 52, worn * 0.55) * d), rough: 0.95, normal: rug.normal(i) };
});
await bake('linen', (i, u, v) => {
  const stain = step(0.48, 0.72, grime(u, v));
  return { rgb: linen.rgb(i).map((c, k) => c * (1 - stain * [0.25, 0.36, 0.5][k])), rough: 0.95, normal: linen.normal(i) };
});
