import {
  AnimationMixer, BufferAttribute, BufferGeometry, Color, Euler, Group, InstancedMesh, Matrix4, MeshStandardMaterial, Quaternion, SkinnedMesh, Vector3,
  type AnimationAction, type Object3D, type Texture,
} from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { measure } from '../render/hair';
import { clamp, createRandom, damp, lerp } from '../core/math';
import { BENCH, benchesOn, CAR, SIDES, type Side } from './layout';
import type { ModelLibrary, PersonName } from './ModelLibrary';
import type { CarPlan } from './plans';

export type ClipName = 'idle' | 'walk' | 'sit' | 'reach' | 'weep';
export type BodyDetail = 'near' | 'far';

/** Material.clone() forgets what was done to the shader. */
function copyOf(source: MeshStandardMaterial): MeshStandardMaterial {
  const material = source.clone();
  material.onBeforeCompile = source.onBeforeCompile;
  material.customProgramCacheKey = source.customProgramCacheKey;
  return material;
}

/** Someone frozen in a pose, in pieces: the head apart from the body, hair apart from skin and cloth. */
interface BakedPose {
  pieces: readonly { side: 'body' | 'head'; geometry: BufferGeometry; material: MeshStandardMaterial }[];
  /** Where the neck turns. */
  neck: Vector3;
}

/** Freezes one frame of an animation into plain geometry, so a whole crowd costs a few draw calls. */
function bakePose(gltf: GLTF, clip: ClipName, time: number, detail: BodyDetail): BakedPose {
  const root = clone(gltf.scene) as Object3D;
  const mixer = new AnimationMixer(root);
  mixer.clipAction(gltf.animations.find((a) => a.name === clip)!).play();
  mixer.setTime(time);
  root.updateMatrixWorld(true);
  const pieces: { side: 'body' | 'head'; geometry: BufferGeometry; material: MeshStandardMaterial }[] = [];
  const [p, q, n] = [new Vector3(), new Vector3(), new Vector3()];
  root.getObjectByName(detail)!.traverse((mesh) => {
    if (!(mesh instanceof SkinnedMesh)) return;
    const material = copyOf(mesh.material as MeshStandardMaterial);
    mesh.skeleton.update();
    const { position, normal, uv, strandDir, strand, skinIndex, skinWeight } = mesh.geometry.attributes as Record<string, BufferAttribute>;
    const headBones = new Set(mesh.skeleton.bones.flatMap((b, i) => (b.name === 'head' || b.name === 'jaw' ? [i] : [])));
    const onHead = (i: number): boolean => {
      let weight = 0;
      for (let k = 0; k < 4; k++) if (headBones.has(skinIndex!.getComponent(i, k))) weight += skinWeight!.getComponent(i, k);
      return weight > 0.5;
    };
    const index = mesh.geometry.index!;
    const parts = { body: emptyPart(), head: emptyPart() };
    const maps = { body: new Map<number, number>(), head: new Map<number, number>() };
    // A crowd is seen from further away: it makes do with fewer single hairs.
    const count = strand ? Math.floor((index.count * CROWD_STRANDS) / 3) * 3 : index.count;
    for (let t = 0; t < count; t += 3) {
      const corners = [index.getX(t), index.getX(t + 1), index.getX(t + 2)];
      const side = corners.every(onHead) ? 'head' : 'body';
      const out = parts[side];
      for (const i of corners) {
        let at = maps[side].get(i);
        if (at === undefined) {
          at = out.position.length / 3;
          maps[side].set(i, at);
          p.fromBufferAttribute(position!, i);
          n.fromBufferAttribute(normal!, i);
          q.copy(p).addScaledVector(n, 0.01);
          mesh.applyBoneTransform(i, p).applyMatrix4(mesh.matrixWorld);
          mesh.applyBoneTransform(i, q).applyMatrix4(mesh.matrixWorld);
          n.subVectors(q, p).normalize();
          out.position.push(p.x, p.y, p.z);
          out.normal.push(n.x, n.y, n.z);
          if (strand) {
            q.fromBufferAttribute(position!, i).add(n.fromBufferAttribute(strandDir!, i).multiplyScalar(0.01));
            mesh.applyBoneTransform(i, q).applyMatrix4(mesh.matrixWorld);
            n.subVectors(q, p).normalize();
            out.strandDir.push(n.x, n.y, n.z, 0);
            out.strand.push(strand.getX(i), strand.getY(i), strand.getZ(i), strand.getW(i));
          } else out.uv.push(uv!.getX(i), uv!.getY(i));
        }
        out.index.push(at);
      }
    }
    for (const side of ['body', 'head'] as const) if (parts[side].index.length > 0) pieces.push({ side, geometry: geometryOf(parts[side]), material });
  });
  return { pieces, neck: new Vector3().setFromMatrixPosition(root.getObjectByName('head')!.matrixWorld) };
}

interface PartData {
  position: number[];
  normal: number[];
  uv: number[];
  /** Only for single hairs. */
  strandDir: number[];
  strand: number[];
  index: number[];
}
const emptyPart = (): PartData => ({ position: [], normal: [], uv: [], strandDir: [], strand: [], index: [] });
function geometryOf(part: PartData): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(part.position), 3));
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(part.normal), 3));
  if (part.uv.length > 0) geometry.setAttribute('uv', new BufferAttribute(new Float32Array(part.uv), 2));
  if (part.strand.length > 0) {
    geometry.setAttribute('strandDir', new BufferAttribute(new Float32Array(part.strandDir), 4));
    geometry.setAttribute('strand', new BufferAttribute(new Float32Array(part.strand), 4));
  }
  geometry.setIndex(part.index);
  return geometry;
}

/** Share of their single hairs that seated passengers keep. */
const CROWD_STRANDS = 0.4;
const CROWD_TYPES: readonly PersonName[] = ['salaryman', 'woman', 'oldwoman'];
/** Undertones that keep three outfits from looking like three outfits. */
const TINTS = [0xffffff, 0xd8c8b8, 0xb8c0cc, 0xe0d0d0, 0xa8a8a8, 0xc8d0b8] as const;
const SEAT_SPACING = 0.58;
const SEAT_X = CAR.halfWidth - 0.27;

/** Poses shared by every carriage. */
export class CrowdPoses {
  readonly byType: ReadonlyMap<PersonName, BakedPose>;

  constructor(library: ModelLibrary, detail: BodyDetail) {
    this.byType = new Map(CROWD_TYPES.map((name, i) => [name, bakePose(library.people.get(name)!, 'sit', 0.4 + i * 1.3, detail)]));
  }
}

interface Rider {
  type: PersonName;
  /** Index within the instanced mesh of its type. */
  slot: number;
  seat: { side: Side; z: number };
  tint: Color;
  lean: number;
  turn: number;
  visible: boolean;
}

/** The silent passengers of one carriage. */
export class Crowd {
  readonly group = new Group();
  /** They all look at the player. */
  staring = false;
  private readonly riders: Rider[] = [];
  private readonly seats: { side: Side; z: number }[] = [];
  private readonly meshes = new Map<PersonName, { body: InstancedMesh[]; head: InstancedMesh[]; neck: Vector3 }>();
  private readonly random: () => number;
  private readonly body = new Matrix4();
  private readonly head = new Matrix4();
  private readonly place = new Matrix4();
  private readonly rotation = new Quaternion();
  private readonly euler = new Euler(0, 0, 0, 'YXZ');
  private readonly size = new Vector3();
  private readonly spot = new Vector3();
  private dirty = true;

  constructor(plan: CarPlan, private readonly carZ: number, poses: CrowdPoses, taken: readonly { side: Side; z: number }[], seed: number) {
    this.random = createRandom(seed);
    this.group.position.z = carZ;
    for (const side of SIDES) {
      for (const bench of benchesOn(plan, side)) {
        const count = Math.floor((bench.z1 - bench.z0 - 0.1) / SEAT_SPACING);
        const start = (bench.z0 + bench.z1 - (count - 1) * SEAT_SPACING) / 2;
        for (let i = 0; i < count; i++) {
          const z = start + i * SEAT_SPACING;
          if (!taken.some((t) => t.side === side && Math.abs(t.z - z) < 0.5)) this.seats.push({ side, z });
        }
      }
    }
    const count = Math.min(plan.crowd.count, this.seats.length);
    const places = this.pickSeats(count);
    const slots = new Map<PersonName, number>();
    places.forEach((seat, i) => {
      const type = CROWD_TYPES[Math.floor(this.random() * CROWD_TYPES.length)]!;
      const slot = slots.get(type) ?? 0;
      slots.set(type, slot + 1);
      this.riders.push({ type, slot, seat, tint: new Color(TINTS[i % TINTS.length]), lean: this.random() - 0.5, turn: 0, visible: true });
    });
    for (const [type, total] of slots) {
      const { pieces, neck } = poses.byType.get(type)!;
      const entry = { body: [] as InstancedMesh[], head: [] as InstancedMesh[], neck };
      for (const { side, geometry, material } of pieces) {
        const mesh = new InstancedMesh(geometry, material, total);
        entry[side].push(mesh);
        // The living cast shadows. The others do not.
        mesh.castShadow = plan.crowd.shadows && material.name !== 'strands';
        if (material.name === 'strands') mesh.onBeforeRender = measure;
        mesh.receiveShadow = true;
        mesh.frustumCulled = false;
        this.group.add(mesh);
      }
      this.meshes.set(type, entry);
    }
    for (const rider of this.riders) {
      for (const mesh of this.meshes.get(rider.type)!.body) mesh.setColorAt(rider.slot, rider.tint);
    }
  }


  /** Some of them sit somewhere else now. Only call while nobody is looking. */
  shuffle(share = 0.6): void {
    const free = this.pickSeats(this.seats.length).filter((s) => !this.riders.some((r) => r.seat === s));
    for (const rider of this.riders) {
      const seat = free.pop();
      if (!seat) break;
      if (this.random() < share) rider.seat = seat;
    }
    this.dirty = true;
  }

  /** Leaves only a share of them in their seats. */
  thin(share: number): void {
    for (const rider of this.riders) rider.visible = this.random() < share;
    this.dirty = true;
  }

  update(player: { x: number; z: number }, delta: number): void {
    let moving = this.dirty;
    for (const rider of this.riders) {
      const wanted = this.staring ? 1 : 0;
      const next = lerp(rider.turn, wanted, damp(this.staring ? 2.2 + rider.lean : 1.2, delta));
      if (Math.abs(next - rider.turn) > 1e-4) moving = true;
      rider.turn = next;
      if (this.staring) moving = true;
    }
    if (!moving) return;
    this.dirty = false;
    for (const rider of this.riders) this.pose(rider, player);
    for (const { body, head } of this.meshes.values()) for (const mesh of [...body, ...head]) mesh.instanceMatrix.needsUpdate = true;
  }

  private pose(rider: Rider, player: { x: number; z: number }): void {
    const entry = this.meshes.get(rider.type)!;
    const { side, z } = rider.seat;
    const x = side * SEAT_X;
    const facing = -side * Math.PI * 0.5;
    this.euler.set(0, facing + rider.lean * 0.12, rider.lean * 0.05);
    this.size.setScalar(rider.visible ? 1 : 0);
    this.body.compose(this.spot.set(x, BENCH.seat - 0.42, z), this.rotation.setFromEuler(this.euler), this.size);
    for (const mesh of entry.body) mesh.setMatrixAt(rider.slot, this.body);
    // The neck lifts as well as turns: they have been staring at their knees.
    let yaw = Math.atan2(player.x - x, player.z - this.carZ - z) - facing;
    yaw = Math.atan2(Math.sin(yaw), Math.cos(yaw));
    this.euler.set(-0.62 * rider.turn, clamp(yaw, -1.75, 1.75) * rider.turn, 0);
    const { neck } = entry;
    this.head.makeTranslation(neck.x, neck.y, neck.z);
    this.head.multiply(this.place.makeRotationFromEuler(this.euler));
    this.head.multiply(this.place.makeTranslation(-neck.x, -neck.y, -neck.z));
    this.head.premultiply(this.body);
    for (const mesh of entry.head) mesh.setMatrixAt(rider.slot, this.head);
  }

  private pickSeats(count: number): { side: Side; z: number }[] {
    const pool = [...this.seats];
    for (let i = pool.length - 1; i > 0; i--) {
      const k = Math.floor(this.random() * (i + 1));
      [pool[i], pool[k]] = [pool[k]!, pool[i]!];
    }
    return pool.slice(0, count);
  }
}

/** One animated person: somebody to talk to, or somebody to run from. */
export class Actor {
  readonly root = new Group();
  private readonly model: Object3D;
  private readonly mixer: AnimationMixer;
  private readonly actions = new Map<ClipName, AnimationAction>();
  private readonly lods: Record<BodyDetail, Object3D>;
  private readonly head: Object3D;
  /** The middle of the face. */
  private readonly face: Object3D;
  private current: ClipName | null = null;
  private lookYaw = 0;
  private lookPitch = 0;
  /** World position to face with the head, or null for wherever the animation looks. */
  gaze: Vector3 | null = null;
  private readonly scratch = new Vector3();

  constructor(gltf: GLTF, envMap: Texture, shadow: boolean) {
    this.model = clone(gltf.scene) as Object3D;
    this.root.add(this.model);
    this.mixer = new AnimationMixer(this.model);
    for (const clip of gltf.animations) this.actions.set(clip.name as ClipName, this.mixer.clipAction(clip));
    this.lods = { near: this.model.getObjectByName('near')!, far: this.model.getObjectByName('far')! };
    this.head = this.model.getObjectByName('head')!;
    this.face = this.model.getObjectByName('face')!;
    const materials = new Map<string, MeshStandardMaterial>();
    this.model.traverse((o) => {
      if (!(o instanceof SkinnedMesh)) return;
      o.frustumCulled = false;
      o.castShadow = shadow && o.name !== 'strands';
      o.receiveShadow = true;
      const source = o.material as MeshStandardMaterial;
      let material = materials.get(source.name);
      if (!material) {
        material = copyOf(source);
        material.envMap = envMap;
        material.envMapIntensity = source.name === 'hair' ? 0.35 : 0.4;
        if (source.name === 'glow') material.emissiveIntensity = 4;
        materials.set(source.name, material);
      }
      o.material = material;
    });
    this.play('idle');
  }

  play(name: ClipName, fade = 0.35, speed = 1): void {
    const next = this.actions.get(name)!;
    next.timeScale = speed;
    if (name === this.current) return;
    const previous = this.current ? this.actions.get(this.current) : null;
    next.reset().play();
    if (previous) next.crossFadeFrom(previous, fade, false);
    this.current = name;
  }

  /** Where the face is now. */
  faceAt(out: Vector3): Vector3 {
    this.root.updateMatrixWorld(true);
    return this.face.getWorldPosition(out);
  }

  /** Moves the whole body so that the face is exactly there. */
  headTo(face: Vector3): void {
    this.root.updateMatrixWorld(true);
    this.face.getWorldPosition(this.scratch);
    this.root.position.add(this.scratch.subVectors(face, this.scratch));
    this.root.updateMatrixWorld(true);
  }

  update(delta: number, camera: Vector3): void {
    if (!this.root.visible) return;
    const near = camera.distanceToSquared(this.root.position) < 49;
    this.lods.near.visible = near;
    this.lods.far.visible = !near;
    this.mixer.update(delta);
    let [yaw, pitch] = [0, 0];
    if (this.gaze) {
      this.root.updateMatrixWorld(true);
      this.head.getWorldPosition(this.scratch);
      const dx = this.gaze.x - this.scratch.x;
      const dz = this.gaze.z - this.scratch.z;
      const relative = Math.atan2(dx, dz) - this.root.rotation.y;
      yaw = clamp(Math.atan2(Math.sin(relative), Math.cos(relative)), -1.3, 1.3);
      pitch = clamp(-Math.atan2(this.gaze.y - this.scratch.y, Math.hypot(dx, dz)), -0.5, 0.5);
    }
    this.lookYaw = lerp(this.lookYaw, yaw, damp(5, delta));
    this.lookPitch = lerp(this.lookPitch, this.gaze ? pitch : 0, damp(5, delta));
    if (Math.abs(this.lookYaw) + Math.abs(this.lookPitch) > 0.01) {
      const amount = this.gaze ? 1 : Math.min(1, Math.abs(this.lookYaw) + Math.abs(this.lookPitch));
      this.head.rotation.set(lerp(this.head.rotation.x, this.lookPitch, amount), this.lookYaw, 0);
    }
  }
}
