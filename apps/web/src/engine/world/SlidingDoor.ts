import { Group, type Scene } from 'three';
import { DOOR, PLAYER } from '../config/gameConfig';
import type { Box, Vec3 } from '../core/math';
import type { PromptId } from '../story/ids';
import type { Interactable } from '../interaction/InteractionSystem';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import { DoorMotion } from './DoorMotion';
import { GeometryBatch } from './GeometryBatch';
import { DOORWAY, LEAF, type DoorId, type DoorSpec } from './layout';
import type { CarMaterials } from './trainMaterials';

export interface DoorRules {
  locked(id: DoorId): boolean;
  /** The player pulls the handle. False when it stays shut. */
  tryOpen(id: DoorId): boolean;
  moved(door: SlidingDoor, opening: boolean): void;
}

/** A connecting door: rules, collider, picture and interaction in one place. */
export class SlidingDoor implements Interactable {
  readonly target: Box;
  readonly motion = new DoorMotion();
  private readonly center: Vec3;
  private readonly moveCollider: (next: Vec3) => void;
  private view: Group | null = null;

  constructor(
    readonly spec: DoorSpec,
    physics: PhysicsWorld,
    private readonly rules: DoorRules,
  ) {
    this.center = { x: 0, y: LEAF.half.y, z: spec.z };
    this.target = {
      center: { x: 0, y: DOORWAY.height / 2, z: spec.z },
      half: { x: DOORWAY.halfWidth, y: DOORWAY.height / 2, z: 0.08 },
    };
    this.moveCollider = physics.addMovingBox({ center: this.center, half: LEAF.half });
  }

  get prompt(): PromptId {
    if (!this.motion.shut) return 'door.close';
    return this.rules.locked(this.spec.id) ? 'door.locked' : 'door.open';
  }

  interact(): void {
    if (this.motion.shut && !this.rules.tryOpen(this.spec.id)) return this.motion.shake();
    this.slide();
  }

  /** Opened by somebody other than the player. */
  open(): void {
    if (this.motion.shut) this.slide();
  }

  close(): void {
    if (!this.motion.shut) this.slide();
  }

  private slide(): void {
    this.motion.use();
    this.rules.moved(this, !this.motion.shut);
  }

  fixedUpdate(step: number, player: Readonly<Vec3>): void {
    const inTheWay =
      Math.abs(player.z - this.spec.z) < PLAYER.radius + LEAF.half.z + 0.05 &&
      Math.abs(player.x) < LEAF.half.x + PLAYER.radius;
    this.motion.update(step, inTheWay);
    // The collider is either shut or out of the way. Sliding it along with the picture
    // would drag a player who is leaning on the door.
    this.moveCollider({ ...this.center, x: this.motion.passable ? DOOR.travel : 0 });
  }

  update(): void {
    if (this.view) this.view.position.x = this.motion.offset;
  }

  attachView(scene: Scene, materials: CarMaterials): void {
    const { x, y, z } = LEAF.half;
    const metal = new GeometryBatch();
    const glass = new GeometryBatch();
    const chrome = new GeometryBatch();
    const slot = { x0: -0.2, x1: 0.16, y0: 1.02, y1: 1.72 };
    metal.box([-x, 0.01, -z], [x, slot.y0, z]);
    metal.box([-x, slot.y1, -z], [x, y * 2, z]);
    metal.box([-x, slot.y0, -z], [slot.x0, slot.y1, z]);
    metal.box([slot.x1, slot.y0, -z], [x, slot.y1, z]);
    glass.box([slot.x0, slot.y0, -0.004], [slot.x1, slot.y1, 0.004]);
    // Handle bars on both faces, on the edge that opens.
    for (const face of [-1, 1]) {
      const hz = face * (z + 0.022);
      chrome.bar([-0.36, 0.86, hz], [-0.36, 1.2, hz], 0.011, 10);
      for (const hy of [0.88, 1.18]) chrome.bar([-0.36, hy, face * z], [-0.36, hy, hz], 0.008, 8);
    }
    this.view = new Group();
    const pane = glass.build(materials.glass);
    pane.castShadow = false;
    pane.renderOrder = 2;
    this.view.add(metal.build(materials.frame), chrome.build(materials.chrome), pane);
    this.view.position.z = this.spec.z;
    scene.add(this.view);
  }
}
