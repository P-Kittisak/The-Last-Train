import { LOOK } from '../config/gameConfig';
import type { InputAction, InputSource, MutableInputFrame } from './types';

// Physical key codes, so WASD keeps its position on Thai and Japanese layouts.
const ACTIONS: Readonly<Record<string, InputAction>> = {
  KeyE: 'interact',
  KeyC: 'crouch',
  KeyF: 'flashlight',
  Tab: 'inventory',
  KeyI: 'inventory',
};
const MOVE_KEYS = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight',
]);

export interface DesktopInputHooks {
  onPause(): void;
  onLockChange(locked: boolean): void;
  onUsed(): void;
}

/** Keyboard and mouse. Looks through pointer lock, or by dragging when lock is unavailable. */
export class DesktopInput implements InputSource {
  sensitivity = 1;
  invertY = false;
  enabled = false;

  private readonly held = new Set<string>();
  private readonly pressed = new Set<InputAction>();
  private lookX = 0;
  private lookY = 0;
  private dragging = false;
  private readonly abort = new AbortController();

  constructor(
    private readonly canvas: HTMLElement,
    private readonly hooks: DesktopInputHooks,
  ) {
    const { signal } = this.abort;
    window.addEventListener('keydown', this.onKeyDown, { signal });
    window.addEventListener('keyup', (e) => this.held.delete(e.code), { signal });
    window.addEventListener('blur', () => this.reset(), { signal });
    canvas.addEventListener('pointerdown', this.onPointerDown, { signal });
    window.addEventListener('pointerup', () => (this.dragging = false), { signal });
    window.addEventListener('pointermove', this.onPointerMove, { signal });
    document.addEventListener('pointerlockchange', () => hooks.onLockChange(this.locked), { signal });
  }

  get locked(): boolean {
    return document.pointerLockElement === this.canvas;
  }

  /** Browsers refuse a new lock for about a second after Esc; the next click tries again. */
  async lock(): Promise<void> {
    if (this.locked) return;
    try {
      await this.canvas.requestPointerLock();
    } catch {
      // Dragging still turns the camera, so play continues without the lock.
    }
  }

  unlock(): void {
    if (this.locked) document.exitPointerLock();
  }

  collect(frame: MutableInputFrame): void {
    const down = (...codes: string[]): number => (codes.some((c) => this.held.has(c)) ? 1 : 0);
    frame.moveX += down('KeyD', 'ArrowRight') - down('KeyA', 'ArrowLeft');
    frame.moveY += down('KeyW', 'ArrowUp') - down('KeyS', 'ArrowDown');
    frame.sprint ||= down('ShiftLeft', 'ShiftRight') === 1;
    frame.lookX += this.lookX;
    frame.lookY += this.lookY;
    for (const action of this.pressed) frame.pressed.add(action);
    this.lookX = this.lookY = 0;
    this.pressed.clear();
  }

  reset(): void {
    this.held.clear();
    this.pressed.clear();
    this.lookX = this.lookY = 0;
    this.dragging = false;
  }

  dispose(): void {
    this.abort.abort();
    this.unlock();
  }

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    if (!this.enabled || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (!e.repeat) this.hooks.onPause();
      return;
    }
    const action = ACTIONS[e.code];
    if (!action && !MOVE_KEYS.has(e.code)) return;
    e.preventDefault();
    this.hooks.onUsed();
    if (action && !e.repeat) this.pressed.add(action);
    this.held.add(e.code);
  };

  private readonly onPointerDown = (e: PointerEvent): void => {
    if (!this.enabled || e.pointerType !== 'mouse') return;
    this.hooks.onUsed();
    this.dragging = true;
    void this.lock();
  };

  private readonly onPointerMove = (e: PointerEvent): void => {
    if (!this.enabled || e.pointerType !== 'mouse' || !(this.locked || this.dragging)) return;
    const scale = LOOK.mouse * this.sensitivity;
    this.lookX += e.movementX * scale;
    this.lookY += e.movementY * scale * (this.invertY ? -1 : 1);
  };
}
