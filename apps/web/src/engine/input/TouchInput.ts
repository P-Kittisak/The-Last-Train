import { LOOK } from '../config/gameConfig';
import type { InputAction, InputSource, MutableInputFrame } from './types';

/** On-screen controls. The UI draws them and reports gestures here; no DOM in this class. */
export class TouchInput implements InputSource {
  sensitivity = 1;
  invertY = false;
  private moveX = 0;
  private moveY = 0;
  private lookX = 0;
  private lookY = 0;
  private sprint = false;
  private readonly pressed = new Set<InputAction>();

  constructor(private readonly onUsed: () => void) {}

  /** Joystick deflection, each axis -1..1 with +y pushing forward. */
  setMove(x: number, y: number): void {
    this.onUsed();
    const { x: mx, y: my } = shapeStick(x, y);
    this.moveX = mx;
    this.moveY = my;
  }

  addLook(dxPixels: number, dyPixels: number): void {
    this.onUsed();
    const scale = LOOK.touch * this.sensitivity;
    this.lookX += dxPixels * scale;
    this.lookY += dyPixels * scale * (this.invertY ? -1 : 1);
  }

  setSprint(on: boolean): void {
    this.sprint = on;
  }

  press(action: InputAction): void {
    this.onUsed();
    this.pressed.add(action);
  }

  collect(frame: MutableInputFrame): void {
    frame.moveX += this.moveX;
    frame.moveY += this.moveY;
    frame.lookX += this.lookX;
    frame.lookY += this.lookY;
    frame.sprint ||= this.sprint;
    for (const action of this.pressed) frame.pressed.add(action);
    this.lookX = this.lookY = 0;
    this.pressed.clear();
  }

  reset(): void {
    this.moveX = this.moveY = this.lookX = this.lookY = 0;
    this.sprint = false;
    this.pressed.clear();
  }
}

/** Radial dead zone, then rescale so movement starts from zero instead of jumping. */
export function shapeStick(x: number, y: number, deadZone = 0.14): { x: number; y: number } {
  const length = Math.hypot(x, y);
  if (length <= deadZone) return { x: 0, y: 0 };
  const scaled = Math.min(1, (length - deadZone) / (1 - deadZone));
  return { x: (x / length) * scaled, y: (y / length) * scaled };
}
