import { DesktopInput } from './DesktopInput';
import { detectInputMode, readCapabilities } from './detectInput';
import { TouchInput } from './TouchInput';
import { emptyFrame, type InputFrame, type InputMode } from './types';

export interface InputHooks {
  onPause(): void;
  onModeChange(mode: InputMode): void;
  onLockChange(locked: boolean): void;
}

/** Owns every input source, merges them into one frame and tracks which device is in use. */
export class InputManager {
  readonly touch: TouchInput;
  readonly desktop: DesktopInput;
  mode: InputMode;

  constructor(
    canvas: HTMLElement,
    private readonly hooks: InputHooks,
  ) {
    this.mode = detectInputMode(readCapabilities());
    this.touch = new TouchInput(() => this.use('touch'));
    this.desktop = new DesktopInput(canvas, {
      onPause: hooks.onPause,
      onLockChange: hooks.onLockChange,
      onUsed: () => this.use('desktop'),
    });
    window.addEventListener('pointerdown', this.onPointerDown, true);
  }

  configure(sensitivity: number, invertY: boolean): void {
    for (const source of [this.desktop, this.touch]) {
      source.sensitivity = sensitivity;
      source.invertY = invertY;
    }
  }

  setEnabled(enabled: boolean): void {
    this.desktop.enabled = enabled;
    this.reset();
  }

  sample(): InputFrame {
    const frame = emptyFrame();
    this.desktop.collect(frame);
    this.touch.collect(frame);
    // Diagonal keys must not be faster than walking straight.
    const length = Math.hypot(frame.moveX, frame.moveY);
    if (length > 1) {
      frame.moveX /= length;
      frame.moveY /= length;
    }
    return frame;
  }

  reset(): void {
    this.desktop.reset();
    this.touch.reset();
  }

  dispose(): void {
    window.removeEventListener('pointerdown', this.onPointerDown, true);
    this.desktop.dispose();
  }

  private readonly onPointerDown = (e: PointerEvent): void => {
    if (e.pointerType === 'touch') this.use('touch');
  };

  private use(mode: InputMode): void {
    if (mode === this.mode) return;
    this.mode = mode;
    this.hooks.onModeChange(mode);
  }
}
