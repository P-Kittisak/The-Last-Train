import { Box3, Mesh, MeshBasicMaterial, type Material } from 'three';
import { describe, expect, it } from 'vitest';
import { buildCarMesh, buildGangwayMesh, strapGeometry } from '../src/engine/world/CarMesh';
import { CAR } from '../src/engine/world/layout';
import { CAR_IDS } from '../src/engine/story/ids';
import { PLANS } from '../src/engine/world/plans';
import type { CarMaterials } from '../src/engine/world/trainMaterials';

/** Any key yields a material, so new materials need no change here. */
const names = ['floor', 'ceiling', 'wall', 'frame', 'chrome', 'seat', 'dark', 'strap', 'warning', 'glass', 'poster', 'sign', 'panel', 'wood', 'linen', 'glow', 'brake'];
const materials = Object.fromEntries(names.map((n) => [n, new MeshBasicMaterial() as Material])) as unknown as CarMaterials;

describe('carriage geometry', () => {
  it.each(CAR_IDS)('builds %s at the expected size from few draw calls', (id) => {
    const car = buildCarMesh(materials, PLANS[id], 0);
    const size = new Box3().setFromObject(car);
    expect(size.max.z).toBeCloseTo(CAR.length / 2 + CAR.wall, 1);
    expect(size.min.z).toBeCloseTo(-CAR.length / 2 - CAR.wall, 0);
    expect(car.children.length).toBeLessThanOrEqual(names.length);
  });
  it('contains no broken vertices', () => {
    for (const group of [...CAR_IDS.map((id) => buildCarMesh(materials, PLANS[id], 1)), buildGangwayMesh(materials)]) {
      group.traverse((o) => {
        if (!(o instanceof Mesh)) return;
        for (const name of ['position', 'normal', 'uv']) {
          const { array } = o.geometry.getAttribute(name);
          expect(array.length).toBeGreaterThan(0);
          expect(array.every(Number.isFinite)).toBe(true);
        }
      });
    }
  });
  it('hangs straps below their pivot', () => {
    const geometry = strapGeometry();
    geometry.computeBoundingBox();
    expect(geometry.boundingBox!.max.y).toBeLessThanOrEqual(0.001);
  });
});
