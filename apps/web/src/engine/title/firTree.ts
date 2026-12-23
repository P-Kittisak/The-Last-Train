import {
  BufferAttribute, BufferGeometry, CanvasTexture, CylinderGeometry, SRGBColorSpace, Vector3, type Texture,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createRandom } from '../core/math';

/** One drooping spruce bough, root on the left edge, painted needle by needle. */
export function firBranchTexture(): Texture {
  const [w, h] = [512, 256];
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const random = createRandom(77);
  const line = (x0: number, y0: number, x1: number, y1: number, width: number, style: string): void => {
    ctx.strokeStyle = style;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
  };
  const twig = (x: number, y: number, angle: number, length: number): void => {
    const [dx, dy] = [Math.cos(angle), Math.sin(angle)];
    line(x, y, x + dx * length, y + dy * length, 2.2, '#3b3026');
    for (let d = 0; d < length; d += 1.7) {
      for (const side of [-1, 1]) {
        const a = angle + side * (0.75 + random() * 0.35);
        const n = (9 + random() * 7) * (1 - (d / length) * 0.45);
        const light = 58 + random() * 58;
        const [px, py] = [x + dx * d, y + dy * d];
        line(px, py, px + Math.cos(a) * n, py + Math.sin(a) * n, 1.5, `rgb(${light * 0.62},${light},${light * 0.74})`);
      }
    }
  };
  for (let t = 0.04; t < 0.95; t += 0.052) {
    const reach = 118 * Math.sin(Math.min(1, t * 2.6) * Math.PI * 0.5) * (1 - t * 0.72);
    for (const side of [-1, 1]) twig(t * w, h / 2, side * (0.78 - t * 0.25 + random() * 0.16), reach * (0.82 + random() * 0.3));
  }
  twig(0, h / 2, 0, w - 16);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/** Whorls of drooping boughs around a 12 m trunk, as crossed-over bent cards. */
export function firFoliage(seed: number): BufferGeometry {
  const random = createRandom(seed);
  const position: number[] = [];
  const normal: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  const out = new Vector3();
  const side = new Vector3();
  const n = new Vector3();
  const height = 12;
  for (let y = 1.3; y < height - 0.1; y += 0.34 + (1 - y / height) * 0.2) {
    const taper = 1 - y / height;
    const length = 2.75 * taper ** 0.82 + 0.28;
    const count = taper > 0.25 ? 6 : 4;
    const spin = random() * 6.3;
    for (let k = 0; k < count; k++) {
      if (random() < 0.07) continue;
      const angle = spin + (k / count) * Math.PI * 2 + (random() - 0.5) * 0.5;
      const reach = length * (0.78 + random() * 0.4);
      const half = reach * 0.3 + 0.06;
      const roll = (random() - 0.5) * 0.9;
      const droop = 0.2 + taper * 0.28 + random() * 0.14;
      out.set(Math.cos(angle), 0, Math.sin(angle));
      side.set(-out.z, Math.sin(roll), out.x).normalize();
      n.copy(out).multiplyScalar(0.7).setY(0.75).normalize();
      const start = position.length / 3;
      // Three rows: root, bend, tip.
      for (const [t, drop] of [[0, 0], [0.5, 0.32], [1, 1]] as const) {
        for (const s of [-1, 1]) {
          position.push(
            out.x * reach * t + side.x * half * s,
            y - drop * droop * reach + 0.12 * reach * t * (1 - t) + side.y * half * s,
            out.z * reach * t + side.z * half * s,
          );
          normal.push(n.x, n.y, n.z);
          uv.push(t, s * 0.5 + 0.5);
        }
      }
      for (const r of [0, 2]) index.push(start + r, start + r + 2, start + r + 1, start + r + 1, start + r + 2, start + r + 3);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normal), 3));
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  geometry.setIndex(index);
  return geometry;
}

export function firTrunk(): BufferGeometry {
  const lower = new CylinderGeometry(0.1, 0.24, 7, 9, 1, true).translate(0, 3.5, 0);
  const upper = new CylinderGeometry(0.015, 0.1, 5, 6, 1, true).translate(0, 9.5, 0);
  const merged = mergeGeometries([lower, upper]);
  lower.dispose();
  upper.dispose();
  return merged;
}
