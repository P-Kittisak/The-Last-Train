import {
  AdditiveBlending, BufferAttribute, BufferGeometry, CanvasTexture, DoubleSide, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, Points,
  ShaderMaterial, SRGBColorSpace, Vector3, type Scene, type Texture,
} from 'three';
import { createRandom } from '../core/math';
import { DOCUMENT_IDS, PROP_IDS, type DocumentId, type PropId } from '../story/ids';
import { PAPER_TITLES } from './papers';
import { GeometryBatch } from './GeometryBatch';
import type { TrainLayout } from './layout';
import type { ModelLibrary } from './ModelLibrary';
import { Actor } from './people';
import { PROP_PLACES, type PropLook } from './places';
import { FONT } from './trainTextures';
import type { CarMaterials } from './trainMaterials';

export interface CarLook {
  materials: CarMaterials;
  envMap: Texture;
}

const GRID = 4;
const CELL = 512;
function paperAtlas(): Texture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = GRID * CELL;
  const ctx = canvas.getContext('2d')!;
  DOCUMENT_IDS.forEach((id, i) => {
    const { title, paper, ink, landscape } = PAPER_TITLES[id];
    const random = createRandom(90 + i);
    ctx.save();
    ctx.translate((i % GRID) * CELL, Math.floor(i / GRID) * CELL);
    ctx.beginPath();
    ctx.rect(0, 0, CELL, CELL);
    ctx.clip();
    ctx.fillStyle = paper;
    ctx.fillRect(0, 0, CELL, CELL);
    // The cell is square but the sheet is not: draw stretched so letters keep their shape.
    ctx.scale(landscape ? 0.64 : 1, landscape ? 1 : 0.7);
    const [w, h] = landscape ? [CELL / 0.64, CELL] : [CELL, CELL / 0.7];
    ctx.fillStyle = ink;
    ctx.textBaseline = 'top';
    let size = 74;
    do ctx.font = `700 ${--size}px ${FONT}`; while (ctx.measureText(title).width > w - 80 && size > 20);
    ctx.fillText(title, 40, 44);
    ctx.fillRect(40, 60 + size, w - 80, 3);
    ctx.globalAlpha = 0.72;
    for (let y = 92 + size; y < h - 60; y += 34) {
      let x = 40;
      const end = w - 40 - random() * 160;
      // Handwriting from afar: short uneven strokes.
      while (x < end) {
        const run = 8 + random() * 20;
        ctx.fillRect(x, y + random() * 4, run, 3 + random() * 2);
        if (random() < 0.7) ctx.fillRect(x + run * 0.4, y - 7 + random() * 4, 3, 14 + random() * 6);
        x += run + 6 + random() * 8;
      }
    }
    ctx.globalAlpha = 1;
    for (let k = 0; k < 22; k++) {
      ctx.fillStyle = `rgba(64,38,14,${random() * 0.13})`;
      ctx.beginPath();
      ctx.ellipse(random() * w, random() * h, 20 + random() * 110, 14 + random() * 70, random() * 3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(40,24,8,0.4)';
    ctx.lineWidth = 12;
    ctx.strokeRect(0, 0, w, h);
    ctx.restore();
  });
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

function machineScreen(): Texture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 320;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#0c2a22';
  ctx.fillRect(0, 0, 256, 320);
  ctx.fillStyle = '#9fe8c4';
  ctx.textAlign = 'center';
  ctx.font = `700 40px ${FONT}`;
  ctx.fillText('精算機', 128, 58);
  ctx.font = `500 26px ${FONT}`;
  ctx.fillText('きっぷ', 128, 104);
  ctx.strokeStyle = '#9fe8c4';
  for (let y = 0; y < 3; y++) for (let x = 0; x < 2; x++) ctx.strokeRect(26 + x * 106, 136 + y * 58, 96, 44);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

interface View {
  object: Group;
  actor: Actor | null;
}

/** Everything the player can touch, apart from doors: pictures of the props the story knows about. */
export class PropViews {
  private readonly views = new Map<PropId, View>();
  private readonly atlas = paperAtlas();
  private readonly paper = new MeshStandardMaterial({ map: this.atlas, roughness: 0.9, side: DoubleSide, emissive: 0xffffff, emissiveMap: this.atlas, emissiveIntensity: 0.035 });
  private readonly glints: Points;
  private readonly glintIds: PropId[] = PROP_IDS.filter((id) => PROP_PLACES[id].glint);
  private readonly glintTime = { value: 0 };
  private readonly screen = new MeshBasicMaterial({ map: machineScreen() });

  constructor(scene: Scene, layout: TrainLayout, looks: ReadonlyMap<string, CarLook>, library: ModelLibrary) {
    for (const id of PROP_IDS) {
      const place = PROP_PLACES[id];
      const car = layout.cars.find((c) => c.id === place.car);
      if (!car || place.look.kind === 'none') continue;
      const look = looks.get(car.id)!;
      const object = new Group();
      const [x, y, z] = place.at;
      object.position.set(x, y, car.z + z);
      const actor = this.build(object, place.look, look, library);
      object.name = id;
      scene.add(object);
      this.views.set(id, { object, actor });
    }
    this.glints = this.buildGlints(layout);
    scene.add(this.glints);
  }

  actor(id: PropId): Actor | null {
    return this.views.get(id)?.actor ?? null;
  }

  object(id: PropId): Group | null {
    return this.views.get(id)?.object ?? null;
  }

  update(delta: number, time: number, eye: Vector3, visible: (id: PropId) => boolean, touchable: (id: PropId) => boolean): void {
    for (const [id, { object, actor }] of this.views) {
      const near = Math.abs(object.position.z - eye.z) < 24;
      object.visible = near && visible(id);
      if (!actor || !object.visible) continue;
      const { look } = PROP_PLACES[id];
      if (look.kind === 'person' && look.watches) actor.gaze = eye.distanceToSquared(object.position) < 12 ? eye : null;
      actor.update(delta, eye);
    }
    this.glintTime.value = time;
    const shown = this.glints.geometry.getAttribute('shown') as BufferAttribute;
    this.glintIds.forEach((id, i) => shown.setX(i, visible(id) && touchable(id) ? 1 : 0));
    shown.needsUpdate = true;
  }

  private build(object: Group, look: PropLook, car: CarLook, library: ModelLibrary): Actor | null {
    switch (look.kind) {
      case 'model': {
        const model = library.single(look.model, car.envMap, look.scale);
        model.rotation.y = look.ry ?? 0;
        model.position.y = look.dy ?? 0;
        object.add(model);
        return null;
      }
      case 'paper': {
        const mesh = new Mesh(this.sheet(look.document, look.width, look.height), this.paper);
        if (look.wall === 'left') mesh.rotation.y = Math.PI / 2;
        else if (look.wall === 'right') mesh.rotation.y = -Math.PI / 2;
        else if (look.wall === 'back') mesh.rotation.y = Math.PI;
        else if (!look.wall) mesh.rotation.set(-Math.PI / 2, 0, look.ry ?? 0);
        mesh.receiveShadow = true;
        object.add(mesh);
        return null;
      }
      case 'person': {
        const actor = new Actor(library.people.get(look.person)!, car.envMap, look.shadow);
        // Props are placed by their middle, people by their feet.
        actor.root.position.y = -object.position.y + (look.y ?? 0);
        actor.root.rotation.y = look.yaw;
        actor.play(look.clip, 0);
        object.add(actor.root);
        return actor;
      }
      case 'shape':
        object.add(this.shape(look.shape, car));
        object.rotation.y = look.ry ?? 0;
        return null;
      case 'none':
        return null;
    }
  }

  private sheet(id: DocumentId, width: number, height: number): PlaneGeometry {
    const geometry = new PlaneGeometry(width, height, 6, 8);
    const i = DOCUMENT_IDS.indexOf(id);
    const uv = geometry.getAttribute('uv');
    const position = geometry.getAttribute('position');
    for (let k = 0; k < uv.count; k++) {
      const [u, v] = [uv.getX(k), uv.getY(k)];
      uv.setXY(k, ((i % GRID) + u) / GRID, 1 - (Math.floor(i / GRID) + 1 - v) / GRID);
      // Old paper never lies flat.
      position.setZ(k, 0.002 + Math.max(0, u - 0.7) * Math.max(0, 0.4 - v) * width * 0.9);
    }
    geometry.computeVertexNormals();
    return geometry;
  }

  private shape(kind: Extract<PropLook, { kind: 'shape' }>['shape'], { materials: m }: CarLook): Group {
    const group = new Group();
    const parts = new Map<keyof CarMaterials, GeometryBatch>();
    const on = (key: keyof CarMaterials): GeometryBatch => {
      let batch = parts.get(key);
      if (!batch) parts.set(key, (batch = new GeometryBatch()));
      return batch;
    };
    switch (kind) {
      case 'machine': {
        on('frame').box([-0.3, -0.95, -0.25], [0.3, 0.72, 0.18]).box([-0.3, -0.2, 0.18], [0.3, -0.14, 0.27]);
        on('dark').box([-0.22, -0.05, 0.18], [0.22, 0.52, 0.186]).box([-0.12, -0.42, 0.18], [0.12, -0.34, 0.187]);
        on('warning').box([-0.3, 0.6, 0.18], [0.3, 0.72, 0.19]);
        on('chrome').box([0.14, -0.13, 0.182], [0.2, -0.09, 0.2]);
        const screen = new Mesh(new PlaneGeometry(0.4, 0.5), this.screen);
        screen.position.set(0, 0.235, 0.189);
        group.add(screen);
        break;
      }
      case 'phone':
        on('dark').box([-0.037, -0.012, -0.077], [0.037, -0.004, 0.077]);
        on('glow').box([-0.032, -0.004, -0.07], [0.032, -0.003, 0.07]);
        break;
      case 'fuse':
        on('linen').bar([0, 0, -0.045], [0, 0, 0.045], 0.018, 16);
        on('chrome').bar([0, 0, -0.065], [0, 0, -0.045], 0.02, 16).bar([0, 0, 0.045], [0, 0, 0.065], 0.02, 16);
        break;
      case 'comb':
        on('brake').box([-0.07, -0.028, 0.012], [0.07, -0.022, 0.035]);
        for (let i = 0; i < 22; i++) on('brake').box([-0.068 + i * 0.0063, -0.027, -0.03], [-0.065 + i * 0.0063, -0.023, 0.014]);
        on('warning').box([-0.03, -0.022, 0.018], [0.03, -0.021, 0.03]);
        break;
      case 'bell':
        on('linen').box([-0.05, -0.08, -0.03], [0.05, 0.08, 0]);
        on('chrome').bar([0, 0, 0], [0, 0, 0.008], 0.034, 24);
        on('brake').bar([0, 0, 0.004], [0, 0, 0.018], 0.024, 24);
        break;
      case 'intercom':
        on('frame').box([-0.1, -0.13, -0.03], [0.1, 0.13, 0.012]);
        for (let i = 0; i < 6; i++) on('dark').box([-0.065, 0.01 + i * 0.016, 0.012], [0.065, 0.017 + i * 0.016, 0.014]);
        on('chrome').bar([-0.03, -0.07, 0.01], [-0.03, -0.07, 0.022], 0.02, 20);
        on('glow').bar([0.05, -0.07, 0.01], [0.05, -0.07, 0.018], 0.009, 14);
        break;
      case 'musicbox':
        on('wood').box([-0.15, -0.1, -0.1], [0.15, -0.02, 0.1]).box([-0.15, -0.02, -0.1], [0.15, 0.13, -0.085]);
        on('dark').box([-0.13, -0.022, -0.08], [0.13, -0.018, 0.085]);
        on('warning').bar([-0.09, 0.0, 0], [0.09, 0.0, 0], 0.024, 24).box([-0.1, -0.018, 0.035], [0.1, -0.012, 0.07]);
        on('chrome').bar([0.15, -0.05, 0.02], [0.19, -0.05, 0.02], 0.006, 8).bar([0.19, -0.05, 0.02], [0.19, -0.01, 0.02], 0.006, 8);
        break;
      case 'hook':
        on('dark').box([-0.05, 0.06, -0.03], [0.05, 0.12, -0.015]);
        on('chrome').bar([0, 0.08, -0.02], [0, 0.07, 0.03], 0.006, 8).bar([0, 0.07, 0.03], [0, 0.095, 0.036], 0.006, 8);
        on('warning').bar([0, 0.05, 0.02], [0, -0.06, 0.02], 0.006, 8).box([-0.001, -0.06, 0.018], [0.026, -0.03, 0.022]).box([-0.03, 0.01, 0.017], [0.03, 0.06, 0.023]);
        break;
    }
    for (const [key, batch] of parts) group.add(batch.build(m[key]));
    return group;
  }

  private buildGlints(layout: TrainLayout): Points {
    const position: number[] = [];
    for (const id of this.glintIds) {
      const { at, car, half } = PROP_PLACES[id];
      const z = layout.cars.find((c) => c.id === car)?.z ?? 1e4;
      // On the side that faces the aisle, or on top of small things.
      const toAisle = Math.abs(at[0]) > 0.5 && half[1] > 0.1 ? -Math.sign(at[0]) * (half[0] + 0.02) : 0;
      position.push(at[0] + toAisle, at[1] + (toAisle ? 0 : half[1] + 0.02), z + at[2]);
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
    geometry.setAttribute('shown', new BufferAttribute(new Float32Array(this.glintIds.length), 1));
    const material = new ShaderMaterial({
      transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms: { uTime: this.glintTime },
      vertexShader: /* glsl */ `
        attribute float shown;
        uniform float uTime;
        varying float vLight;
        void main() {
          vec4 view = modelViewMatrix * vec4(position, 1.0);
          float far = -view.z;
          // Brightest within a few steps, gone from across the carriage.
          vLight = shown * smoothstep(5.0, 1.6, far) * (0.35 + 0.65 * pow(0.5 + 0.5 * sin(uTime * 2.2 + position.z * 3.0), 6.0));
          gl_Position = projectionMatrix * view;
          gl_PointSize = vLight > 0.001 ? clamp(46.0 / far, 6.0, 40.0) : 0.0;
        }`,
      fragmentShader: /* glsl */ `
        varying float vLight;
        void main() {
          vec2 p = gl_PointCoord - 0.5;
          float star = exp(-dot(p, p) * 60.0) + 0.35 * exp(-abs(p.x) * 60.0) * exp(-abs(p.y) * 9.0) + 0.35 * exp(-abs(p.y) * 60.0) * exp(-abs(p.x) * 9.0);
          gl_FragColor = vec4(vec3(1.0, 0.93, 0.8) * star * vLight * 0.6, 1.0);
        }`,
    });
    const points = new Points(geometry, material);
    points.frustumCulled = false;
    points.renderOrder = 5;
    return points;
  }
}
