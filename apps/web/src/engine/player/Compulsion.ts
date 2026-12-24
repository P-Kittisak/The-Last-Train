import { clamp, turnBetween, type Vec3 } from '../core/math';

interface Held {
  /** Followed while it moves. */
  at: Readonly<Vec3>;
  time: number;
  turn: number;
  hold: number;
  stare: number;
}

const ease = (u: number): number => 1 - (1 - clamp(u, 0, 1)) ** 3;

/** Turns the player's head towards something they did not choose to look at, and keeps it there. */
export class Compulsion {
  /** Cuts to the sight instead of swinging there, for players whom motion makes ill. */
  instant = false;
  private held: Held | null = null;

  get active(): boolean {
    return this.held !== null;
  }

  /** How far the sight also narrows the view, 0..1. */
  get staring(): number {
    return this.held?.stare ?? 0;
  }

  /** `turn` seconds to get there, then `hold` seconds without being able to look away. */
  to(at: Readonly<Vec3>, turn: number, hold = Infinity, stare = 0): void {
    this.held = { at, turn, hold, stare, time: 0 };
  }

  release(): void {
    this.held = null;
  }

  update(delta: number, player: { yaw: number; pitch: number }, eye: Readonly<Vec3>): void {
    const { held } = this;
    if (!held) return;
    const before = held.turn > 0 ? ease(held.time / held.turn) : 0;
    held.time += delta;
    const after = this.instant || held.turn === 0 ? 1 : ease(held.time / held.turn);
    // The share of the way that is still left, so a moving sight is caught in time.
    const share = before >= 1 ? 1 : (after - before) / (1 - before);
    const [dx, dy, dz] = [held.at.x - eye.x, held.at.y - eye.y, held.at.z - eye.z];
    player.yaw += turnBetween(player.yaw, Math.atan2(-dx, -dz)) * share;
    player.pitch += (clamp(Math.atan2(dy, Math.hypot(dx, dz)), -1.2, 1.2) - player.pitch) * share;
    if (held.time >= held.turn + held.hold) this.held = null;
  }
}
