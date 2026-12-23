import { ACESFilmicToneMapping, HalfFloatType, PCFShadowMap, Vector2, WebGLRenderer, WebGLRenderTarget, type Object3D } from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import type { Stage } from '../core/types';
import { AdaptiveResolution } from './AdaptiveResolution';
import { FilmShader } from './FilmShader';
import type { QualityProfile } from './quality';

/** Shows what is hidden, and can put it back. */
function revealAll(stage: Stage): { undo(): void; redo(): void } {
  const hidden: Object3D[] = [];
  stage.scene.traverse((o) => {
    if (!o.visible) hidden.push(o);
  });
  const show = (visible: boolean): void => hidden.forEach((o) => (o.visible = visible));
  show(true);
  return { undo: () => show(false), redo: () => show(true) };
}

/** Owns the renderer, the canvas size and the post-processing chain. */
export class RenderPipeline {
  readonly renderer: WebGLRenderer;
  private readonly adaptive = new AdaptiveResolution();
  private composer: EffectComposer | null = null;
  private film: ShaderPass | null = null;
  private stage: Stage | null = null;
  private quality: QualityProfile | null = null;
  private time = 0;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.shadowMap.type = PCFShadowMap;
  }

  /** Graphics card name, used to pick a starting quality. */
  get gpu(): string {
    const gl = this.renderer.getContext();
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    return String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  }

  setStage(stage: Stage | null): void {
    this.stage = stage;
    this.adaptive.reset();
    this.rebuild();
  }

  configure(quality: QualityProfile, brightness: number): void {
    this.renderer.toneMappingExposure = brightness;
    if (quality === this.quality) return;
    this.quality = quality;
    this.renderer.shadowMap.enabled = quality.shadows;
    this.adaptive.reset();
    this.rebuild();
  }

  /** Compiles shaders up front so the first look around does not stutter. */
  async compile(stage: Stage): Promise<void> {
    const reveal = revealAll(stage);
    const compiled = this.renderer.compileAsync(stage.scene, stage.camera);
    reveal.undo();
    await compiled;
  }

  /** Draws everything once. Uploading pictures is what stutters, and only drawing uploads them. */
  async warmUp(stage: Stage, onStep: (done: number) => void): Promise<void> {
    if (!stage.tour) return;
    const reveal = revealAll(stage);
    let done = 0;
    for (const _ of stage.tour()) {
      reveal.redo();
      this.render(0);
      reveal.undo();
      onStep(++done);
      // Let the loading bar move.
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  }

  resize(): void {
    const width = Math.max(1, this.canvas.clientWidth);
    const height = Math.max(1, this.canvas.clientHeight);
    const ratio = Math.min(window.devicePixelRatio, this.quality?.maxPixelRatio ?? 1) * this.adaptive.scale;
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(width, height, false);
    this.composer?.setPixelRatio(ratio);
    this.composer?.setSize(width, height);
    this.stage?.resize(width / height);
  }

  render(delta: number): void {
    if (!this.stage) return;
    this.time += delta;
    if (this.film) {
      this.film.uniforms['uTime']!.value = this.time;
      this.film.uniforms['uMind']!.value = this.stage.mind ?? 1;
    }
    this.stage.beforeRender?.(this.renderer);
    if (this.composer) this.composer.render(delta);
    else this.renderer.render(this.stage.scene, this.stage.camera);
  }

  /** Reports the real time since the previous frame, to steer the resolution. */
  measure(delta: number): void {
    if (this.adaptive.sample(delta)) this.resize();
  }

  get resolutionScale(): number {
    return this.adaptive.scale;
  }

  dispose(): void {
    this.disposeComposer();
    this.renderer.dispose();
  }

  private rebuild(): void {
    this.disposeComposer();
    if (this.stage && this.quality?.postProcessing) {
      const target = new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: this.quality.samples });
      this.composer = new EffectComposer(this.renderer, target);
      this.composer.addPass(new RenderPass(this.stage.scene, this.stage.camera));
      if (this.quality.ambientOcclusion && this.stage.ambientOcclusion) {
        const occlusion = new GTAOPass(this.stage.scene, this.stage.camera, 1, 1);
        occlusion.updateGtaoMaterial({ radius: 0.35, distanceExponent: 1.4, thickness: 0.6, scale: 1.25, samples: 12 });
        occlusion.blendIntensity = 0.9;
        this.composer.addPass(occlusion);
      }
      this.composer.addPass(new UnrealBloomPass(new Vector2(1, 1), 0.42, 0.55, 0.9));
      this.composer.addPass(new OutputPass());
      this.film = new ShaderPass(FilmShader);
      this.composer.addPass(this.film);
    }
    this.resize();
  }

  private disposeComposer(): void {
    for (const pass of this.composer?.passes ?? []) pass.dispose();
    this.composer?.dispose();
    this.composer = this.film = null;
  }
}
