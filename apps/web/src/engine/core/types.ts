import type { PerspectiveCamera, Scene, WebGLRenderer } from 'three';
import type { InputFrame, InputMode } from '../input/types';
import type { QualityProfile } from '../render/quality';
import type { PromptId } from '../story/ids';
import type { StoryEvent } from '../story/Story';

export type LoadStepId = 'fonts' | 'physics' | 'textures' | 'models' | 'train' | 'shaders';

export interface PlayerState {
  crouching: boolean;
  sprinting: boolean;
  flashlight: boolean;
  hidden: boolean;
}

export type GamePhase = 'title' | 'loading' | 'ready' | 'playing' | 'modal' | 'paused' | 'over' | 'error';

export interface GameEvents {
  phase: GamePhase;
  progress: { step: LoadStepId; ratio: number };
  prompt: PromptId | null;
  /** Everything the story says or does. */
  story: StoryEvent;
  /** 0..100. */
  sanity: number;
  player: PlayerState;
  inputMode: InputMode;
  pointerLock: boolean;
  fps: number;
  error: 'webgl' | 'contextLost' | 'load';
}

export interface GameSettings {
  quality: 'auto' | 'low' | 'medium' | 'high';
  sensitivity: number;
  invertY: boolean;
  fov: number;
  brightness: number;
  /** Turns off head bob, carriage sway and light flicker. */
  reduceMotion: boolean;
  /** 0..1 each. */
  volume: number;
  effects: number;
  ambience: number;
}

/** One self-contained 3D situation: the title platform, or the train. */
export interface Stage {
  readonly scene: Scene;
  readonly camera: PerspectiveCamera;
  /** False for scenes built from see-through cards, which the effect would treat as solid. */
  readonly ambientOcclusion: boolean;
  /** 0 broken to 1 calm; bends the final picture. */
  readonly mind?: number;
  /** Once per rendered frame, before any simulation step. */
  handleInput(input: InputFrame): void;
  /** Zero or more times per frame, always with the same step. */
  fixedUpdate(step: number, input: InputFrame): void;
  /** Once per frame after simulation; `alpha` blends between the last two steps. */
  update(delta: number, alpha: number): void;
  /** Shows the scene from one place after another, with nothing hidden, so every picture and shader reaches the graphics card during loading. */
  tour?(): Iterable<void>;
  /** Extra passes, such as mirror images, right before the main picture. */
  beforeRender?(renderer: WebGLRenderer): void;
  resize(aspect: number): void;
  applySettings(settings: GameSettings, quality: QualityProfile): void;
  dispose(): void;
}
