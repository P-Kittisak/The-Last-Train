import { Vector3, type PerspectiveCamera } from 'three';
import type { AudioSystem } from '../audio/AudioSystem';
import { clamp, createDeck, lerp } from '../core/math';
import type { Compulsion } from '../player/Compulsion';
import type { CarId, SoundId, StartleId } from '../story/ids';
import { CAR, sectionsOn, windowsIn, type Side, type TrainLayout } from './layout';
import type { Actor } from './people';
import type { TrainLights } from './TrainLights';

export interface ScareStage {
  layout: TrainLayout;
  lights: TrainLights;
  audio: AudioSystem;
  /** Turns the player's head. */
  gaze: Compulsion;
  /** Whoever may turn up. */
  cast: readonly Actor[];
  /** Metres of free air from the eyes in a direction, up to a limit. */
  room(direction: Vector3, limit: number): number;
  /** False while something that can really hurt is after the player. */
  safe(): boolean;
  shake(amount: number): void;
  drain(amount: number): void;
}

interface Act {
  time: number;
  /** Seconds, after which everything is as before. */
  length: number;
  /** Seconds during which the player may still walk about, unaware. */
  free: number;
  actor: Actor | null;
  tick(time: number, camera: PerspectiveCamera): void;
  end?(): void;
}

interface Lunge {
  /** Radians away from where the player looks, or anywhere. */
  angle?: number;
  /** Seconds of dark and silence before it. */
  lull?: number;
  length?: number;
  actor?: Actor;
  /** Where it comes from, instead of `angle`. */
  from?: Vector3;
  end?(): void;
}

/** Every sound a surprise may use. They must be there the moment they are needed. */
export const SCARE_SOUNDS: readonly SoundId[] = [
  'shriek', 'shriek2', 'shriek3', 'shriek4', 'stab', 'ringing', 'croak', 'inhale', 'run', 'breath', 'buzz', 'bang', 'glass', 'scream', 'boot1', 'boot2', 'sting', 'knock', 'swell',
];
const VOICES: readonly SoundId[] = ['shriek', 'shriek2', 'shriek3', 'shriek4'];

/** The player has turned round far enough to see what stood behind. */
const TURNED = 1.75;
const HOLD = 0.85;
/** Seconds in which the head is torn round. */
const SNAP = 0.15;
/** Metres from the eyes to a face: where it appears, and at its nearest, where it fills most of the view. */
const FAR = 0.95;
const CLOSE = 0.24;
/** A window this far ahead is well inside the view, but still beside the player. */
const SLAM_AHEAD = 1.8;
/** How often the end of one surprise is the beginning of another. */
const ENCORE = 0.2;
const UP = new Vector3(0, 1, 0);

/** Faces that arrive without warning. When to do it is up to the director and the story; how, not even the player who has seen it before can tell. */
export class Scares {
  private act: Act | null = null;
  private waiting: { left: number; from: Vector3 } | null = null;
  private pending: { left: number; angle: number | undefined } | null = null;
  private readonly look = new Vector3();
  private readonly spot = new Vector3();
  private readonly glare = new Vector3();
  /** What the player is made to look at. */
  private readonly mark = new Vector3();
  private readonly voice: () => SoundId;
  private readonly who: () => Actor;

  constructor(
    private readonly s: ScareStage,
    private readonly random: () => number,
  ) {
    this.voice = createDeck(VOICES, random);
    this.who = createDeck(s.cast, random);
    for (const actor of s.cast) actor.root.visible = false;
  }

  /** While the player can do nothing but look. */
  get busy(): boolean {
    return this.act !== null && this.act.time >= this.act.free;
  }

  play(id: StartleId, camera: PerspectiveCamera, car: CarId): void {
    if (this.act) return;
    this.pending = null;
    switch (id) {
      case 'inFace':
        this.lunge(camera);
        break;
      case 'behind': {
        // Something at the back of the neck. The rest happens when the player looks, or when it has waited long enough.
        this.heading(camera);
        this.waiting = { left: this.between(3.5, 11), from: this.look.clone() };
        this.s.audio.play(this.random() < 0.5 ? 'breath' : 'croak', { x: camera.position.x - this.look.x * 0.5, y: 1.6, z: camera.position.z - this.look.z * 0.5 }, 1);
        break;
      }
      case 'rush':
        this.rush(camera, car);
        break;
      case 'hanging':
        this.hang(camera);
        break;
      case 'windowSlam':
        this.slam(camera, car);
        break;
      case 'approach':
        this.approach(camera, car);
        break;
      case 'ceiling':
        this.crawl(camera, car);
        break;
      case 'decoy':
        this.decoy(camera);
        break;
      case 'doorway':
        this.doorway(camera, camera.position.z + this.ahead(camera) * 1.1);
    }
  }

  /** Somebody stands in the passage behind the door that is just sliding open. */
  doorway(camera: PerspectiveCamera, doorZ: number): void {
    if (this.act) return;
    this.pending = this.waiting = null;
    const actor = this.who();
    this.camera = camera;
    const ahead = Math.sign(doorZ - camera.position.z) || 1;
    const face = new Vector3(0, 1.5, doorZ + ahead * 0.5);
    const opens = this.between(0.42, 0.6);
    actor.play('idle', 0);
    this.begin(actor, opens, (time) => {
      actor.root.position.set(0, 0, face.z);
      actor.root.rotation.y = ahead > 0 ? Math.PI : 0;
      this.s.lights.glare = { at: this.glare.set(0, 1.2, doorZ + ahead * 0.12), power: 0.35 };
      this.mark.copy(face);
      if (time === 0) this.s.gaze.to(this.mark, opens);
    }, () => this.lunge(camera, { actor, from: face, lull: 0 }));
  }

  /** The last thing seen before the lights go out: the head is turned to whatever has hold of the player. */
  seize(actor: Actor, camera: PerspectiveCamera, then: () => void): void {
    this.finish(true);
    this.waiting = this.pending = null;
    this.lunge(camera, { actor, from: this.spot.copy(actor.root.position).setY(camera.position.y).clone(), lull: 0, length: 1.1, end: then });
  }

  update(delta: number, camera: PerspectiveCamera): void {
    if ((this.waiting || this.pending) && !this.act && !this.s.safe()) this.waiting = this.pending = null;
    if (this.waiting && !this.act) this.wait(delta, camera);
    if (this.pending && !this.act && (this.pending.left -= delta) <= 0) {
      const { angle } = this.pending;
      this.pending = null;
      this.lunge(camera, { ...(angle === undefined ? {} : { angle }), lull: 0, end: () => undefined });
    }
    const { act } = this;
    if (!act) return;
    act.time += delta;
    if (act.time >= act.length) return this.finish();
    act.actor?.update(delta, camera.position);
    act.tick(act.time, camera);
  }

  private wait(delta: number, camera: PerspectiveCamera): void {
    const waiting = this.waiting!;
    waiting.left -= delta;
    const turned = this.heading(camera).angleTo(waiting.from) > TURNED;
    if (!turned && waiting.left > 0) return;
    this.waiting = null;
    const chance = this.random();
    if (turned) {
      // Usually it is there. Sometimes nobody is, and it has moved round as well.
      if (chance < 0.7) this.lunge(camera, { angle: 0, lull: 0 });
      else this.pending = { left: this.between(0.5, 1.5), angle: Math.PI };
    } else if (chance < 0.7) this.lunge(camera, { angle: Math.PI, lull: 0 });
  }

  private finish(silent = false): void {
    const { act } = this;
    if (!act) return;
    this.act = null;
    if (act.actor) {
      act.actor.root.visible = false;
      act.actor.root.rotation.set(0, 0, 0);
      act.actor.gaze = null;
    }
    this.s.lights.glare = null;
    this.s.gaze.release();
    if (silent) return;
    if (act.end) act.end();
    // The lamps are back, the heart slows down.
    else if (this.random() < ENCORE) this.pending = { left: this.between(1, 3), angle: undefined };
  }

  private begin(actor: Actor | null, length: number, tick: Act['tick'], end?: () => void, free = 0): void {
    if (actor) {
      actor.root.visible = true;
      actor.gaze = null;
    }
    this.act = { time: 0, length, free, actor, tick, ...(end ? { end } : {}) };
    tick(0, this.camera!);
  }
  private camera: PerspectiveCamera | null = null;

  private hit(): void {
    this.s.audio.startle(this.voice());
    this.s.shake(3);
    this.s.drain(7);
  }

  /** Out of the dark and into the lens, from any side. The head is torn round to meet it. */
  private lunge(camera: PerspectiveCamera, how: Lunge = {}): void {
    this.camera = camera;
    const actor = how.actor ?? this.who();
    // Half of the time it comes out of nothing. Otherwise first the train falls silent, for no fixed time.
    const lull = how.lull ?? (this.random() < 0.5 ? 0 : this.between(0.25, 1.3));
    const length = how.length ?? HOLD;
    const way = how.from ? how.from.clone().sub(camera.position) : this.side(camera, how.angle);
    const start = how.from ? clamp(way.length(), CLOSE, 2.2) : FAR;
    if (way.lengthSq() < 0.01) way.copy(this.heading(camera));
    way.normalize();
    this.s.lights.blackout(lull + length + 0.35);
    if (lull > 0) this.s.audio.hush(lull + 0.2);
    if (lull > 0.7 && this.random() < 0.5) this.s.audio.play('inhale');
    let struck = false;
    actor.play('reach', 0, 2.2);
    this.begin(actor, lull + length, (time, eye) => {
      const since = time - lull;
      actor.root.visible = since >= 0;
      if (since < 0) return;
      this.hold(actor, eye, way, lerp(start, CLOSE, clamp(since / SNAP, 0, 1)), since);
      if (struck) return;
      struck = true;
      this.hit();
      this.s.gaze.to(this.mark, SNAP);
    }, how.end);
  }

  /** Keeps a face in one direction from the eyes, shaking, lit from under the chin. */
  private hold(actor: Actor, camera: PerspectiveCamera, way: Vector3, distance: number, time: number, inverted = false): void {
    const shiver = 0.007;
    this.mark.copy(camera.position).add(way);
    this.spot.copy(camera.position).addScaledVector(way, distance);
    this.spot.x += Math.sin(time * 97) * shiver;
    this.spot.y += Math.sin(time * 71 + 1) * shiver;
    actor.root.rotation.set(0, Math.atan2(-way.x, -way.z), inverted ? Math.PI + Math.sin(time * 11) * 0.1 : 0);
    actor.headTo(this.spot);
    this.glare.copy(camera.position).addScaledVector(way, -0.05);
    this.glare.y -= 0.22;
    this.s.lights.glare = { at: this.glare, power: 0.62 };
  }

  /** Which way it comes from: anywhere with room for a body, or in front when there is none. */
  private side(camera: PerspectiveCamera, angle?: number): Vector3 {
    const ahead = this.heading(camera).clone();
    const lift = this.between(-0.12, 0.16);
    const way = new Vector3();
    for (let tries = 0; tries < 5 && angle !== 0; tries++) {
      const turn = angle !== undefined ? angle + this.between(-0.35, 0.35) : (this.random() < 0.5 ? -1 : 1) * this.between(0.7, Math.PI);
      way.copy(ahead).applyAxisAngle(UP, turn);
      if (this.s.room(way, 1) > 0.62) return way.setY(lift).normalize();
    }
    return way.copy(ahead).setY(lift).normalize();
  }

  /** The lamps fail. Someone stands at the far end. The lamps fail again. */
  private rush(camera: PerspectiveCamera, carId: CarId): void {
    this.camera = camera;
    const actor = this.who();
    const { ahead, gap } = this.runway(camera, carId);
    const start = camera.position.z + ahead * gap;
    const seen = this.between(0.45, 1);
    const dark = seen + this.between(0.25, 1.1);
    // Faster than anything should be: covers any distance in the same half second.
    const run = 0.42;
    this.s.lights.blackout(dark + run + 0.9);
    this.s.audio.hush(dark);
    this.s.audio.play('buzz', { x: 0, y: 2.2, z: start });
    actor.play('idle', 0);
    const way = new Vector3(0, 0, ahead);
    let struck = false;
    this.begin(actor, dark + run + 0.5, (time, eye) => {
      const { root } = actor;
      if (time < dark) {
        root.position.set(0, 0, start);
        root.rotation.y = ahead > 0 ? Math.PI : 0;
        root.visible = time < seen;
        this.mark.set(0, 1.45, start);
        this.s.lights.glare = time < seen && Math.sin(time * 60) > -0.4 ? { at: this.glare.set(0, 1.2, start - ahead * 0.8), power: 0.85 } : null;
        return;
      }
      if (!struck) {
        struck = true;
        root.visible = true;
        actor.play('reach', 0, 2.4);
        this.hit();
      }
      const near = clamp((time - dark) / run, 0, 1) ** 2;
      if (near >= 1) return this.hold(actor, eye, way, CLOSE, time);
      root.position.set(lerp(0, eye.position.x, near), 0, eye.position.z + ahead * lerp(gap, 0.7, near));
      root.rotation.y = ahead > 0 ? Math.PI : 0;
      this.mark.set(root.position.x, 1.5, root.position.z);
      this.s.lights.glare = { at: this.glare.set(root.position.x, 1.3, root.position.z - ahead * 0.6), power: 1.3 };
    });
    this.s.gaze.to(this.mark, 0.3, Infinity, 0.5);
  }

  /** Each time the lamps come back she is closer. The last time she is here, or she is not there at all. */
  private approach(camera: PerspectiveCamera, carId: CarId): void {
    this.camera = camera;
    const actor = this.who();
    const { ahead, gap } = this.runway(camera, carId);
    const steps = (this.random() < 0.5 ? [1, 0.6, 0.3] : [1, 0.35]).map((share) => ({ dark: this.between(0.35, 0.8), lit: this.between(0.3, 0.6), at: Math.max(1.2, gap * share) }));
    const length = steps.reduce((sum, step) => sum + step.dark + step.lit, 0);
    this.s.lights.blackout(length + 0.4);
    this.s.audio.hush(length);
    actor.play('idle', 0);
    let shown = -1;
    const arrives = this.random() < 0.6;
    this.begin(actor, length, (time, eye) => {
      let from = 0;
      const index = steps.findIndex((step) => time < (from += step.dark + step.lit));
      const step = steps[index] ?? steps.at(-1)!;
      const z = eye.position.z + ahead * step.at;
      const lit = time >= from - step.lit;
      actor.root.visible = lit;
      actor.root.position.set(eye.position.x * 0.5, 0, z);
      actor.root.rotation.y = ahead > 0 ? Math.PI : 0;
      this.mark.set(actor.root.position.x, 1.45, z);
      this.s.lights.glare = lit ? { at: this.glare.set(0, 1.15, z - ahead * 0.75), power: 0.85 } : null;
      if (!lit || shown === index) return;
      shown = index;
      this.s.audio.play('buzz', this.mark, 1, 1 + index * 0.12);
      this.s.audio.play('bang', this.mark, 0.35 + index * 0.25);
      this.s.shake(0.5 + index * 0.4);
    }, () => {
      if (arrives) this.lunge(camera, { angle: 0, lull: this.between(0.1, 0.5), actor });
      else this.pending = { left: this.between(0.9, 2.4), angle: Math.PI };
    });
    this.s.gaze.to(this.mark, 0.35, Infinity, 0.5);
  }

  /** Along the ceiling on hands and feet, faster than the player could run. */
  private crawl(camera: PerspectiveCamera, carId: CarId): void {
    this.camera = camera;
    const actor = this.who();
    const { ahead, gap } = this.runway(camera, carId);
    const run = this.between(1.05, 1.4);
    this.s.lights.blackout(run + HOLD + 0.35);
    this.s.audio.play('run', { x: 0, y: 2.2, z: camera.position.z + ahead * 1.5 }, 1, 1.25 / run);
    actor.play('walk', 0, 4.5);
    const way = new Vector3(0, 0.1, ahead).normalize();
    let struck = false;
    this.begin(actor, run + HOLD, (time, eye) => {
      if (time < run) {
        const z = eye.position.z + ahead * lerp(gap, 0.8, (time / run) ** 1.4);
        actor.root.position.set(eye.position.x * 0.5 + Math.sin(time * 17) * 0.1, CAR.height - 0.12, z);
        actor.root.rotation.set(0, ahead > 0 ? Math.PI : 0, Math.PI + Math.sin(time * 23) * 0.12);
        this.mark.set(actor.root.position.x, 1.35, z);
        this.s.lights.glare = Math.sin(time * 37) > -0.3 ? { at: this.glare.set(0, 0.7, z - ahead * 0.9), power: 1.7 } : null;
        return;
      }
      if (!struck) {
        struck = true;
        actor.play('reach', 0, 2.2);
        this.hit();
      }
      this.hold(actor, eye, way, lerp(0.7, 0.3, clamp((time - run) / 0.12, 0, 1)), time, true);
    });
    this.s.gaze.to(this.mark, 0.3, Infinity, 0.5);
  }

  /** Footsteps come running from behind. The player is made to look. Nobody. That was not where to look. */
  private decoy(camera: PerspectiveCamera): void {
    this.camera = camera;
    this.heading(camera);
    const from = { x: camera.position.x - this.look.x * 1.6, y: 0.3, z: camera.position.z - this.look.z * 1.6 };
    this.s.audio.play('run', from, 1.3);
    const arrives = 1.25;
    let turned = false;
    this.begin(null, arrives + this.between(0.55, 1.5), (time, eye) => {
      if (time < arrives || turned) return;
      turned = true;
      const way = this.side(eye, Math.PI);
      this.mark.copy(eye.position).add(way);
      this.s.audio.hush(1.5);
      this.s.gaze.to(this.mark, 0.22, Infinity, 0.5);
    }, () => this.lunge(camera, { angle: Math.PI, lull: 0 }), arrives);
  }

  /** Drops from the ceiling, the wrong way up. */
  private hang(camera: PerspectiveCamera): void {
    this.camera = camera;
    const actor = this.who();
    const lull = this.random() < 0.5 ? 0 : this.between(0.3, 1);
    this.s.lights.blackout(lull + 1.35);
    // Something above gives way first.
    if (lull > 0) this.s.audio.play('creak', { x: camera.position.x, y: 2.3, z: camera.position.z }, 1.4);
    actor.play('reach', 0, 1.6);
    const way = this.heading(camera).clone().setY(0.42).normalize();
    let struck = false;
    this.begin(actor, lull + 1, (time, eye) => {
      const since = time - lull;
      actor.root.visible = since >= 0;
      if (since < 0) return;
      this.hold(actor, eye, way, lerp(0.8, 0.31, clamp(since / 0.14, 0, 1)), since, true);
      if (struck) return;
      struck = true;
      this.hit();
      this.s.gaze.to(this.mark, SNAP);
    });
  }

  /** Hits the window next to the player from outside. */
  private slam(camera: PerspectiveCamera, carId: CarId): void {
    this.camera = camera;
    this.heading(camera);
    const lean = Math.abs(this.look.x) > 0.1 ? this.look.x : this.random() - 0.5;
    const side: Side = lean < 0 ? -1 : 1;
    const car = this.s.layout.cars.find((c) => c.id === carId)!;
    const wanted = camera.position.z + this.look.z * SLAM_AHEAD;
    const panes = sectionsOn(car.plan, side).filter((section) => section.kind === 'windows').flatMap(windowsIn).map(({ z0, z1 }) => car.z + (z0 + z1) / 2);
    if (panes.length === 0) return this.lunge(camera);
    const actor = this.who();
    const z = panes.reduce((best, pane) => (Math.abs(pane - wanted) < Math.abs(best - wanted) ? pane : best));
    const at = { x: side * 1.4, y: 1.4, z };
    this.s.audio.play('bang', at, 1);
    this.s.audio.play('glass', at, 0.7);
    this.hit();
    actor.play('reach', 0, 1.8);
    this.begin(actor, 1.5, (time, eye) => {
      const back = 0.5 * (1 - clamp(time / 0.08, 0, 1));
      // It loses its grip and is torn away along the train.
      const torn = clamp((time - 1.1) / 0.4, 0, 1);
      this.spot.set(side * (CAR.halfWidth + 0.14 + back + torn * 0.5), 1.3 + Math.sin(time * 40) * 0.01 - torn * 0.2, z + torn * torn * 6);
      actor.root.rotation.y = Math.atan2(eye.position.x - this.spot.x, eye.position.z - this.spot.z);
      actor.headTo(this.spot);
      if (torn === 0) this.mark.copy(this.spot);
      this.s.lights.glare = { at: this.glare.set(side * (CAR.halfWidth - 0.55), 1.12, z), power: 1.5 };
    });
    this.s.gaze.to(this.mark, SNAP, Infinity, 1);
  }

  /** Where the player looks, level with the floor. */
  private heading(camera: PerspectiveCamera): Vector3 {
    return camera.getWorldDirection(this.look).setY(0).normalize();
  }

  /** Towards the front or the back of the train, whichever the player faces. */
  private ahead(camera: PerspectiveCamera): number {
    return Math.sign(this.heading(camera).z) || 1;
  }

  /** The direction with enough carriage for somebody to come from afar: preferably where the player looks. */
  private runway(camera: PerspectiveCamera, carId: CarId): { ahead: number; gap: number } {
    const car = this.s.layout.cars.find((c) => c.id === carId)!;
    const room = (ahead: number): number => (car.z - camera.position.z) * ahead + CAR.length / 2 - 1.1;
    const facing = this.ahead(camera);
    const ahead = room(facing) > 4 ? facing : -facing;
    return { ahead, gap: clamp(room(ahead), 1.6, this.between(6, 8.5)) };
  }

  private between(min: number, max: number): number {
    return min + this.random() * (max - min);
  }
}
