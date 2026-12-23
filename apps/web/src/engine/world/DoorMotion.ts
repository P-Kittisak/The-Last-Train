import { DOOR } from '../config/gameConfig';
import { clamp } from '../core/math';

export type DoorState = 'closed' | 'opening' | 'open' | 'closing';

/** The rules of a sliding door: timing, locking, and never closing on somebody. */
export class DoorMotion {
  state: DoorState = 'closed';
  private progress = 0;
  private rattle = 0;

  /** Slides the other way. */
  use(): void {
    this.state = this.shut ? 'opening' : 'closing';
  }

  /** A locked door only shakes in its frame. */
  shake(): void {
    this.rattle = DOOR.lockedSeconds;
  }

  close(): void {
    if (!this.shut) this.state = 'closing';
  }

  /** Closed, or on its way there. */
  get shut(): boolean {
    return this.state === 'closed' || this.state === 'closing';
  }

  update(step: number, blocked: boolean): void {
    this.rattle = Math.max(0, this.rattle - step);
    if (this.state === 'closing' && blocked) this.state = 'opening';
    if (this.state === 'opening') this.progress += step / DOOR.openSeconds;
    if (this.state === 'closing') this.progress -= step / DOOR.openSeconds;
    this.progress = clamp(this.progress, 0, 1);
    if (this.state === 'opening' && this.progress === 1) this.state = 'open';
    if (this.state === 'closing' && this.progress === 0) this.state = 'closed';
  }

  /** Open wide enough for a person to step through. */
  get passable(): boolean {
    return this.progress > 0.6;
  }

  /** How far the leaf has slid, in metres. */
  get offset(): number {
    const p = this.progress;
    const eased = p * p * (3 - 2 * p);
    const shake = Math.sin(this.rattle * 70) * 0.012 * (this.rattle / DOOR.lockedSeconds);
    return eased * DOOR.travel + Math.max(0, shake);
  }
}
