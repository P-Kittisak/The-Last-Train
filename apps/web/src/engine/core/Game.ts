import { PHYSICS } from '../config/gameConfig';
import { InputManager } from '../input/InputManager';
import type { TouchInput } from '../input/TouchInput';
import type { InputMode } from '../input/types';
import { AudioSystem } from '../audio/AudioSystem';
import type { GameState } from '../story/state';
import type { Story } from '../story/Story';
import { chooseTier, QUALITY, type QualityProfile } from '../render/quality';
import { RenderPipeline } from '../render/RenderPipeline';
import { PlatformStage } from '../title/PlatformStage';
import { TrainStage } from '../world/TrainStage';
import { EventBus } from './EventBus';
import { FixedStep } from './FixedStep';
import type { GameEvents, GamePhase, GameSettings, Stage } from './types';

/** The whole engine behind one door. The UI calls these methods and listens to `events`. */
export class Game {
  readonly events = new EventBus<GameEvents>();
  readonly audio = new AudioSystem();
  private readonly pipeline: RenderPipeline;
  private readonly input: InputManager;
  private readonly clock = new FixedStep(PHYSICS.step, PHYSICS.maxStepsPerFrame);
  private readonly abort = new AbortController();
  private readonly resizeObserver: ResizeObserver;
  private stage: Stage | null = null;
  private phase: GamePhase = 'title';
  /** Bumped on every stage change, so a slow load that was abandoned is thrown away. */
  private generation = 0;
  private lastFrame = 0;
  private fpsFrames = 0;
  private fpsTime = 0;
  /** Something opaque hides the picture, such as a film. Nothing is drawn until it is gone. */
  covered = false;
  /** While paused, draw only when something changed. */
  private dirty = true;

  /** Throws when the browser cannot provide WebGL 2. */
  constructor(
    canvas: HTMLCanvasElement,
    private settings: GameSettings,
  ) {
    this.pipeline = new RenderPipeline(canvas);
    this.input = new InputManager(canvas, {
      onPause: () => this.pause(),
      onModeChange: (mode) => this.events.emit('inputMode', mode),
      onLockChange: (locked) => {
        this.events.emit('pointerLock', locked);
        // Esc releases the mouse without sending a key press.
        if (!locked && this.phase === 'playing') this.pause();
        // The browser may grant a lock after the player has already paused again.
        else if (this.phase !== 'playing') this.input.desktop.unlock();
      },
    });
    this.events.on('story', (event) => this.onStory(event));
    const { signal } = this.abort;
    document.addEventListener('visibilitychange', () => document.hidden && this.pause(), { signal });
    canvas.addEventListener('webglcontextlost', () => this.fail('contextLost'), { signal });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault(), { signal });
    this.resizeObserver = new ResizeObserver(() => {
      this.pipeline.resize();
      this.dirty = true;
    });
    this.resizeObserver.observe(canvas);
    this.applySettings(settings);
    this.pipeline.renderer.setAnimationLoop(this.frame);
  }

  get touch(): TouchInput {
    return this.input.touch;
  }

  get inputMode(): InputMode {
    return this.input.mode;
  }

  get currentPhase(): GamePhase {
    return this.phase;
  }

  get quality(): QualityProfile {
    const { quality } = this.settings;
    if (quality !== 'auto') return QUALITY[quality];
    const tier = chooseTier({
      mode: this.input.mode,
      gpu: this.pipeline.gpu,
      cores: navigator.hardwareConcurrency || 4,
      memory: (navigator as { deviceMemory?: number }).deviceMemory,
    });
    return QUALITY[tier];
  }

  applySettings(settings: GameSettings): void {
    this.settings = settings;
    this.input.configure(settings.sensitivity, settings.invertY);
    const { quality } = this;
    this.pipeline.configure(quality, settings.brightness);
    this.audio.configure({ master: settings.volume, effects: settings.effects, ambience: settings.ambience });
    this.stage?.applySettings(settings, quality);
    this.dirty = true;
  }

  async showTitle(): Promise<void> {
    if (this.phase === 'error') return;
    const generation = ++this.generation;
    this.input.setEnabled(false);
    this.input.desktop.unlock();
    this.setPhase('title');
    if (this.stage instanceof PlatformStage) return;
    try {
      const stage = await PlatformStage.load();
      if (generation === this.generation) this.swap(stage);
      else stage.dispose();
    } catch (error) {
      console.error('Loading the title screen failed', error);
      if (generation === this.generation) this.fail('load');
    }
  }

  /** The running story, or null while no train is loaded. */
  get story(): Story | null {
    return this.stage instanceof TrainStage ? this.stage.story : null;
  }

  /** The state to save, or null when there is nothing worth saving. */
  snapshot(): GameState | null {
    return this.stage instanceof TrainStage && !this.stage.story.over ? this.stage.snapshot() : null;
  }

  async loadTrain(state: GameState): Promise<void> {
    if (this.phase === 'error') return;
    const generation = ++this.generation;
    const current = (): boolean => generation === this.generation;
    this.input.setEnabled(false);
    this.setPhase('loading');
    let stage: TrainStage | null = null;
    try {
      // The last train goes first, so two are never in memory together.
      if (this.stage instanceof TrainStage) this.drop();
      stage = await TrainStage.load(this.pipeline.renderer, this.events, this.audio, state, this.quality, (progress) => {
        if (current()) this.events.emit('progress', progress);
      });
      if (!current()) return stage.dispose();
      this.events.emit('progress', { step: 'shaders', ratio: 0.85 });
      stage.applySettings(this.settings, this.quality);
      await this.pipeline.compile(stage);
      if (!current()) return stage.dispose();
      this.swap(stage);
      await this.pipeline.warmUp(stage, (done) => current() && this.events.emit('progress', { step: 'shaders', ratio: Math.min(1, 0.88 + done * 0.015) }));
      if (!current()) return;
      this.events.emit('progress', { step: 'shaders', ratio: 1 });
      this.setPhase('ready');
    } catch (error) {
      console.error('Loading the train failed', error);
      stage?.dispose();
      if (current()) this.fail('load');
    }
  }

  /** Starts or resumes play. Call from a click or tap: browsers require one for mouse capture. */
  play(): void {
    if (this.phase !== 'ready' && this.phase !== 'paused') return;
    this.audio.suspend(false);
    // Paused in the middle of a conversation: go back to it, not to walking about.
    if (this.story?.modal) {
      this.setPhase('modal');
      return;
    }
    this.resume();
  }

  pause(): void {
    if (this.phase !== 'playing' && this.phase !== 'modal') return;
    this.input.setEnabled(false);
    this.setPhase('paused');
    this.audio.suspend(true);
    this.input.desktop.unlock();
  }

  private resume(): void {
    this.clock.reset();
    this.input.setEnabled(true);
    this.setPhase('playing');
    if (this.input.mode === 'desktop') void this.input.desktop.lock();
  }

  /** A document, a conversation or a puzzle stops the world and frees the mouse. */
  private onStory(event: GameEvents['story']): void {
    if (event.type === 'modal') {
      if (event.modal && this.phase === 'playing') {
        this.input.setEnabled(false);
        this.setPhase('modal');
        this.input.desktop.unlock();
      } else if (!event.modal && this.phase === 'modal' && !this.story?.over) this.resume();
    } else if (event.type === 'ending' || event.type === 'gameOver') {
      this.input.setEnabled(false);
      this.setPhase('over');
      this.input.desktop.unlock();
    }
  }

  dispose(): void {
    this.generation++;
    this.pipeline.renderer.setAnimationLoop(null);
    this.abort.abort();
    this.resizeObserver.disconnect();
    this.input.dispose();
    this.stage?.dispose();
    this.pipeline.dispose();
    this.audio.dispose();
    this.events.clear();
  }

  private readonly frame = (now: number): void => {
    const delta = Math.max(0, (now - this.lastFrame) / 1000);
    this.lastFrame = now;
    const { stage } = this;
    if (!stage || this.covered || this.phase === 'error') return;
    const frozen = this.phase === 'paused' || this.phase === 'ready';
    if (frozen && !this.dirty) return;
    this.dirty = false;

    if (this.phase === 'playing') {
      const input = this.input.sample();
      stage.handleInput(input);
      const alpha = this.clock.advance(delta, (step) => stage.fixedUpdate(step, input));
      stage.update(Math.min(delta, 0.1), alpha);
    } else {
      stage.update(frozen ? 0 : Math.min(delta, 0.1), 1);
    }
    this.pipeline.render(delta);
    // Loading blocks the main thread on purpose; do not mistake that for a slow GPU.
    if (this.phase === 'playing' || this.phase === 'title') this.pipeline.measure(delta);
    this.countFps(delta);
  };

  private swap(next: Stage): void {
    const previous = this.stage;
    this.stage = next;
    next.applySettings(this.settings, this.quality);
    this.pipeline.setStage(next);
    previous?.dispose();
    this.dirty = true;
  }

  private drop(): void {
    const previous = this.stage;
    this.stage = null;
    this.pipeline.setStage(null);
    previous?.dispose();
  }

  private setPhase(phase: GamePhase): void {
    if (phase === this.phase) return;
    this.phase = phase;
    this.events.emit('phase', phase);
  }

  private fail(reason: GameEvents['error']): void {
    this.generation++;
    this.input.setEnabled(false);
    this.input.desktop.unlock();
    this.setPhase('error');
    this.events.emit('error', reason);
  }

  private countFps(delta: number): void {
    this.fpsFrames++;
    this.fpsTime += delta;
    if (this.fpsTime < 0.5) return;
    this.events.emit('fps', Math.round(this.fpsFrames / this.fpsTime));
    this.fpsFrames = this.fpsTime = 0;
  }
}
