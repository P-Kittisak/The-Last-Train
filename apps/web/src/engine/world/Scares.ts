import { Vector3, type PerspectiveCamera } from 'three';
import type { AudioSystem } from '../audio/AudioSystem';
import { clamp, lerp } from '../core/math';
import type { CarId, StartleId } from '../story/ids';
import { CAR, sectionsOn, windowsIn, type Side, type TrainLayout } from './layout';
import type { Actor } from './people';
import type { TrainLights } from './TrainLights';

export interface ScareStage {
  layout: TrainLayout;
  lights: TrainLights;
  audio: AudioSystem;
  /** Whoever may turn up. */
  cast: readonly Actor[];
  shake(amount: number): void;
  drain(amount: number): void;
}

interface Act {
  time: number;
  /** Seconds, after which everything is as before. */
  length: number;
  actor: Actor;
  tick(time: number, camera: PerspectiveCamera): void;
  end?(): void;
}

/** The player has turned round far enough to see what stood behind. */
const TURNED = 1.75;
const PATIENCE = 14;
const HOLD = 0.8;
/** Metres from the eyes to a face at its nearest: it fills most of the view. */
const CLOSE = 0.24;
/** A window this far ahead is well inside the view, but still beside the player. */
const SLAM_AHEAD = 1.8;

/** Faces that arrive without warning. When to do it is up to the director and the story. */
export class Scares {
  private act: Act | null = null;
  private waiting: { left: number; from: Vector3 } | null = null;
  private readonly look = new Vector3();
  private readonly spot = new Vector3();
  private readonly glare = new Vector3();

  constructor(
    private readonly s: ScareStage,
    private readonly random: () => number,
  ) {
    for (const actor of s.cast) actor.root.visible = false;
  }

  /** While something is in the player's face. */
  get busy(): boolean {
    return this.act !== null;
  }

  play(id: StartleId, camera: PerspectiveCamera, car: CarId): void {
    if (this.act) return;
    switch (id) {
      case 'inFace':
        this.lunge(this.pick(), camera, HOLD);
        break;
      case 'behind':
        // A breath at the back of the neck. The rest happens when the player looks.
        camera.getWorldDirection(this.look);
        this.waiting = { left: PATIENCE, from: this.look.clone().setY(0).normalize() };
        this.s.audio.play('breath', { x: camera.position.x - this.look.x * 0.5, y: 1.6, z: camera.position.z - this.look.z * 0.5 }, 1);
        break;
      case 'rush':
        this.rush(camera, car);
        break;
      case 'hanging':
        this.hang(camera);
        break;
      case 'windowSlam':
        this.slam(camera, car);
    }
  }

  /** The last thing seen before the lights go out. */
  seize(actor: Actor, camera: PerspectiveCamera, then: () => void): void {
    this.finish();
    this.waiting = null;
    this.lunge(actor, camera, 1.05, then);
  }

  update(delta: number, camera: PerspectiveCamera): void {
    if (this.waiting) {
      this.waiting.left -= delta;
      camera.getWorldDirection(this.look).setY(0).normalize();
      if (this.waiting.left <= 0) this.waiting = null;
      else if (this.look.angleTo(this.waiting.from) > TURNED) {
        this.waiting = null;
        this.lunge(this.pick(), camera, HOLD);
      }
    }
    const { act } = this;
    if (!act) return;
    act.time += delta;
    if (act.time >= act.length) return this.finish();
    act.actor.update(delta, camera.position);
    act.tick(act.time, camera);
  }

  private finish(): void {
    const { act } = this;
    if (!act) return;
    this.act = null;
    act.actor.root.visible = false;
    act.actor.root.rotation.set(0, 0, 0);
    act.actor.gaze = null;
    this.s.lights.glare = null;
    act.end?.();
  }

  private begin(actor: Actor, length: number, tick: Act['tick'], end?: () => void): void {
    actor.root.visible = true;
    actor.gaze = null;
    this.act = { time: 0, length, actor, tick, ...(end ? { end } : {}) };
  }

  private hit(loud = 1): void {
    this.s.audio.play('shriek', undefined, loud);
    this.s.shake(2.4);
    this.s.drain(8);
  }

  /** Out of the dark and into the lens. */
  private lunge(actor: Actor, camera: PerspectiveCamera, length: number, end?: () => void): void {
    this.s.lights.blackout(length + 0.35);
    this.hit();
    actor.play('reach', 0, 2.2);
    this.begin(actor, length, (time, eye) => this.hold(actor, eye, lerp(0.95, CLOSE, clamp(time / 0.13, 0, 1)), time), end);
    this.act!.tick(0, camera);
  }

  /** Keeps a face in front of the eyes, shaking, lit from under the chin. */
  private hold(actor: Actor, camera: PerspectiveCamera, distance: number, time: number): void {
    camera.getWorldDirection(this.look);
    const shiver = 0.007;
    this.spot.copy(camera.position).addScaledVector(this.look, distance);
    this.spot.x += Math.sin(time * 97) * shiver;
    this.spot.y += Math.sin(time * 71 + 1) * shiver;
    actor.root.rotation.y = Math.atan2(camera.position.x - this.spot.x, camera.position.z - this.spot.z);
    actor.headTo(this.spot);
    this.light(camera, -0.06);
  }

  private light(camera: PerspectiveCamera, ahead: number, power = 0.62): void {
    this.glare.copy(camera.position).addScaledVector(this.look, ahead);
    this.glare.y -= 0.22;
    this.s.lights.glare = { at: this.glare, power };
  }

  /** The lamps fail. Someone stands at the far end. The lamps fail again. */
  private rush(camera: PerspectiveCamera, carId: CarId): void {
    const actor = this.pick();
    const car = this.s.layout.cars.find((c) => c.id === carId)!;
    camera.getWorldDirection(this.look);
    const ahead = Math.sign(this.look.z || 1);
    const room = car.z + ahead * (CAR.length / 2 - 1.1);
    const start = ahead > 0 ? Math.min(room, camera.position.z + 7.5) : Math.max(room, camera.position.z - 7.5);
    const [seen, dark] = [0.75, 1.25];
    // Faster than anything should be: covers any distance in the same half second.
    const strike = dark + 0.5;
    this.s.lights.blackout(strike + 0.9);
    this.s.audio.play('buzz', { x: 0, y: 2.2, z: start });
    actor.play('idle', 0);
    let struck = false;
    this.begin(actor, strike + 0.45, (time, eye) => {
      const { root } = actor;
      if (time < dark) {
        root.position.set(0, 0, start);
        root.rotation.y = ahead > 0 ? Math.PI : 0;
        root.visible = time < seen;
        this.s.lights.glare = time < seen && Math.sin(time * 60) > -0.4 ? { at: this.glare.set(0, 2, start - ahead * 0.9), power: 1.6 } : null;
        return;
      }
      if (!struck) {
        struck = true;
        root.visible = true;
        actor.play('reach', 0, 2.4);
        this.hit();
      }
      const near = clamp((time - dark) / 0.5, 0, 1) ** 2;
      if (near >= 1) return this.hold(actor, eye, CLOSE, time);
      const gap = Math.abs(start - eye.position.z);
      eye.getWorldDirection(this.look);
      root.position.set(lerp(0, eye.position.x, near), 0, eye.position.z + ahead * lerp(gap, 0.7, near));
      root.rotation.y = ahead > 0 ? Math.PI : 0;
      this.s.lights.glare = { at: this.glare.set(root.position.x, 1.3, root.position.z - ahead * 0.6), power: 1.3 };
    });
  }

  /** Drops from the ceiling, the wrong way up. */
  private hang(camera: PerspectiveCamera): void {
    const actor = this.pick();
    this.s.lights.blackout(1.3);
    this.hit();
    actor.play('reach', 0, 1.6);
    this.begin(actor, 1, (time, eye) => {
      eye.getWorldDirection(this.look);
      const drop = clamp(time / 0.16, 0, 1);
      this.spot.copy(eye.position).addScaledVector(this.look, 0.34);
      this.spot.y += lerp(0.9, 0.02, drop) + Math.sin(time * 14) * 0.02 * (1 - time);
      actor.root.rotation.set(0, Math.atan2(eye.position.x - this.spot.x, eye.position.z - this.spot.z), Math.PI + Math.sin(time * 11) * 0.12);
      actor.headTo(this.spot);
      this.light(eye, -0.03);
    });
    this.act!.tick(0, camera);
  }

  /** Hits the window next to the player from outside. */
  private slam(camera: PerspectiveCamera, carId: CarId): void {
    const actor = this.pick();
    camera.getWorldDirection(this.look);
    const lean = Math.abs(this.look.x) > 0.1 ? this.look.x : this.random() - 0.5;
    const side: Side = lean < 0 ? -1 : 1;
    const car = this.s.layout.cars.find((c) => c.id === carId)!;
    const wanted = camera.position.z + this.look.z * SLAM_AHEAD;
    const panes = sectionsOn(car.plan, side).filter((section) => section.kind === 'windows').flatMap(windowsIn).map(({ z0, z1 }) => car.z + (z0 + z1) / 2);
    if (panes.length === 0) return;
    const z = panes.reduce((best, pane) => (Math.abs(pane - wanted) < Math.abs(best - wanted) ? pane : best));
    this.s.audio.play('bang', { x: side * 1.4, y: 1.4, z }, 1);
    this.s.audio.play('glass', { x: side * 1.4, y: 1.4, z }, 0.7);
    this.s.audio.play('shriek', { x: side * 1.4, y: 1.4, z }, 0.8);
    this.s.shake(1.7);
    this.s.drain(7);
    actor.play('reach', 0, 1.8);
    this.begin(actor, 1.5, (time, eye) => {
      const back = 0.5 * (1 - clamp(time / 0.08, 0, 1));
      // It loses its grip and is torn away along the train.
      const torn = clamp((time - 1.1) / 0.4, 0, 1);
      this.spot.set(side * (CAR.halfWidth + 0.14 + back + torn * 0.5), 1.3 + Math.sin(time * 40) * 0.01 - torn * 0.2, z + torn * torn * 6);
      actor.root.rotation.y = Math.atan2(eye.position.x - this.spot.x, eye.position.z - this.spot.z);
      actor.headTo(this.spot);
      this.s.lights.glare = { at: this.glare.set(side * (CAR.halfWidth - 0.25), 1.2, z), power: 1.6 };
    });
  }

  private pick(): Actor {
    return this.s.cast[Math.floor(this.random() * this.s.cast.length)]!;
  }
}
