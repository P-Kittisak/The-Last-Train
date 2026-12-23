import type RapierModule from '@dimforge/rapier3d-compat';
import type { Collider, KinematicCharacterController, RigidBody, World } from '@dimforge/rapier3d-compat';
import { PHYSICS, PLAYER } from '../config/gameConfig';
import type { Box, Vec3 } from '../core/math';

type Rapier = typeof RapierModule;

/** Collision groups: membership in the high 16 bits, what it may touch in the low 16. */
const CHARACTER_GROUPS = 0x0002_ffff;
const CHARACTER_FILTER = 0xffff_fffd;

/** Thin wrapper, so the rest of the engine never touches Rapier types directly. */
export class PhysicsWorld {
  private constructor(
    private readonly rapier: Rapier,
    private readonly world: World,
  ) {}

  /** Loaded on demand: the title screen should not wait for the physics WebAssembly. */
  static async create(): Promise<PhysicsWorld> {
    const { default: rapier } = await import('@dimforge/rapier3d-compat');
    await rapier.init();
    const world = new rapier.World({ x: 0, y: PHYSICS.gravity, z: 0 });
    world.timestep = PHYSICS.step;
    return new PhysicsWorld(rapier, world);
  }

  addStaticBox({ center, half }: Box): void {
    const desc = this.rapier.ColliderDesc.cuboid(half.x, half.y, half.z).setTranslation(center.x, center.y, center.z);
    this.world.createCollider(desc);
  }

  addMovingBox({ center, half }: Box): (next: Vec3) => void {
    const body = this.world.createRigidBody(
      this.rapier.RigidBodyDesc.kinematicPositionBased().setTranslation(center.x, center.y, center.z),
    );
    this.world.createCollider(this.rapier.ColliderDesc.cuboid(half.x, half.y, half.z), body);
    return (next) => body.setNextKinematicTranslation(next);
  }

  addCharacter(feet: Vec3): CharacterBody {
    return new CharacterBody(this.rapier, this.world, feet);
  }

  /** Distance to the first solid thing along a ray, ignoring the player. */
  distance(from: Vec3, direction: Vec3, max: number): number {
    const ray = new this.rapier.Ray(from, direction);
    const hit = this.world.castRay(ray, max, true, undefined, CHARACTER_FILTER);
    return hit ? hit.timeOfImpact : max;
  }

  step(): void {
    this.world.step();
  }

  dispose(): void {
    this.world.free();
  }
}

/** An upright capsule that slides along walls and can change height. Positions are at the feet. */
export class CharacterBody {
  private readonly body: RigidBody;
  private readonly collider: Collider;
  private readonly controller: KinematicCharacterController;
  private height: number = PLAYER.standHeight;
  private readonly position: Vec3;

  constructor(
    private readonly rapier: Rapier,
    private readonly world: World,
    feet: Vec3,
  ) {
    this.position = { ...feet };
    this.body = world.createRigidBody(rapier.RigidBodyDesc.kinematicPositionBased());
    this.collider = world.createCollider(
      rapier.ColliderDesc.capsule(this.halfSegment(this.height), PLAYER.radius).setCollisionGroups(CHARACTER_GROUPS),
      this.body,
    );
    this.body.setTranslation(this.centre(), true);
    this.controller = world.createCharacterController(0.02);
    this.controller.enableAutostep(0.2, 0.1, false);
    this.controller.enableSnapToGround(0.2);
  }

  get feet(): Readonly<Vec3> {
    return this.position;
  }

  /** Moves as far as the surroundings allow and returns the distance actually covered. */
  move(delta: Vec3): Vec3 {
    this.controller.computeColliderMovement(this.collider, delta);
    const moved = this.controller.computedMovement();
    this.position.x += moved.x;
    this.position.y += moved.y;
    this.position.z += moved.z;
    this.body.setNextKinematicTranslation(this.centre());
    return { x: moved.x, y: moved.y, z: moved.z };
  }

  teleport(feet: Vec3): void {
    Object.assign(this.position, feet);
    this.body.setTranslation(this.centre(), true);
    this.body.setNextKinematicTranslation(this.centre());
  }

  get grounded(): boolean {
    return this.controller.computedGrounded();
  }

  fits(height: number): boolean {
    // Slightly smaller than the real capsule, so touching a wall or the floor is not a hit.
    const margin = 0.04;
    const shape = new this.rapier.Capsule(this.halfSegment(height) - margin, PLAYER.radius - margin);
    const { x, y, z } = this.position;
    const centre = { x, y: y + height / 2 + margin, z };
    return this.world.intersectionWithShape(centre, { x: 0, y: 0, z: 0, w: 1 }, shape, undefined, undefined, this.collider) === null;
  }

  setHeight(height: number): void {
    if (height === this.height) return;
    this.height = height;
    this.collider.setHalfHeight(this.halfSegment(height));
    this.body.setTranslation(this.centre(), true);
  }

  private halfSegment(height: number): number {
    return height / 2 - PLAYER.radius;
  }

  private centre(): Vec3 {
    return { x: this.position.x, y: this.position.y + this.height / 2, z: this.position.z };
  }
}
