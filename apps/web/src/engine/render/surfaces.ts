import { RepeatWrapping, SRGBColorSpace, Texture, TextureLoader } from 'three';
import { asset } from '../core/assets';

/** Baked photo-scan surfaces in public/textures. */
export type SurfaceName = 'floor' | 'wall' | 'metal' | 'seat' | 'ballast' | 'leaves' | 'bark' | 'concrete' | 'tile' | 'wood' | 'carpet' | 'linen';

export interface SurfaceMaps {
  map: Texture;
  normalMap: Texture;
  /** Roughness in green, metalness in blue. */
  roughnessMap: Texture;
  metalnessMap: Texture;
}

const loader = new TextureLoader();

/** Phones hold a quarter of the pixels: shrink while decoding, before anything reaches the graphics card. */
async function loadImage(url: string, maxSize: number): Promise<Texture> {
  const texture = await loader.loadAsync(url);
  const image = texture.image as HTMLImageElement;
  if (image.width <= maxSize) return texture;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = maxSize;
  canvas.getContext('2d')!.drawImage(image, 0, 0, maxSize, maxSize);
  texture.dispose();
  const small = new Texture(canvas);
  small.needsUpdate = true;
  return small;
}

/** Loads one surface. `metres` is how much of the world one tile covers. */
export async function loadSurface(name: SurfaceName, metres: number, maxSize = 1024): Promise<SurfaceMaps> {
  const [map, normalMap, packed] = (await Promise.all(
    ['color.webp', 'normal.jpg', 'surface.jpg'].map((file) => loadImage(asset(`textures/${name}_${file}`), maxSize)),
  )) as [Texture, Texture, Texture];
  map.colorSpace = SRGBColorSpace;
  for (const texture of [map, normalMap, packed]) {
    texture.wrapS = texture.wrapT = RepeatWrapping;
    texture.repeat.setScalar(1 / metres);
    texture.anisotropy = 8;
  }
  return { map, normalMap, roughnessMap: packed, metalnessMap: packed };
}
