import {
  BoxGeometry,
  Color,
  DoubleSide,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PMREMGenerator,
  Scene,
  Vector2,
  type Texture,
  type WebGLRenderer,
  type WebGLRenderTarget,
} from 'three';
import type { SurfaceMaps } from '../render/surfaces';
import type { CarId } from '../story/ids';

import type { TrainSurface, TrainTextures } from './trainTextures';

export interface CarTheme {
  /** Colour of the light itself. */
  lamp: Color;
  /** Candela at full brightness. */
  power: number;
  wall: number;
  frame: number;
  seat: number;
  linen: number;
  surfaces: { wall: TrainSurface; panel: TrainSurface; floor: TrainSurface };
}

const COMMUTER = { wall: 'wall', panel: 'wall', floor: 'floor' } as const;

export const THEMES: Readonly<Record<CarId, CarTheme>> = {
  // Emergency lighting: everything red and hard-edged.
  passengerA: { lamp: new Color(1, 0.075, 0.05), power: 5.2, wall: 0xb9a49a, frame: 0x8fa596, seat: 0xb0a0a0, linen: 0xc8c0b0, surfaces: COMMUTER },
  // Ordinary tubes that are giving up: cold, uneven, mostly dark.
  passengerB: { lamp: new Color(0.72, 0.95, 0.86), power: 1.9, wall: 0xb4beb0, frame: 0x7f9a88, seat: 0x8fa0b8, linen: 0xc8c0b0, surfaces: COMMUTER },
  // Oil-lamp amber over dark veneer.
  dining: { lamp: new Color(1, 0.55, 0.24), power: 2.3, wall: 0x9a8a72, frame: 0x8a7350, seat: 0x7a3a34, linen: 0xcfc6b2, surfaces: { wall: 'wall', panel: 'wood', floor: 'carpet' } },
  // Nothing but your own torch and one bad tube.
  storage: { lamp: new Color(0.62, 0.8, 1), power: 1.5, wall: 0x7d8580, frame: 0x6c7772, seat: 0x777777, linen: 0x9a9284, surfaces: { wall: 'metal', panel: 'metal', floor: 'floor' } },
  // Hospital green.
  medical: { lamp: new Color(0.7, 1, 0.78), power: 2.7, wall: 0xb8c4b4, frame: 0x9fb0a4, seat: 0x9aa39a, linen: 0xd2d2c8, surfaces: { wall: 'wall', panel: 'tile', floor: 'tile' } },
  // The carriage from 1986, still lit by bulbs.
  lastCar: { lamp: new Color(1, 0.42, 0.16), power: 2.1, wall: 0xa08a66, frame: 0x80694a, seat: 0x6a7c5c, linen: 0xc8c0b0, surfaces: { wall: 'wood', panel: 'wood', floor: 'floor' } },
  firstClass: { lamp: new Color(1, 0.66, 0.36), power: 3, wall: 0xb8a488, frame: 0xa88a4e, seat: 0x7d2226, linen: 0xe0d9c8, surfaces: { wall: 'wall', panel: 'wood', floor: 'carpet' } },
  cab: { lamp: new Color(1, 0.2, 0.1), power: 1.7, wall: 0x75807a, frame: 0x66756c, seat: 0x555555, linen: 0x999999, surfaces: { wall: 'metal', panel: 'metal', floor: 'floor' } },
};

export interface CarMaterials {
  floor: MeshStandardMaterial;
  ceiling: MeshStandardMaterial;
  wall: MeshStandardMaterial;
  /** Lower half of the walls. */
  panel: MeshStandardMaterial;
  wood: MeshStandardMaterial;
  linen: MeshStandardMaterial;
  frame: MeshStandardMaterial;
  chrome: MeshStandardMaterial;
  seat: MeshStandardMaterial;
  dark: MeshStandardMaterial;
  strap: MeshStandardMaterial;
  warning: MeshStandardMaterial;
  glass: MeshStandardMaterial;
  poster: MeshStandardMaterial;
  sign: MeshBasicMaterial;
  /** Small indicator lamps. */
  glow: MeshBasicMaterial;
  brake: MeshStandardMaterial;
}

/** A tiny lit box used as the reflection for one carriage: lamp strip above, night outside. */
function reflection(renderer: WebGLRenderer, theme: CarTheme): WebGLRenderTarget {
  const scene = new Scene();
  scene.background = new Color(0x020203);
  const strip = (color: Color, w: number, h: number, d: number, x: number, y: number, z: number): void => {
    const mesh = new Mesh(new BoxGeometry(w, h, d), new MeshBasicMaterial({ color }));
    mesh.position.set(x, y, z);
    scene.add(mesh);
  };
  // Slightly paler than the lamps, so bare metal keeps a white-hot edge.
  const glow = theme.lamp.clone().lerp(new Color(1, 1, 1), 0.12).multiplyScalar(9);
  for (let z = -6; z <= 6; z += 3) strip(glow, 0.35, 0.08, 1.4, 0, 2.2, z);
  for (const x of [-3, 3]) strip(new Color(0.02, 0.03, 0.05), 0.1, 1.2, 14, x, 0.6, 0);
  strip(new Color(0.012, 0.01, 0.01), 5, 0.1, 14, 0, -1.6, 0);
  const generator = new PMREMGenerator(renderer);
  const target = generator.fromScene(scene, 0.02, 0.1, 30);
  generator.dispose();
  scene.traverse((o) => {
    if (o instanceof Mesh) {
      o.geometry.dispose();
      (o.material as MeshBasicMaterial).dispose();
    }
  });
  return target;
}

export function createCarMaterials(
  renderer: WebGLRenderer,
  textures: TrainTextures,
  theme: CarTheme,
): { materials: CarMaterials; envMap: Texture; dispose: () => void } {
  const target = reflection(renderer, theme);
  const envMap: Texture = target.texture;
  const surface = (maps: SurfaceMaps, relief: number, extra: ConstructorParameters<typeof MeshStandardMaterial>[0]) =>
    new MeshStandardMaterial({ ...maps, normalScale: new Vector2(relief, relief), envMap, ...extra });
  const plain = (extra: ConstructorParameters<typeof MeshStandardMaterial>[0]) => new MeshStandardMaterial({ envMap, ...extra });

  const materials: CarMaterials = {
    floor: surface(textures.surfaces[theme.surfaces.floor], 0.9, { metalness: 0, envMapIntensity: theme.surfaces.floor === 'carpet' ? 0.05 : 0.35 }),
    ceiling: surface(textures.surfaces.wall, 0.5, { metalness: 0, color: new Color(theme.wall).multiplyScalar(0.55), envMapIntensity: 0.1 }),
    wall: surface(textures.surfaces[theme.surfaces.wall], 0.8, { metalness: 0, color: theme.wall, envMapIntensity: 0.3 }),
    panel: surface(textures.surfaces[theme.surfaces.panel], 0.8, { metalness: 0, color: theme.surfaces.panel === theme.surfaces.wall ? theme.wall : 0xb8b0a4, envMapIntensity: 0.4 }),
    wood: surface(textures.surfaces.wood, 0.8, { metalness: 0, color: 0xa89c90, envMapIntensity: 0.45 }),
    linen: surface(textures.surfaces.linen, 0.8, { metalness: 0, color: theme.linen, envMapIntensity: 0.08, side: DoubleSide }),
    frame: surface(textures.surfaces.metal, 0.7, { metalness: 0.6, color: theme.frame, envMapIntensity: 0.8 }),
    chrome: plain({ color: 0xb8bcc0, metalness: 1, roughness: 0.24, envMapIntensity: 1.3 }),
    seat: surface(textures.surfaces.seat, 1, { metalness: 0, color: theme.seat, envMapIntensity: 0.15 }),
    dark: plain({ color: 0x121314, metalness: 0.2, roughness: 0.7, envMapIntensity: 0.3 }),
    strap: plain({ color: 0x1c1a19, metalness: 0, roughness: 0.42, envMapIntensity: 0.8 }),
    warning: plain({ color: 0xa88a2c, metalness: 0, roughness: 0.6, envMapIntensity: 0.3 }),
    glass: plain({ color: 0x0c1012, metalness: 0, roughness: 1, roughnessMap: textures.surfaces.floor.roughnessMap, transparent: true, opacity: 0.3, envMapIntensity: 1.6, depthWrite: false }),
    poster: plain({ map: textures.posters, emissiveMap: textures.posters, emissive: 0xffffff, emissiveIntensity: 0.16, roughness: 0.55, envMapIntensity: 0.4 }),
    sign: new MeshBasicMaterial({ map: textures.sign }),
    glow: new MeshBasicMaterial({ color: new Color(1.6, 0.8, 0.24) }),
    brake: plain({ color: 0xa01008, metalness: 0, roughness: 0.32, envMapIntensity: 0.9 }),
  };
  return {
    materials,
    envMap,
    dispose: () => {
      for (const material of Object.values(materials)) material.dispose();
      target.dispose();
    },
  };
}
