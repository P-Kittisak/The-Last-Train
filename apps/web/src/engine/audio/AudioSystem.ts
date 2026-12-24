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
  step1: 0.34, step2: 0.34, step3: 0.34, step4: 0.34, ui_move: 0.5, ui_confirm: 0.6, sting: 0.8, scream: 0.85, slam: 0.8, bang: 0.8, swell: 0.7, heartbeat: 0.7, phone: 0.6,
};

/** The filter lets everything through. */
const OPEN = 20000;
/** After a fright: how long everything else stays out of the way, and how long the ears ring. */
const SHOCK = { clear: 0.65, deaf: 3.4, cutoff: 750, beds: 0.15 } as const;

/** Untouched when quiet, rounded off instead of torn when several loud sounds meet. */
export function limit(v: number): number {
  const loud = Math.abs(v);
  return loud < 0.7 ? v : Math.sign(v) * (0.7 + 0.3 * Math.tanh((loud - 0.7) / 0.3));
}

/** Sounds in space, looping beds underneath, and one filter over everything for a failing mind. */
export class AudioSystem {
  private readonly sounds = new Map<SoundId, Howl>();
  private readonly loops = new Map<LoopId, { howl: Howl; level: number; target: number; id: number | null }>();
  private levels: AudioLevels = { master: 0.8, effects: 1, ambience: 1 };
  private filter: BiquadFilterNode | null = null;
  private cutoff = OPEN;
  private suspended = false;
  /** Seconds of silence left, and how much of the beds is let through right now. */
  private hushed = 0;
  private bed = 1;
  /** Seconds since the last fright. */
  private shock = Infinity;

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

  /** The train itself holds its breath. */
  hush(seconds: number): void {
    this.hushed = Math.max(this.hushed, seconds);
  }

  /** As loud and as sharp as the player's settings allow, whatever state their mind is in. */
  startle(voice: SoundId): void {
    if (this.suspended) return;
    this.hushed = 0;
    this.shock = 0;
    this.cutoff = OPEN;
    const filter = this.lens();
    filter?.frequency.cancelScheduledValues(Howler.ctx.currentTime);
    filter?.frequency.setValueAtTime(OPEN, Howler.ctx.currentTime);
    this.play('stab', undefined, 1, 0.9 + Math.random() * 0.2);
    // Never quite the same voice twice.
    this.play(voice, undefined, 1, 0.88 + Math.random() * 0.24);
  }

  play(id: SoundId, at?: Vec3, volume = 1, rate = 1): void {
    if (this.suspended) return;
    const howl = this.howl(id);
    const played = howl.play();
    if (rate !== 1) howl.rate(rate, played);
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
    this.hushed = Math.max(0, this.hushed - delta);
    const ringing = this.shock < SHOCK.clear;
    this.shock += delta;
    if (ringing && this.shock >= SHOCK.clear) this.play('ringing');
    const bed = this.hushed > 0 ? 0 : ringing ? SHOCK.beds : 1;
    this.bed = lerp(this.bed, bed, damp(bed < this.bed ? 16 : 1.2, delta));
    for (const loop of this.loops.values()) {
      loop.level = lerp(loop.level, loop.target, damp(1.4, delta));
      const volume = this.suspended ? 0 : loop.level * this.bed * this.levels.ambience;
      if (volume > 0.004 && loop.id === null) loop.id = loop.howl.play();
      if (volume <= 0.004 && loop.id !== null && loop.target === 0) {
        loop.howl.stop(loop.id);
        loop.id = null;
      }
      if (loop.id !== null) loop.howl.volume(clamp(volume, 0, 1), loop.id);
    }
    const heard = mind > 0.6 ? OPEN : 700 + (mind / 0.6) ** 2 * 9000;
    if (ringing) this.cutoff = OPEN;
    else if (this.shock < SHOCK.deaf) this.cutoff = lerp(this.cutoff, Math.min(heard, SHOCK.cutoff), damp(5, delta));
    else this.cutoff = lerp(this.cutoff, heard, damp(2, delta));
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

  /** Howler sends everything through one gain; put the filter and a limiter right behind it. */
  private lens(): BiquadFilterNode | null {
    const { ctx, masterGain } = Howler as typeof Howler & { masterGain?: GainNode };
    if (!ctx || !masterGain) return null;
    if (this.filter?.context === ctx) return this.filter;
    this.filter = ctx.createBiquadFilter();
    this.filter.type = 'lowpass';
    this.filter.frequency.value = OPEN;
    masterGain.disconnect();
    // The curve only covers -1..1, so the sound goes in at half its size.
    const half = ctx.createGain();
    half.gain.value = 0.5;
    const limiter = ctx.createWaveShaper();
    limiter.curve = Float32Array.from({ length: 4097 }, (_, i) => limit((i / 2048 - 1) * 2));
    masterGain.connect(this.filter).connect(half).connect(limiter).connect(ctx.destination);
    return this.filter;
  }
}
