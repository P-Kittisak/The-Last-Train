import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CylinderGeometry,
  Mesh,
  Quaternion,
  Vector3,
  type Material,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export type Point = readonly [x: number, y: number, z: number];

const UP = new Vector3(0, 1, 0);

/** Collects simple shapes that share a material and turns them into a single draw call. */
export class GeometryBatch {
  private readonly parts: BufferGeometry[] = [];

  /** Axis-aligned box from two opposite corners, with texture coordinates in metres. */
  box(a: Point, b: Point): this {
    const w = Math.abs(b[0] - a[0]);
    const h = Math.abs(b[1] - a[1]);
    const d = Math.abs(b[2] - a[2]);
    const geometry = new BoxGeometry(w, h, d);
    const uv = geometry.getAttribute('uv') as BufferAttribute;
    const cx = (a[0] + b[0]) / 2;
    const cy = (a[1] + b[1]) / 2;
    const cz = (a[2] + b[2]) / 2;
    const position = geometry.getAttribute('position');
    // Project from world position, so textures run on across neighbouring boxes.
    for (let i = 0; i < uv.count; i++) {
      const x = position.getX(i) + cx;
      const y = position.getY(i) + cy;
      const z = position.getZ(i) + cz;
      const face = Math.floor(i / 8);
      if (face === 0) uv.setXY(i, z, y);
      else if (face === 1) uv.setXY(i, x, z);
      else uv.setXY(i, x, y);
    }
    geometry.translate(cx, cy, cz);
    this.parts.push(geometry);
    return this;
  }

  /** Round bar between two points. */
  bar(from: Point, to: Point, radius: number, segments = 8): this {
    const start = new Vector3(...from);
    const direction = new Vector3(...to).sub(start);
    const length = direction.length();
    const geometry = new CylinderGeometry(radius, radius, length, segments);
    geometry.applyQuaternion(new Quaternion().setFromUnitVectors(UP, direction.clone().normalize()));
    const middle = start.addScaledVector(direction, 0.5);
    geometry.translate(middle.x, middle.y, middle.z);
    this.parts.push(geometry);
    return this;
  }

  /** Flat quad, corners counter-clockwise as seen from the front: bl, br, tr, tl. */
  quad(corners: readonly [Point, Point, Point, Point], uv: readonly [u0: number, v0: number, u1: number, v1: number]): this {
    const [bl, br, tr, tl] = corners;
    const [u0, v0, u1, v1] = uv;
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array([...bl, ...br, ...tr, ...tl]), 3));
    geometry.setAttribute('uv', new BufferAttribute(new Float32Array([u0, v0, u1, v0, u1, v1, u0, v1]), 2));
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    geometry.computeVertexNormals();
    this.parts.push(geometry);
    return this;
  }

  add(geometry: BufferGeometry): this {
    this.parts.push(geometry);
    return this;
  }

  get empty(): boolean {
    return this.parts.length === 0;
  }

  geometry(): BufferGeometry {
    const merged = mergeGeometries(this.parts, false);
    for (const part of this.parts) part.dispose();
    this.parts.length = 0;
    return merged;
  }

  build(material: Material): Mesh {
    const mesh = new Mesh(this.geometry(), material);
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    mesh.matrixAutoUpdate = false;
    return mesh;
  }
}
