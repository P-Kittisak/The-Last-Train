const LEVELS = [1, 0.85, 0.72, 0.6, 0.5] as const;
const WINDOW_SECONDS = 1;
/** Below about 55 FPS counts as slow. */
const SLOW_MS = 18.2;
const GOOD_MS = 17.2;
const GOOD_WINDOWS_TO_RAISE = 5;

/**
 * Lowers render resolution while the GPU cannot keep up and restores it afterwards.
 * If a lower resolution does not help (a 30 Hz power-saving mode, or a CPU limit),
 * it goes back up instead of leaving the picture blurry for nothing.
 */
export class AdaptiveResolution {
  private level = 0;
  /** Best level we may still climb to. */
  private ceiling = 0;
  private elapsed = 0;
  private frames = 0;
  private goodWindows = 0;
  private hold = 0;
  private beforeDrop: { ms: number; level: number } | null = null;
  private justRaised = false;

  get scale(): number {
    return LEVELS[this.level] ?? 1;
  }

  /** Feed every frame's duration in seconds. Returns true when `scale` changed. */
  sample(delta: number): boolean {
    // A hidden tab or a loading hitch says nothing about rendering speed.
    if (delta <= 0 || delta > 0.25) return false;
    this.elapsed += delta;
    this.frames++;
    if (this.elapsed < WINDOW_SECONDS) return false;
    const ms = (this.elapsed / this.frames) * 1000;
    this.hold = Math.max(0, this.hold - this.elapsed);
    this.elapsed = this.frames = 0;
    return this.judge(ms);
  }

  reset(): void {
    this.level = this.ceiling = this.elapsed = this.frames = this.goodWindows = this.hold = 0;
    this.beforeDrop = null;
    this.justRaised = false;
  }

  private judge(ms: number): boolean {
    const before = this.level;
    if (this.beforeDrop && ms > SLOW_MS && this.level === LEVELS.length - 1 && ms > this.beforeDrop.ms * 0.92) {
      // Every step down was useless: resolution is not the bottleneck.
      this.level = this.beforeDrop.level;
      this.beforeDrop = null;
      this.hold = 60;
      return this.level !== before;
    }
    if (ms > SLOW_MS) {
      this.goodWindows = 0;
      if (this.justRaised) this.ceiling = Math.min(this.level + 1, LEVELS.length - 1);
      if (this.hold === 0 && this.level < LEVELS.length - 1) {
        this.beforeDrop ??= { ms, level: this.level };
        this.level++;
      }
      this.justRaised = false;
    } else {
      this.beforeDrop = null;
      this.goodWindows = ms < GOOD_MS ? this.goodWindows + 1 : 0;
      this.justRaised = false;
      if (this.goodWindows >= GOOD_WINDOWS_TO_RAISE && this.level > this.ceiling) {
        this.level--;
        this.goodWindows = 0;
        this.justRaised = true;
      }
    }
    return this.level !== before;
  }
}
