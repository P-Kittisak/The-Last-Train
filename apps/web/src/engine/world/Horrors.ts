import { Vector3, type InstancedMesh, type PerspectiveCamera } from 'three';
import type { AudioSystem } from '../audio/AudioSystem';
import type { Compulsion } from '../player/Compulsion';
import type { CarId, HorrorId, StartleId } from '../story/ids';
import { CAR, type TrainLayout } from './layout';
import type { HangingStraps } from './HangingStraps';
import type { Actor, Crowd } from './people';
import type { Scares } from './Scares';
import type { SlidingDoor } from './SlidingDoor';
import type { TrainLights } from './TrainLights';

export interface HorrorStage {
  layout: TrainLayout;
  lights: TrainLights;
  crowds: ReadonlyMap<CarId, Crowd>;
  straps: ReadonlyMap<CarId, HangingStraps>;
  doors: readonly SlidingDoor[];
  /** Loose objects of each carriage that may come and go. */
  clutter: ReadonlyMap<CarId, readonly InstancedMesh[]>;
  face: Actor;
  figure: Actor;
  audio: AudioSystem;
  scares: Scares;
  /** Turns the player's head. */
  gaze: Compulsion;
  /** False while something that can really hurt is after the player. */
  safe(): boolean;
  /** One thing leads to another. */
  surprise(id: StartleId): void;
  shake(amount: number): void;
  /** Something the ghosts can hear. */
  noise(at: { x: number; z: number }, radius: number): void;
  drain(amount: number): void;
  wakeSleeper(): void;
}

interface Running {
  until: number;
  tick?(left: number): void;
  end?(): void;
}

/** Performs horror events. What and when is decided by the story and the event director. */
export class Horrors {
  private time = 0;
  private readonly running = new Map<string, Running>();
  private whispering = 0;
  private readonly look = new Vector3();
  private readonly toward = new Vector3();
  private car: CarId = 'passengerA';
  private camera: PerspectiveCamera | null = null;

  constructor(
    private readonly s: HorrorStage,
    private readonly random: () => number,
  ) {
    s.face.root.visible = s.figure.root.visible = false;
  }

  /** 0..1, for the whispering loop. */
  get whisper(): number {
    return this.whispering;
  }

  update(delta: number, camera: PerspectiveCamera, car: CarId): void {
    this.time += delta;
    this.car = car;
    this.camera = camera;
    for (const [key, run] of this.running) {
      run.tick?.(run.until - this.time);
      if (this.time < run.until) continue;
      this.running.delete(key);
      run.end?.();
    }
    for (const actor of [this.s.face, this.s.figure]) actor.update(delta, camera.position);
  }

  play(id: HorrorId): void {
    const { s, camera } = this;
    if (!camera) return;
    const here = camera.position;
    switch (id) {
      case 'surge':
        s.lights.surge(2.4);
        s.audio.play('buzz', { x: 0, y: 2.2, z: here.z - 2 });
        this.after(0.9, () => s.audio.play('buzz', { x: 0, y: 2.2, z: here.z + 3 }));
        s.drain(1);
        break;
      case 'blackout': {
        s.audio.play('switch');
        s.audio.play('swell');
        s.lights.blackout(4.6);
        s.drain(5);
        // Whoever sat there when the lamps died sits elsewhere when they return.
        this.after(2.4, () => this.crowd()?.shuffle(0.8));
        break;
      }
      case 'headsTurn': {
        const crowd = this.crowd();
        s.audio.play('cloth', { x: 0.8, y: 1, z: here.z - 2 });
        s.drain(5);
        if (this.car === 'passengerB') s.wakeSleeper();
        if (!crowd) break;
        crowd.staring = true;
        s.audio.play('sting', undefined, 0.6);
        this.after(8, () => (crowd.staring = false));
        break;
      }
      case 'shuffle':
        s.lights.blackout(0.4);
        s.audio.play('buzz', { x: 0, y: 2.2, z: here.z });
        this.after(0.2, () => this.crowd()?.shuffle());
        break;
      case 'vanish': {
        // Only behind the player's back.
        const loose = (s.clutter.get(this.car) ?? []).filter((mesh) => !this.inView(mesh));
        const mesh = loose[Math.floor(this.random() * loose.length)];
        if (mesh) mesh.visible = !mesh.visible;
        s.audio.play('creak', { x: 0, y: 1, z: here.z + this.behind() * 4 }, 0.5);
        break;
      }
      case 'knock':
        s.audio.play('knock', { x: this.side() * 1.5, y: 1.3, z: here.z + (this.random() - 0.5) * 2 });
        s.drain(3);
        break;
      case 'windowFace': {
        const { root } = s.face;
        camera.getWorldDirection(this.look);
        const side = Math.abs(this.look.x) > 0.15 ? Math.sign(this.look.x) : this.side();
        root.position.set(side * (CAR.halfWidth + 0.42), -0.28, here.z + Math.sign(this.look.z || 1) * 1.7);
        root.rotation.y = -side * Math.PI * 0.5;
        root.visible = true;
        s.face.gaze = here;
        s.face.play('idle', 0);
        let seen = false;
        // It does not like to be overlooked.
        const patience = 6 - (1.6 + this.random() * 2.4);
        this.run('face', 6, (left) => {
          if (seen) return;
          const overlooked = left < patience && s.safe() && here.distanceTo(root.position) < 4;
          if (!overlooked && !this.sees(root.position, 1.35)) return;
          seen = true;
          if (overlooked) s.audio.play('bang', root.position, 0.8);
          s.gaze.to(s.face.faceAt(new Vector3()), 0.2, 0.75, 1);
          s.audio.play('sting', undefined, 1);
          s.drain(8);
          this.after(0.9, () => { s.lights.blackout(0.35); root.visible = false; });
        }, () => (root.visible = false));
        break;
      }
      case 'phoneRing': {
        const at = { x: this.side(), y: 0.6, z: here.z + (this.random() < 0.5 ? -4 : 4) };
        for (const t of [0, 3.6]) this.after(t, () => { s.audio.play('phone', at); s.noise(at, 11); });
        s.drain(3);
        break;
      }
      case 'doorSlam': {
        const door = s.doors.filter((d) => !d.motion.shut && Math.abs(d.spec.z - here.z) > 1.2).sort((a, b) => Math.abs(a.spec.z - here.z) - Math.abs(b.spec.z - here.z))[0];
        door?.close();
        this.after(door ? 0.8 : 0, () => {
          s.audio.play('slam', { x: 0, y: 1, z: door?.spec.z ?? here.z + 14 });
          s.shake(0.5);
        });
        s.drain(3);
        break;
      }
      case 'whisper':
        this.run('whisper', 7, (left) => (this.whispering = Math.min(1, left / 2, (7 - left) / 2)), () => (this.whispering = 0));
        s.drain(3);
        break;
      case 'straps': {
        const straps = s.straps.get(this.car);
        if (!straps) break;
        s.audio.play('creak', { x: 0.6, y: 2, z: here.z - 3 });
        this.run('straps', 5.5, (left) => (straps.unrest = Math.min(1, left / 2.5, (5.5 - left) * 2)), () => (straps.unrest = 0));
        break;
      }
      case 'apparition': {
        camera.getWorldDirection(this.look);
        const car = s.layout.cars.find((c) => c.id === this.car)!;
        const ahead = Math.sign(this.look.z || 1);
        const { root } = s.figure;
        root.position.set(0, 0, car.z + ahead * 8.3);
        if (Math.abs(root.position.z - here.z) < 5) root.position.z = car.z - ahead * 8.3;
        root.rotation.y = here.z > root.position.z ? 0 : Math.PI;
        root.visible = true;
        s.figure.play('idle', 0);
        s.figure.gaze = here;
        let seen = 0;
        this.run('figure', 9, () => {
          if (seen || !this.sees(root.position, 1.2)) return;
          seen = this.time;
          s.audio.play('croak', root.position, 1.4);
          s.drain(6);
          if (s.safe()) s.gaze.to(s.figure.faceAt(new Vector3()), 0.4, 1.2, 1);
          this.after(1.5, () => { s.lights.blackout(0.5); s.audio.play('buzz', root.position); });
          this.after(1.7, () => (root.visible = false));
          // Gone from there does not mean gone.
          if (this.random() < 0.4) this.after(2.4 + this.random() * 2, () => s.surprise(this.random() < 0.5 ? 'inFace' : 'behind'));
        }, () => (root.visible = false));
        break;
      }
      case 'bodies':
        for (const [t, n] of [[0, 'note3'], [0.5, 'note2'], [1, 'note1']] as const) this.after(t, () => s.audio.play(n, { x: -1.3, y: 1.3, z: here.z + 3 }));
        this.after(1.2, () => s.audio.play('cloth', { x: -0.9, y: 0.7, z: here.z + 1 }, 1));
        this.after(1.6, () => s.audio.play('creak', { x: -0.9, y: 0.5, z: here.z + 1 }));
        s.lights.surge(2);
        s.drain(4);
        break;
      case 'inFace':
      case 'behind':
      case 'rush':
      case 'hanging':
      case 'windowSlam':
      case 'approach':
      case 'ceiling':
      case 'decoy':
      case 'doorway':
        s.scares.play(id, camera, this.car);
        break;
      case 'hush':
        // Not a sound, not even from the wheels. Most of the time that is all there is to it.
        s.audio.hush(2.6 + this.random() * 1.6);
        s.lights.surge(0.5);
        if (this.random() < 0.5) this.after(1.4, () => s.audio.play('croak', { x: this.side(), y: 1.5, z: here.z + this.behind() * 3 }, 0.7));
        s.drain(2);
        break;
      case 'brake':
        s.audio.play('brake');
        s.shake(1.6);
        break;
    }
  }

  private after(seconds: number, end: () => void): void {
    this.run(`after${this.time}/${this.random()}`, seconds, undefined, end);
  }

  private run(key: string, seconds: number, tick?: (left: number) => void, end?: () => void): void {
    this.running.set(key, { until: this.time + seconds, ...(tick ? { tick } : {}), ...(end ? { end } : {}) });
  }

  private crowd(): Crowd | undefined {
    return this.s.crowds.get(this.car);
  }

  private side(): number {
    return this.random() < 0.5 ? -1 : 1;
  }

  private behind(): number {
    this.camera!.getWorldDirection(this.look);
    return -Math.sign(this.look.z || 1);
  }

  private inView(mesh: InstancedMesh): boolean {
    if (!mesh.boundingSphere) return true;
    this.toward.copy(mesh.boundingSphere.center).applyMatrix4(mesh.matrixWorld);
    return this.sees(this.toward, 0, 1.2);
  }

  private sees(at: { x: number; y: number; z: number }, lift: number, cone = 0.62): boolean {
    const { camera } = this;
    if (!camera) return false;
    camera.getWorldDirection(this.look);
    this.toward.set(at.x, at.y + lift, at.z).sub(camera.position).normalize();
    return this.look.angleTo(this.toward) < cone;
  }
}
