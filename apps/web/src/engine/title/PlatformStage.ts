import {
  BackSide, CanvasTexture, Color, CylinderGeometry, DirectionalLight, DoubleSide, FogExp2, Group, HemisphereLight,
  InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, PerspectiveCamera, PlaneGeometry, PointLight,
  Quaternion, Scene, ShaderMaterial, SphereGeometry, SRGBColorSpace, Vector3, type Texture,
} from 'three';
import { createRandom } from '../core/math';
import type { GameSettings, Stage } from '../core/types';
import { verticalFov } from '../render/fov';
import { disposeScene } from '../render/disposeScene';
import type { QualityProfile } from '../render/quality';
import { loadSurface, type SurfaceMaps } from '../render/surfaces';
import { GeometryBatch, type Point } from '../world/GeometryBatch';
import { FONT } from '../world/trainTextures';
import { firBranchTexture, firFoliage, firTrunk } from './firTree';

const worldVertex = /* glsl */ `
  varying vec3 vPos;
  varying vec2 vUv;
  void main() {
    vPos = position;
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`;

const noise2 = /* glsl */ `
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  float fbm(vec2 p) { return noise(p) * 0.5 + noise(p * 2.1) * 0.27 + noise(p * 4.3) * 0.15 + noise(p * 8.7) * 0.08; }`;

interface PlatformTextures {
  ballast: SurfaceMaps;
  leaves: SurfaceMaps;
  bark: SurfaceMaps;
  concrete: SurfaceMaps;
  metal: SurfaceMaps;
  sign: Texture;
}

const TREES: Readonly<Record<QualityProfile['tier'], number>> = { low: 110, medium: 190, high: 340 };
const WINDOW_KINDS = 8;

const MOON = new Vector3(-0.1, 0.36, -1).normalize();

/** The title screen: a night train waiting at a forest halt. */
export class PlatformStage implements Stage {
  readonly scene = new Scene();
  readonly ambientOcclusion = false;
  readonly camera = new PerspectiveCamera(50, 1, 0.1, 220);
  private readonly time = { value: 0 };
  private readonly lamp = new PointLight(0xffb765, 26, 16, 1.7);
  private readonly trees: InstancedMesh[] = [];
  private reduceMotion = false;

  static async load(): Promise<PlatformStage> {
    const [ballast, leaves, bark, concrete, metal] = await Promise.all([
      loadSurface('ballast', 1.5), loadSurface('leaves', 2.6), loadSurface('bark', 1.4), loadSurface('concrete', 2.4), loadSurface('metal', 2.2),
      document.fonts.load('700 48px "Shippori Mincho"', '黒月駅くろつき'),
    ]);
    // Bark is mapped once around the trunk instead of in metres.
    for (const texture of new Set(Object.values(bark) as Texture[])) texture.repeat.set(1, 4);
    return new PlatformStage({ ballast, leaves, bark, concrete, metal, sign: stationSign() });
  }

  private constructor(private readonly textures: PlatformTextures) {
    const { scene } = this;
    scene.fog = new FogExp2(0x16262e, 0.028);
    scene.add(new HemisphereLight(0x6f97a8, 0x101618, 0.9));
    const moonlight = new DirectionalLight(0xa9cbd8, 1.5);
    moonlight.position.copy(MOON).multiplyScalar(40);
    scene.add(moonlight);
    this.sky();
    this.ground();
    this.forest();
    this.train();
    this.platform();
    this.mist();
    this.resize(16 / 9);
    this.update(0);
  }

  handleInput(): void {}
  fixedUpdate(): void {}

  update(delta: number): void {
    if (!this.reduceMotion) this.time.value += delta;
    const t = this.time.value;
    this.camera.position.set(1.35 + Math.sin(t * 0.11) * 0.14, 1.75 + Math.sin(t * 0.17) * 0.05, 9.5);
    this.camera.lookAt(-0.6 + Math.sin(t * 0.07) * 0.12, 2.75, -12);
    const buzz = Math.sin(t * 31) * Math.sin(t * 2.3) > 0.86 ? 0.45 : 1;
    this.lamp.intensity = 26 * buzz;
  }

  resize(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.fov = verticalFov(50, aspect);
    this.camera.updateProjectionMatrix();
  }

  applySettings(settings: GameSettings, quality: QualityProfile): void {
    for (const mesh of this.trees) mesh.count = Math.round(TREES[quality.tier] / 2);
    this.reduceMotion = settings.reduceMotion;
  }

  dispose(): void {
    disposeScene(this.scene);
  }

  private sky(): void {
    const material = new ShaderMaterial({
      side: BackSide,
      depthWrite: false,
      fog: false,
      uniforms: { uTime: this.time, uMoon: { value: MOON } },
      vertexShader: worldVertex,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uMoon;
        varying vec3 vPos;
        ${noise2}
        void main() {
          vec3 dir = normalize(vPos);
          float up = clamp(dir.y, 0.0, 1.0);
          vec3 color = mix(vec3(0.045, 0.085, 0.10), vec3(0.008, 0.018, 0.026), smoothstep(0.0, 0.7, up));
          float d = distance(dir, uMoon);
          float cloud = fbm(dir.xy * vec2(3.0, 7.0) + vec2(uTime * 0.008, 0.0));
          color += vec3(0.10, 0.16, 0.17) * smoothstep(0.35, 0.8, cloud) * (0.25 + exp(-d * 4.0));
          color += vec3(0.30, 0.38, 0.36) * exp(-d * 7.0) * 0.6;
          float disc = 1.0 - smoothstep(0.040, 0.043, d);
          float maria = smoothstep(0.38, 0.66, fbm(dir.xy * 34.0 + 7.0));
          vec3 moon = vec3(0.74, 0.70, 0.58) * (1.0 - maria * 0.42) * (1.0 - smoothstep(0.02, 0.043, d) * 0.25);
          color = mix(color, moon, disc * (1.0 - 0.55 * smoothstep(0.42, 0.75, cloud)));
          gl_FragColor = vec4(color, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.scene.add(new Mesh(new SphereGeometry(150, 32, 20), material));
  }

  private ground(): void {
    const earth = new GeometryBatch();
    const ballast = new GeometryBatch();
    const rails = new GeometryBatch();
    const sleepers = new GeometryBatch();
    earth.box([-70, -0.3, -140], [70, -0.02, 14]);
    for (const track of [-3.4, 0.2]) {
      // Raised gravel bed with sloping shoulders.
      const [l, r, l2, r2] = [track - 1.15, track + 1.15, track - 1.8, track + 1.8];
      ballast.box([l, -0.05, -120], [r, 0.06, 13]);
      ballast.quad([[l2, -0.03, -120], [l2, -0.03, 13], [l, 0.06, 13], [l, 0.06, -120]], [0, 0, 133, 0.7]);
      ballast.quad([[r2, -0.03, 13], [r2, -0.03, -120], [r, 0.06, -120], [r, 0.06, 13]], [0, 0, 133, 0.7]);
      for (const x of [-0.53, 0.53]) {
        const c = track + x;
        rails.box([c - 0.065, 0.1, -120], [c + 0.065, 0.115, 13]).box([c - 0.012, 0.115, -120], [c + 0.012, 0.2, 13]);
        rails.box([c - 0.034, 0.2, -120], [c + 0.034, 0.235, 13]);
      }
      for (let z = 12; z > -80; z -= 0.64) sleepers.box([track - 0.98, 0, z], [track + 0.98, 0.1, z - 0.23]);
    }
    const { leaves, ballast: stones, bark } = this.textures;
    this.scene.add(
      earth.build(new MeshStandardMaterial({ ...leaves, color: 0x8f938c, metalness: 0 })),
      ballast.build(new MeshStandardMaterial({ ...stones, color: 0xd6d6d6, metalness: 0, side: DoubleSide })),
      rails.build(new MeshStandardMaterial({ color: 0x9aa4a6, metalness: 0.8, roughness: 0.32 })),
      sleepers.build(new MeshStandardMaterial({ map: bark.map, normalMap: bark.normalMap, color: 0x8b827a, roughness: 0.95 })),
    );
  }

  private forest(): void {
    const { bark } = this.textures;
    const needles = new MeshStandardMaterial({
      map: firBranchTexture(), color: 0x8da39c, roughness: 0.9, alphaTest: 0.4, side: DoubleSide,
    });
    const wood = new MeshStandardMaterial({ map: bark.map, normalMap: bark.normalMap, color: 0x8d8a84, roughness: 1 });
    const random = createRandom(4);
    const perKind = TREES.high / 2;
    const matrix = new Matrix4();
    const spin = new Quaternion();
    const up = new Vector3(0, 1, 0);
    for (const kind of [0, 1]) {
      const foliage = new InstancedMesh(firFoliage(31 + kind), needles, perKind);
      const trunks = new InstancedMesh(firTrunk(), wood, perKind);
      for (let i = 0; i < perKind; i++) {
        const left = random() < 0.5;
        const depth = (left ? 0 : -5) - random() ** 0.85 * 92;
        const x = left ? -7.8 - random() ** 1.3 * 30 : 7 + random() ** 1.3 * 30;
        const scale = 0.8 + random() * 0.75;
        spin.setFromAxisAngle(up, random() * 6.3);
        matrix.compose(new Vector3(x, -0.15, depth), spin, new Vector3(scale, scale * (0.92 + random() * 0.35), scale));
        foliage.setMatrixAt(i, matrix);
        trunks.setMatrixAt(i, matrix);
      }
      for (const mesh of [foliage, trunks]) {
        mesh.computeBoundingSphere();
        this.trees.push(mesh);
        this.scene.add(mesh);
      }
    }
  }

  private train(): void {
    const body = new GeometryBatch();
    const glow = new GeometryBatch();
    const trim = new GeometryBatch();
    const carLength = 17;
    const [x0, x1] = [-4.75, -2.05];
    for (let car = 0; car < 5; car++) {
      const front = -1.5 - car * (carLength + 0.8);
      const back = front - carLength;
      body.box([x0, 0.55, back], [x1, 2.95, front]);
      // Rounded roof with a raised clerestory.
      const roof = new CylinderGeometry(1.35, 1.35, carLength, 18, 1, false, -Math.PI / 2, Math.PI);
      roof.rotateX(-Math.PI / 2).scale(1, 0.42, 1).translate((x0 + x1) / 2, 2.95, (front + back) / 2);
      body.add(roof);
      body.box([-3.85, 3.4, back + 0.8], [-2.95, 3.68, front - 0.8]);
      for (let z = front - 2; z > back; z -= 5) body.box([x0 + 0.3, 0.12, z], [x1 - 0.3, 0.55, z - 1.8]);
      trim.box([x1, 1.42, back], [x1 + 0.025, 1.47, front]);
      trim.box([x1, 2.62, back], [x1 + 0.025, 2.66, front]);
      for (let z = front - 0.9, i = 0; z > back + 1; z -= 1.24, i++) {
        const gx = x1 + 0.012;
        glow.quad([[gx, 1.62, z], [gx, 1.62, z - 0.74], [gx, 2.46, z - 0.74], [gx, 2.46, z]], windowUv(i * 5 + car * 3));
        for (const y of [1.6, 2.03, 2.46]) trim.box([x1, y - 0.015, z], [x1 + 0.03, y + 0.015, z - 0.74]);
        for (const mz of [z, z - 0.74]) trim.box([x1, 1.6, mz - 0.015], [x1 + 0.03, 2.46, mz + 0.015]);
      }
      // Rivet lines catch the lamp light and give the side its scale.
      for (let z = front - 0.1; z > back; z -= 0.31) for (const y of [0.7, 1.36, 2.8]) trim.box([x1, y, z], [x1 + 0.012, y + 0.022, z - 0.022]);
    }
    // End wall facing the platform: door, side windows and marker lamps.
    trim.box([-3.92, 0.6, -1.49], [-2.88, 2.72, -1.46]);
    const front = (a: number, b: number, y0: number, y1: number, z: number, kind: number): void => {
      const corners: [Point, Point, Point, Point] = [[a, y0, z], [b, y0, z], [b, y1, z], [a, y1, z]];
      glow.quad(corners, windowUv(kind));
    };
    front(-3.68, -3.12, 1.72, 2.4, -1.455, 3);
    for (const x of [-4.42, -2.38]) front(x - 0.2, x + 0.2, 1.66, 2.36, -1.495, x < -3 ? 0 : 6);
    for (const x of [-4.6, -2.2]) trim.bar([x, 1.05, -1.5], [x, 1.05, -1.4], 0.09, 14);
    this.scene.add(
      body.build(new MeshStandardMaterial({ ...this.textures.metal, color: 0x2c3835, metalness: 0.5 })),
      trim.build(new MeshStandardMaterial({ color: 0x2b2f2c, metalness: 0.6, roughness: 0.4 })),
      glow.build(new MeshBasicMaterial({ map: trainWindows(), color: new Color(1.7, 1.45, 1.1) })),
    );
    const spill = new PointLight(0xffb36a, 7, 9, 1.8);
    spill.position.set(-0.9, 1.9, -7);
    this.scene.add(spill);
  }

  private platform(): void {
    const iron = new GeometryBatch();
    const wood = new GeometryBatch();
    const stone = new GeometryBatch();
    stone.box([2, 0, -26], [5, 0.32, 9]);
    const x = 2.75;
    const z = 2.6;
    iron.bar([x, 0.3, z], [x, 3.7, z], 0.045, 12).bar([x, 0.3, z], [x, 0.95, z], 0.09, 12).bar([x, 0.3, z], [x, 0.42, z], 0.16, 12);
    iron.bar([x, 1.5, z], [x, 1.56, z], 0.075, 12).bar([x, 3.66, z], [x, 3.72, z], 0.13, 6).bar([x, 4.12, z], [x, 4.2, z], 0.18, 6);
    iron.bar([x, 4.2, z], [x, 4.36, z], 0.06, 6);
    iron.bar([x, 3.1, z], [x - 1.05, 3.1, z], 0.018, 8);
    for (const dx of [0.22, 0.92]) iron.bar([x - dx, 3.1, z], [x - dx, 2.98, z], 0.008, 6);
    iron.box([x - 1, 2.72, z - 0.025], [x - 0.14, 2.98, z + 0.025]);
    const board = new Mesh(new PlaneGeometry(0.84, 0.24), new MeshStandardMaterial({ map: this.textures.sign, roughness: 0.6 }));
    board.position.set(x - 0.57, 2.85, z + 0.027);
    // Bench.
    const bench = { x0: 3.05, x1: 4.5, z: 0.4 };
    for (let i = 0; i < 4; i++) wood.box([bench.x0, 0.76, bench.z - i * 0.12], [bench.x1, 0.79, bench.z - i * 0.12 - 0.09]);
    for (let i = 0; i < 3; i++) wood.box([bench.x0, 0.92 + i * 0.13, bench.z - 0.5], [bench.x1, 1.01 + i * 0.13, bench.z - 0.53]);
    for (const bx of [bench.x0 + 0.1, bench.x1 - 0.1]) {
      iron.bar([bx, 0.32, bench.z], [bx, 0.76, bench.z], 0.02).bar([bx, 0.32, bench.z - 0.45], [bx, 1.3, bench.z - 0.54], 0.02);
    }
    // Telegraph poles down the line.
    for (let pz = -8; pz > -80; pz -= 13) {
      wood.bar([1.75, 0, pz], [1.75, 6.4, pz], 0.08, 8);
      for (const y of [5.5, 6]) wood.box([1.05, y, pz - 0.05], [2.45, y + 0.09, pz + 0.05]);
    }
    const glass = new Mesh(new CylinderGeometry(0.15, 0.1, 0.4, 6), new MeshBasicMaterial({ color: new Color(3.2, 2.1, 1) }));
    glass.position.set(x, 3.92, z);
    this.lamp.position.set(x - 0.05, 3.8, z + 0.35);
    this.scene.add(
      iron.build(new MeshStandardMaterial({ color: 0x15191a, metalness: 0.6, roughness: 0.45 })),
      wood.build(new MeshStandardMaterial({ map: this.textures.bark.map, normalMap: this.textures.bark.normalMap, color: 0x9a8f86, roughness: 0.9 })),
      stone.build(new MeshStandardMaterial({ ...this.textures.concrete, color: 0xaab0ae, metalness: 0 })),
      glass,
      board,
      this.lamp,
    );
  }

  private mist(): void {
    const material = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uTime: this.time },
      vertexShader: worldVertex,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        varying vec3 vPos;
        varying vec2 vUv;
        ${noise2}
        void main() {
          float n = fbm(vPos.xy * vec2(0.11, 0.42) + vec2(uTime * 0.025, 0.0));
          float edge = smoothstep(0.0, 0.18, vUv.x) * smoothstep(1.0, 0.82, vUv.x);
          float alpha = smoothstep(0.28, 0.75, n) * (1.0 - smoothstep(0.24, 1.0, vUv.y)) * edge * 0.34;
          // Thin out where the sheet meets the ground, or the cut shows as a line.
          alpha *= smoothstep(0.02, 0.24, vUv.y);
          gl_FragColor = vec4(vec3(0.17, 0.27, 0.30), alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    const group = new Group();
    [-3, -11, -20, -32, -48].forEach((z, i) => {
      const plane = new Mesh(new PlaneGeometry(60, 4.5 + i * 1.3), material);
      plane.position.set(i % 2 ? 4 : -4, (4.5 + i * 1.3) / 2 - 0.1, z);
      plane.renderOrder = 10 - i;
      group.add(plane);
    });
    this.scene.add(group);
  }
}

function windowUv(kind: number): [number, number, number, number] {
  const i = kind % WINDOW_KINDS;
  return [(i + 0.02) / WINDOW_KINDS, 0.02, (i + 0.98) / WINDOW_KINDS, 0.98];
}

/** Lit compartments seen from outside: curtains, lamps, and here and there somebody sitting still. */
function trainWindows(): Texture {
  const [w, h] = [128, 160];
  const canvas = document.createElement('canvas');
  canvas.width = w * WINDOW_KINDS;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  for (let i = 0; i < WINDOW_KINDS; i++) {
    ctx.save();
    ctx.translate(i * w, 0);
    ctx.beginPath();
    ctx.rect(0, 0, w, h);
    ctx.clip();
    const glow = ctx.createRadialGradient(w * (0.3 + (i % 3) * 0.2), 22, 4, w / 2, h * 0.4, h);
    glow.addColorStop(0, '#fff0c4');
    glow.addColorStop(0.25, '#e6a458');
    glow.addColorStop(1, '#4a2410');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(48,18,10,0.8)';
    ctx.fillRect(0, h * 0.74, w, h * 0.26);
    if (i % 3 !== 1) {
      for (const x of [0, w - 26]) {
        for (let f = 0; f < 5; f++) {
          ctx.fillStyle = f % 2 ? 'rgba(92,28,18,0.92)' : 'rgba(58,16,11,0.95)';
          ctx.fillRect(x + f * 5.2, 0, 5.4, h);
        }
      }
    }
    if (i === 2 || i === 6) {
      ctx.fillStyle = 'rgba(12,6,5,0.94)';
      ctx.beginPath();
      ctx.ellipse(w / 2, 78, 15, 19, 0, 0, Math.PI * 2);
      ctx.ellipse(w / 2, 146, 34, 50, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

function stationSign(): Texture {
  const canvas = document.createElement('canvas');
  canvas.width = 448;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#15201f';
  ctx.fillRect(0, 0, 448, 128);
  ctx.strokeStyle = '#b9b29c';
  ctx.lineWidth = 4;
  ctx.strokeRect(8, 8, 432, 112);
  ctx.fillStyle = '#d8d1ba';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `700 58px ${FONT}`;
  ctx.fillText('黒月駅', 224, 54);
  ctx.font = `700 22px ${FONT}`;
  ctx.fillText('くろつき', 224, 101);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}
