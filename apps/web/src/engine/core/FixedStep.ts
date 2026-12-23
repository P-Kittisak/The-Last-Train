/** Turns variable frame times into fixed simulation steps plus an interpolation factor. */
export class FixedStep {
  private accumulator = 0;

  constructor(
    readonly step: number,
    private readonly maxSteps: number,
  ) {}

  /** Runs `tick` as often as needed and returns how far we are into the next step (0..1). */
  advance(delta: number, tick: (step: number) => void): number {
    this.accumulator = Math.min(this.accumulator + Math.max(0, delta), this.step * this.maxSteps);
    // The epsilon keeps a frame of exactly one step from being skipped by rounding.
    while (this.accumulator + 1e-9 >= this.step) {
      tick(this.step);
      this.accumulator = Math.max(0, this.accumulator - this.step);
    }
    return this.accumulator / this.step;
  }

  reset(): void {
    this.accumulator = 0;
  }
}
