import { Howl, Howler } from 'howler';
import { asset } from '../core/assets';
import { clamp, damp, lerp, type Vec3 } from '../core/math';
import type { LoopId, SoundId } from '../story/ids';

export interface AudioLevels {
  master: number;
  effects: number;
  ambience: number;
}

/** Loudness at one metre, evening out recordings from different sources. */
const GAIN: Partial<Record<SoundId, number>> = {
  step1: 0.34, step2: 0.34, step3: 0.34, step4: 0.34, ui_move: 0.5, ui_confirm: 0.6, sting: 0.8, scream: 0.85, shriek: 0.95, slam: 0.8, bang: 0.8, swell: 0.7, heartbeat: 0.7, phone: 0.6,
};

/** Sounds in space, looping beds underneath, and one filter over everything for a failing mind. */
export class AudioSystem {
  private readonly sounds = new Map<SoundId, Howl>();
  private readonly loops = new Map<LoopId, { howl: Howl; level: number; target: number; id: number | null }>();
  private levels: AudioLevels = { master: 0.8, effects: 1, ambience: 1 };
  private filter: BiquadFilterNode | null = null;
  private cutoff = 20000;
  private suspended = false;

  configure(levels: AudioLevels): void {
    this.levels = levels;
    Howler.volume(levels.master);
  }

  /** One-shots are fetched the first time something is about to need them. */
  preload(ids: readonly SoundId[]): void {
    for (const id of ids) this.howl(id);
  }

  /** Menu sounds, which are heard while the game itself is paused. */
  blip(id: 'ui_move' | 'ui_confirm'): void {
    const howl = this.howl(id);
    howl.volume(clamp((GAIN[id] ?? 1) * this.levels.effects, 0, 1), howl.play());
  }

  play(id: SoundId, at?: Vec3, volume = 1): void {
    if (this.suspended) return;
    const howl = this.howl(id);
    const played = howl.play();
    howl.volume(clamp((GAIN[id] ?? 1) * volume * this.levels.effects, 0, 1), played);
    if (!at) return;
    howl.pos(at.x, at.y, at.z, played);
    howl.pannerAttr({ panningModel: 'HRTF', distanceModel: 'inverse', refDistance: 1.6, rolloffFactor: 1.15, maxDistance: 60 }, played);
  }

  /** Sets how loud a loop should become; it fades there on its own. */
  loop(id: LoopId, level: number): void {
    let loop = this.loops.get(id);
    if (!loop) {
      if (level === 0) return;
      loop = { howl: new Howl({ src: [asset(`sounds/${id}.wav`)], loop: true, volume: 0 }), level: 0, target: 0, id: null };
      this.loops.set(id, loop);
    }
    loop.target = level;
  }

  /** `mind` is 1 when calm and 0 at the edge: the world sinks under water. */
  update(delta: number, ear: Vec3, yaw: number, mind: number): void {
    Howler.pos(ear.x, ear.y, ear.z);
    Howler.orientation(-Math.sin(yaw), 0, -Math.cos(yaw), 0, 1, 0);
    for (const loop of this.loops.values()) {
      loop.level = lerp(loop.level, loop.target, damp(1.4, delta));
      const volume = this.suspended ? 0 : loop.level * this.levels.ambience;
      if (volume > 0.004 && loop.id === null) loop.id = loop.howl.play();
      if (volume <= 0.004 && loop.id !== null && loop.target === 0) {
        loop.howl.stop(loop.id);
        loop.id = null;
      }
      if (loop.id !== null) loop.howl.volume(clamp(volume, 0, 1), loop.id);
    }
    this.cutoff = lerp(this.cutoff, mind > 0.6 ? 20000 : 700 + (mind / 0.6) ** 2 * 9000, damp(2, delta));
    this.lens()?.frequency.setTargetAtTime(this.cutoff, Howler.ctx.currentTime, 0.05);
  }

  /** Paused: the beds stop, and nothing new starts. */
  suspend(quiet: boolean): void {
    this.suspended = quiet;
    if (quiet) {
      for (const loop of this.loops.values()) if (loop.id !== null) loop.howl.volume(0, loop.id);
      for (const howl of this.sounds.values()) howl.stop();
    }
  }

  silence(): void {
    for (const loop of this.loops.values()) {
      loop.target = loop.level = 0;
      if (loop.id !== null) loop.howl.stop(loop.id);
      loop.id = null;
    }
    for (const howl of this.sounds.values()) howl.stop();
  }

  dispose(): void {
    this.silence();
    for (const howl of this.sounds.values()) howl.unload();
    for (const loop of this.loops.values()) loop.howl.unload();
    this.sounds.clear();
    this.loops.clear();
  }

  private howl(id: SoundId): Howl {
    let howl = this.sounds.get(id);
    if (!howl) {
      howl = new Howl({ src: [asset(`sounds/${id}.mp3`)], pool: 6 });
      howl.on('loaderror', (_, error) => console.warn(`Sound ${id} did not load`, error));
      this.sounds.set(id, howl);
    }
    return howl;
  }

  /** Howler sends everything through one gain; put the filter right behind it. */
  private lens(): BiquadFilterNode | null {
    const { ctx, masterGain } = Howler as typeof Howler & { masterGain?: GainNode };
    if (!ctx || !masterGain) return null;
    if (this.filter?.context === ctx) return this.filter;
    this.filter = ctx.createBiquadFilter();
    this.filter.type = 'lowpass';
    this.filter.frequency.value = 20000;
    masterGain.disconnect();
    masterGain.connect(this.filter).connect(ctx.destination);
    return this.filter;
  }
}
