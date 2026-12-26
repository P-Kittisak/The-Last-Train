import { DataTexture, LinearFilter, RGBAFormat } from 'three';
import { clamp, smoothstep } from '../core/math';

const SIZE = 128;

/** Brightness of a cheap torch at `r`, 0 in the middle and 1 at the rim: hot spot, faint reflector ring, wide dim spill. */
export function torchProfile(r: number): number {
  const spot = Math.exp(-((r / 0.38) ** 2));
  const ring = 0.1 * Math.exp(-(((r - 0.66) / 0.06) ** 2));
  return clamp(0.8 * spot + ring + 0.2 * (1 - smoothstep(0.55, 1, r)), 0, 1);
}

/** What the torch throws on a wall. Its lens is not clean and its reflector not round. */
export function createTorchBeam(): DataTexture {
  const data = new Uint8Array(SIZE * SIZE * 4);
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    const [u, v] = [(x + 0.5) / SIZE * 2 - 1, (y + 0.5) / SIZE * 2 - 1];
    const angle = Math.atan2(v, u);
    const r = Math.hypot(u, v) * (1 + 0.035 * Math.sin(angle * 3 + 0.7) + 0.02 * Math.sin(angle * 7));
    const smear = 1 - 0.13 * Math.exp(-(((u + 0.2) / 0.1) ** 2) - (((v - 0.12) / 0.3) ** 2));
    const level = torchProfile(r) * smear * 255;
    // Warm in the middle, colder towards the rim.
    const cold = smoothstep(0.2, 0.8, r);
    data.set([level * (1 - 0.16 * cold), level * (1 - 0.05 * cold), level * (0.9 + 0.1 * cold), 255], (y * SIZE + x) * 4);
  }
  const texture = new DataTexture(data, SIZE, SIZE, RGBAFormat);
  texture.minFilter = texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}
