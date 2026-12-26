import { Object3D, PerspectiveCamera, SpotLight, Vector3, type Scene } from 'three';
import { HEAD_BOB, PLAYER, VIEW } from '../config/gameConfig';
import { damp, lerp } from '../core/math';
import { verticalFov } from '../render/fov';
import { createTorchBeam } from '../render/torchBeam';
import { trainSway } from '../world/trainMotion';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import type { Player } from './Player';

const TORCH_REACH = 9;
/** Radians to either side of the beam where something close would be blinding. */
const TORCH_EDGE = 0.3;
const UP = new Vector3(0, 1, 0);
/** Share of the field of view lost while staring hardest. */
const STARE = 0.52;

/** Turns the player's state into a camera and a hand-held torch. */
export class FirstPersonView {
  readonly camera = new PerspectiveCamera(70, 1, VIEW.near, VIEW.far);
  readonly direction = new Vector3(0, 0, -1);
  reduceMotion = false;
  /** Eyes fixed somewhere else, such as inside a hiding place. */
  perch: { x: number; y: number; z: number } | null = null;
  /** 0 calm, 1 breaking: the picture starts to swim. */
  unrest = 0;
  /** Eyes that cannot look away narrow the picture, 0..1. */
  staring = 0;
  private stare = 0;
  private readonly perched = new Vector3();
  private perchBlend = 0;
  private jolt = 0;

  private readonly torch = new SpotLight(0xfff0d8, 0, 22, 0.62, 0.5, 1.2);
  private readonly torchTarget = new Object3D();
  private readonly aim = new Vector3(0, 0, -1);
  private readonly offset = new Vector3();
  private readonly beside = new Vector3();
  private preferredFov = 70;
  private bob = 0;
  private torchPower = 0;
  private torchRange = 3;

  constructor(
    scene: Scene,
    private readonly physics: PhysicsWorld,
  ) {
    this.camera.rotation.order = 'YXZ';
    this.torch.shadow.mapSize.set(1024, 1024);
    this.torch.shadow.camera.near = 0.15;
    this.torch.shadow.bias = -0.0006;
    this.torch.shadow.normalBias = 0.01;
    this.torch.map = createTorchBeam();
    this.torch.target = this.torchTarget;
    scene.add(this.torch, this.torchTarget);
  }

  configure(fov: number, shadows: boolean, reduceMotion: boolean): void {
    this.preferredFov = fov;
    this.torch.castShadow = shadows;
    this.reduceMotion = reduceMotion;
    this.resize(this.camera.aspect);
  }

  resize(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.fov = verticalFov(this.preferredFov, aspect) * (1 - STARE * this.stare);
    this.camera.updateProjectionMatrix();
  }

  shake(amount: number): void {
    this.jolt = Math.max(this.jolt, amount);
  }

  update(player: Player, time: number, delta: number, alpha: number): void {
    const eye = player.eye(alpha, delta);
    const { camera } = this;
    const motion = this.reduceMotion ? 0 : 1;
    this.bob = lerp(this.bob, Math.min(1, player.speed / PLAYER.walkSpeed) * motion, damp(8, delta));
    const stride = (player.distance / HEAD_BOB.strideLength) * Math.PI * 2;
    const sway = trainSway(time);
    const side = Math.sin(stride / 2) * HEAD_BOB.lateral * this.bob;
    camera.position.set(
      eye.x + Math.cos(player.yaw) * side + sway.x * motion,
      eye.y + Math.sin(stride) * HEAD_BOB.vertical * this.bob + sway.y * motion,
      eye.z - Math.sin(player.yaw) * side,
    );
    const stare = lerp(this.stare, this.staring * motion, damp(this.staring ? 12 : 4, delta));
    if (Math.abs(stare - this.stare) > 1e-4) {
      this.stare = stare;
      this.resize(camera.aspect);
    }
    if (this.perch) this.perched.set(this.perch.x, this.perch.y, this.perch.z);
    this.perchBlend = lerp(this.perchBlend, this.perch ? 1 : 0, damp(7, delta));
    if (this.perchBlend > 0.001) camera.position.lerp(this.perched, this.perchBlend);
    this.jolt = lerp(this.jolt, 0, damp(3, delta));
    const tremble = this.jolt * motion;
    camera.position.x += Math.sin(time * 61) * 0.02 * tremble;
    camera.position.y += Math.sin(time * 47 + 1) * 0.016 * tremble;
    const drift = this.unrest * motion * 0.02;
    camera.rotation.set(
      player.pitch + Math.sin(time * 0.9) * drift, player.yaw + Math.sin(time * 0.63 + 1) * drift,
      sway.roll * motion + Math.sin(time * 0.47) * drift * 2.2 + Math.sin(time * 53) * 0.008 * tremble,
    );
    camera.updateMatrixWorld();
    camera.getWorldDirection(this.direction);

    // The torch hand trails the eyes a little and sits low on the right.
    this.aim.lerp(this.direction, damp(14, delta)).normalize();
    this.torchPower = lerp(this.torchPower, player.state.flashlight ? 1 : 0, damp(30, delta));
    // Eyes adapt: dim when lighting something close, stronger down a long carriage.
    const reach = (turn: number): number => this.physics.distance(camera.position, this.beside.copy(this.aim).applyAxisAngle(UP, turn), TORCH_REACH);
    const ahead = reach(0);
    const range = lerp(ahead, Math.min(ahead, reach(TORCH_EDGE), reach(-TORCH_EDGE)), 0.6);
    this.torchRange = lerp(this.torchRange, range, damp(6, delta));
    this.torch.intensity = this.torchPower * lerp(4, 72, this.torchRange / TORCH_REACH);
    this.offset.set(0.16, -0.2, 0).applyQuaternion(camera.quaternion);
    this.torch.position.copy(camera.position).add(this.offset);
    this.torchTarget.position.copy(camera.position).addScaledVector(this.aim, 6);
  }
}
