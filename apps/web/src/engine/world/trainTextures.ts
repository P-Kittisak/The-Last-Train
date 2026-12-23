import { CanvasTexture, SRGBColorSpace, type Texture } from 'three';
import { createRandom } from '../core/math';
import { loadSurface, type SurfaceMaps } from '../render/surfaces';

/** How many metres of the world one tile of each surface covers. */
const SURFACE_METRES = { floor: 2.2, wall: 2.6, metal: 1.7, seat: 0.7, tile: 1.5, wood: 1.6, carpet: 1.6, linen: 0.8 } as const;
export type TrainSurface = keyof typeof SURFACE_METRES;

export interface TrainTextures {
  surfaces: Readonly<Record<TrainSurface, SurfaceMaps>>;
  posters: Texture;
  sign: Texture;
}

export const POSTER_COUNT = 6;
export const FONT = '"Shippori Mincho", "Yu Mincho", "Hiragino Mincho ProN", serif';
/** Every glyph drawn into a canvas, so the font can be loaded before drawing. */
export const CANVAS_TEXT = '黒月線百年夜の旅へお忘れ物にご注意ください終電車内ではお静かに温泉郷湯けむり月見堂菓子舗駅次は０:';

const POSTERS: readonly { bg: [string, string]; ink: string; title: string; small: string; moon?: string }[] = [
  { bg: ['#1b2b4a', '#0a1122'], ink: '#efe6cf', title: '黒月線百年', small: '夜の旅へ', moon: '#f3e6b8' },
  { bg: ['#d8c9a0', '#a98d55'], ink: '#4a1512', title: '月見堂', small: '菓子舗', moon: '#c4532f' },
  { bg: ['#d7dcd8', '#9fb0ab'], ink: '#16303a', title: 'お忘れ物に', small: 'ご注意ください' },
  { bg: ['#7d2018', '#3a0b09'], ink: '#f1dfc0', title: '湯けむりの郷', small: '黒月温泉', moon: '#e9b98a' },
  { bg: ['#e4dfcf', '#c3bca4'], ink: '#22201c', title: '車内では', small: 'お静かに' },
  { bg: ['#2c4a3b', '#11211a'], ink: '#e7e2c9', title: '夜の旅へ', small: '黒月線', moon: '#dfe8c4' },
];

function posters(): Texture {
  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w * 2;
  canvas.height = h * 3;
  const ctx = canvas.getContext('2d')!;
  const random = createRandom(51);
  POSTERS.forEach((poster, i) => {
    ctx.save();
    ctx.translate((i % 2) * w, Math.floor(i / 2) * h);
    ctx.beginPath();
    ctx.rect(0, 0, w, h);
    ctx.clip();
    const gradient = ctx.createLinearGradient(0, 0, 0, h);
    gradient.addColorStop(0, poster.bg[0]);
    gradient.addColorStop(1, poster.bg[1]);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, w, h);
    if (poster.moon) {
      ctx.fillStyle = poster.moon;
      ctx.beginPath();
      ctx.arc(400, 104, 62, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = poster.bg[1];
      ctx.beginPath();
      ctx.moveTo(0, h);
      for (let x = 0; x <= w; x += 32) ctx.lineTo(x, 186 + Math.sin(x * 0.013 + i) * 24 + random() * 8);
      ctx.lineTo(w, h);
      ctx.fill();
    }
    ctx.fillStyle = poster.ink;
    ctx.textBaseline = 'middle';
    ctx.font = `700 58px ${FONT}`;
    ctx.fillText(poster.title, 26, 88, 340);
    ctx.font = `500 34px ${FONT}`;
    ctx.fillText(poster.small, 28, 160, 320);
    // Water stains and torn edges.
    for (let k = 0; k < 26; k++) {
      ctx.fillStyle = `rgba(28,20,10,${random() * 0.16})`;
      ctx.beginPath();
      ctx.ellipse(random() * w, random() * h, 10 + random() * 70, 6 + random() * 36, random() * 3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(10,8,6,0.55)';
    ctx.lineWidth = 6;
    ctx.strokeRect(0, 0, w, h);
    ctx.restore();
  });
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

export function posterUv(index: number): [number, number, number, number] {
  const i = index % POSTER_COUNT;
  const u = (i % 2) / 2;
  const v = 1 - (Math.floor(i / 2) + 1) / 3;
  return [u, v, u + 0.5, v + 1 / 3];
}

/** The amber LED board above each doorway. Its clock never leaves midnight. */
function sign(): Texture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 96;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#080402';
  ctx.fillRect(0, 0, 512, 96);
  ctx.fillStyle = '#ff7a1c';
  ctx.textBaseline = 'middle';
  ctx.font = `700 56px ${FONT}`;
  ctx.fillText('終電', 26, 50);
  ctx.textAlign = 'right';
  ctx.font = '700 58px "Courier New", monospace';
  ctx.fillText('00:00', 488, 52);
  // Punch the picture into LED dots.
  ctx.fillStyle = '#080402';
  for (let x = 0; x < 512; x += 4) ctx.fillRect(x, 0, 1.4, 96);
  for (let y = 0; y < 96; y += 4) ctx.fillRect(0, y, 512, 1.4);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

/** `onLoaded` reports the share that is done, to move the loading bar. */
export async function createTrainTextures(maxSize: number, onLoaded: (ratio: number) => void): Promise<TrainTextures> {
  const names = Object.keys(SURFACE_METRES) as TrainSurface[];
  let done = 0;
  const maps = await Promise.all(names.map(async (name) => {
    const surface = await loadSurface(name, SURFACE_METRES[name], maxSize);
    onLoaded(++done / names.length);
    return surface;
  }));
  const surfaces = Object.fromEntries(names.map((name, i) => [name, maps[i]!])) as Record<TrainSurface, SurfaceMaps>;
  return { surfaces, posters: posters(), sign: sign() };
}

export async function loadCanvasFonts(extra = ''): Promise<void> {
  await Promise.all([500, 700].map((weight) => document.fonts.load(`${weight} 48px "Shippori Mincho"`, CANVAS_TEXT + extra)));
}
