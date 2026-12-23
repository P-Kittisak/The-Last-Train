import { PHYSICS, PLAYER } from '../config/gameConfig';
import { clamp, damp, lerp, type Vec3 } from '../core/math';
import type { PlayerState } from '../core/types';
import type { InputFrame } from '../input/types';
import type { CharacterBody } from '../physics/PhysicsWorld';

/** First-person movement rules. No rendering here, so it runs unchanged in tests. */
export class Player {
  yaw = 0;
  pitch = 0;
  /** Distance walked, which drives head bob and footsteps. */
  distance = 0;
  readonly state: Omit<PlayerState, 'hidden'> = { crouching: false, sprinting: false, flashlight: false };

  private velocityX = 0;
  private velocityZ = 0;
  private fallSpeed = 0;
  private eyeHeight: number = PLAYER.standHeight - PLAYER.eyeBelowTop;
  private previous: Vec3;

  constructor(
    private readonly body: CharacterBody,
    private readonly onNoHeadroom: () => void = () => {},
  ) {
    this.previous = { ...body.feet };
  }

  get feet(): Readonly<Vec3> {
    return this.body.feet;
  }

  /** Horizontal speed in metres per second. */
  get speed(): number {
    return Math.hypot(this.velocityX, this.velocityZ);
  }

  handleInput(input: InputFrame): void {
    this.yaw -= input.lookX;
    this.pitch = clamp(this.pitch - input.lookY, -PLAYER.maxPitch, PLAYER.maxPitch);
    if (input.pressed.has('flashlight')) this.state.flashlight = !this.state.flashlight;
    if (input.pressed.has('crouch')) this.toggleCrouch();
    const moving = Math.hypot(input.moveX, input.moveY) > 0.1;
    // Sprinting is forwards only, and standing up for it takes a deliberate press.
    this.state.sprinting = input.sprint && moving && input.moveY > 0.3 && !this.state.crouching;
  }

  fixedUpdate(step: number, input: InputFrame): void {
    this.previous = { ...this.body.feet };
    const speed = this.state.crouching ? PLAYER.crouchSpeed : this.state.sprinting ? PLAYER.sprintSpeed : PLAYER.walkSpeed;
    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    const targetX = (input.moveX * cos - input.moveY * sin) * speed;
    const targetZ = (-input.moveX * sin - input.moveY * cos) * speed;
    const blend = damp(PLAYER.acceleration, step);
    this.velocityX = lerp(this.velocityX, targetX, blend);
    this.velocityZ = lerp(this.velocityZ, targetZ, blend);
    this.fallSpeed += PHYSICS.gravity * step;

    const moved = this.body.move({ x: this.velocityX * step, y: this.fallSpeed * step, z: this.velocityZ * step });
    if (this.body.grounded) this.fallSpeed = 0;
    // Take the speed from what really happened, so walking into a wall does not bob the head.
    this.velocityX = moved.x / step;
    this.velocityZ = moved.z / step;
    this.distance += Math.hypot(moved.x, moved.z);
  }

  /** Smoothed eye position between the last two physics steps. */
  eye(alpha: number, delta: number): Vec3 {
    const height = this.state.crouching ? PLAYER.crouchHeight : PLAYER.standHeight;
    this.eyeHeight = lerp(this.eyeHeight, height - PLAYER.eyeBelowTop, damp(PLAYER.crouchBlend, delta));
    const now = this.body.feet;
    return {
      x: lerp(this.previous.x, now.x, alpha),
      y: lerp(this.previous.y, now.y, alpha) + this.eyeHeight,
      z: lerp(this.previous.z, now.z, alpha),
    };
  }

  /** Puts the player somewhere else at once, without a glide in between. */
  teleport(to: Vec3, yaw?: number): void {
    this.body.teleport(to);
    this.previous = { ...to };
    this.velocityX = this.velocityZ = this.fallSpeed = 0;
    if (yaw !== undefined) this.yaw = yaw;
  }

  private toggleCrouch(): void {
    if (this.state.crouching && !this.body.fits(PLAYER.standHeight)) {
      this.onNoHeadroom();
      return;
    }
    this.state.crouching = !this.state.crouching;
    this.body.setHeight(this.state.crouching ? PLAYER.crouchHeight : PLAYER.standHeight);
  }
}
