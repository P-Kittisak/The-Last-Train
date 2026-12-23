import { InstancedMesh, Light, Material, Mesh, Texture, type Object3D } from 'three';

/** Frees every GPU resource reachable from a scene. */
export function disposeScene(root: Object3D): void {
  const materials = new Set<Material>();
  root.traverse((object) => {
    if (object instanceof Light) object.dispose();
    if (!(object instanceof Mesh)) return;
    object.geometry.dispose();
    if (object instanceof InstancedMesh) object.dispose();
    for (const material of [object.material].flat() as Material[]) materials.add(material);
  });
  for (const material of materials) {
    for (const value of Object.values(material)) if (value instanceof Texture) value.dispose();
    material.dispose();
  }
  root.clear();
}
