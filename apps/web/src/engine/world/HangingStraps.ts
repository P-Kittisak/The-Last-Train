import { Euler, InstancedMesh, Matrix4, Quaternion, Vector3, type Material, type Object3D } from 'three';
import { createRandom } from '../core/math';
import { strapGeometry } from './CarMesh';
import { CAR, RAIL, SIDES } from './layout';
import { trainSway } from './trainMotion';

/** The rows of handles in one carriage, swinging with the train. */
export class HangingStraps {
  /** Extra swing, 0..1, from something passing underneath. */
  unrest = 0;
  private readonly mesh: InstancedMesh;
  private readonly straps: { position: Vector3; phase: number; loose: number }[] = [];
  private readonly matrix = new Matrix4();
  private readonly rotation = new Quaternion();
  private readonly euler = new Euler();
  private readonly one = new Vector3(1, 1, 1);

  constructor(parent: Object3D, material: Material, carZ: number, seed: number) {
    const random = createRandom(seed);
    const end = CAR.length / 2 - 0.6;
    for (const side of SIDES) {
      for (let z = -end; z <= end; z += RAIL.strapSpacing) {
        // A few are missing, as on any old train.
        if (random() < 0.08) continue;
        this.straps.push({
          position: new Vector3(side * RAIL.x, RAIL.y, carZ + z + (random() - 0.5) * 0.05),
          phase: random() * 6,
          loose: 0.7 + random() * 0.8,
        });
      }
    }
    this.mesh = new InstancedMesh(strapGeometry(), material, this.straps.length);
    this.mesh.castShadow = true;
    this.update(0);
    this.mesh.computeBoundingSphere();
    parent.add(this.mesh);
  }

  update(time: number): void {
    const sway = trainSway(time).roll * 16;
    this.straps.forEach(({ position, phase, loose }, i) => {
      const swing = sway * loose + Math.sin(time * 2.6 + phase) * 0.025 + Math.sin(time * 5.2 + position.z * 0.8) * 0.85 * this.unrest;
      this.euler.set(Math.sin(time * 1.9 + phase * 2) * 0.05, phase * 0.05, swing);
      this.mesh.setMatrixAt(i, this.matrix.compose(position, this.rotation.setFromEuler(this.euler), this.one));
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
