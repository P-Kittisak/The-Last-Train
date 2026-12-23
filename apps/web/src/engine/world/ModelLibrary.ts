import {
  Euler, Group, InstancedMesh, Matrix4, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, Quaternion, Vector3, type BufferGeometry, type Object3D, type Texture,
} from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { asset } from '../core/assets';
import { addHair } from '../render/hair';
import type { CarPlan, ModelName } from './plans';

export type PersonName = 'conductor' | 'salaryman' | 'woman' | 'oldwoman' | 'schoolgirl' | 'child' | 'faceless' | 'sleeper' | 'lostchild';

interface Part {
  geometry: BufferGeometry;
  material: MeshStandardMaterial;
  matrix: Matrix4;
}

export interface Placement {
  model: ModelName;
  x: number;
  y?: number;
  z: number;
  ry?: number;
  scale?: number;
}

/** Loads every GLB once and hands out copies that share geometry and textures. */
export class ModelLibrary {
  private readonly models = new Map<ModelName, Part[]>();
  readonly people = new Map<PersonName, GLTF>();
  private readonly tinted = new Map<string, MeshStandardMaterial>();

  static async load(models: readonly ModelName[], people: readonly PersonName[], strands: number, textureSize: number, onLoaded: (ratio: number) => void): Promise<ModelLibrary> {
    const library = new ModelLibrary();
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    let done = 0;
    const step = <T>(value: T): T => {
      onLoaded(++done / (models.length + people.length));
      return value;
    };
    await Promise.all([
      ...models.map(async (name) => library.models.set(name, partsOf(step(await loader.loadAsync(asset(`models/${name}.glb`)))))),
      ...people.map(async (name) => {
        const gltf = step(await loader.loadAsync(asset(`models/person_${name}.glb`)));
        addHair(gltf.scene, strands);
        if (textureSize < 1024) await shrinkTextures(gltf.scene, 0.5);
        library.people.set(name, gltf);
      }),
    ]);
    return library;
  }

  /** All fixed models of a carriage: one instanced mesh per part. */
  furnish(plan: CarPlan, envMap: Texture): Group {
    const group = new Group();
    const byModel = new Map<ModelName, Placement[]>();
    for (const f of plan.furniture) {
      if (f.kind !== 'model') continue;
      byModel.set(f.model, [...(byModel.get(f.model) ?? []), f]);
    }
    for (const [model, places] of byModel) {
      for (const part of this.parts(model)) {
        const mesh = new InstancedMesh(part.geometry, this.material(part, envMap), places.length);
        places.forEach((place, i) => mesh.setMatrixAt(i, matrixOf(place).multiply(part.matrix)));
        mesh.castShadow = mesh.receiveShadow = true;
        mesh.computeBoundingSphere();
        mesh.name = model;
        group.add(mesh);
      }
    }
    return group;
  }

  /** A single copy, for things that can be picked up. */
  single(model: ModelName, envMap: Texture, scale = 1): Group {
    const group = new Group();
    for (const part of this.parts(model)) {
      const mesh = new Mesh(part.geometry, this.material(part, envMap));
      mesh.applyMatrix4(part.matrix);
      mesh.castShadow = mesh.receiveShadow = true;
      group.add(mesh);
    }
    group.scale.setScalar(scale);
    return group;
  }

  private parts(model: ModelName): Part[] {
    const parts = this.models.get(model);
    if (!parts) throw new Error(`Model ${model} was not loaded`);
    return parts;
  }

  /** Metal needs something to reflect, and every carriage has its own surroundings. */
  private material(part: Part, envMap: Texture): MeshStandardMaterial {
    const key = `${part.material.uuid}/${envMap.uuid}`;
    let material = this.tinted.get(key);
    if (!material) {
      material = part.material.clone();
      material.envMap = envMap;
      material.envMapIntensity = 0.5;
      this.tinted.set(key, material);
    }
    return material;
  }
}

function partsOf(gltf: GLTF): Part[] {
  gltf.scene.updateMatrixWorld(true);
  const parts: Part[] = [];
  gltf.scene.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    clearGlass(o.material as MeshStandardMaterial);
    parts.push({ geometry: o.geometry as BufferGeometry, material: o.material as MeshStandardMaterial, matrix: o.matrixWorld.clone() });
  });
  return parts;
}

/** Halves the pictures on somebody, which quarters the memory they take. */
async function shrinkTextures(person: Object3D, scale: number): Promise<void> {
  const textures = new Set<Texture>();
  person.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    const { map, normalMap, roughnessMap, metalnessMap, emissiveMap } = o.material as MeshStandardMaterial;
    for (const t of [map, normalMap, roughnessMap, metalnessMap, emissiveMap]) if (t) textures.add(t);
  });
  const done = new Map<unknown, ImageBitmap>();
  for (const texture of textures) {
    const image = texture.image as ImageBitmap;
    let small = done.get(image);
    if (!small) {
      small = await createImageBitmap(image, { resizeWidth: Math.max(1, image.width * scale), resizeHeight: Math.max(1, image.height * scale), resizeQuality: 'high', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
      done.set(image, small);
    }
    texture.image = small;
    texture.needsUpdate = true;
  }
  for (const image of done.keys()) if (image instanceof ImageBitmap) image.close();
}

/** Real refraction draws the whole carriage a second time. Plain see-through glass looks the same in the dark. */
function clearGlass(material: MeshStandardMaterial): void {
  if (!(material instanceof MeshPhysicalMaterial) || material.transmission === 0) return;
  material.transmission = 0;
  material.transparent = true;
  material.opacity = 0.45;
  material.depthWrite = false;
}

const matrixOf = ({ x, y = 0, z, ry = 0, scale = 1 }: Placement): Matrix4 =>
  new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromEuler(new Euler(0, ry, 0)), new Vector3(scale, scale, scale));
