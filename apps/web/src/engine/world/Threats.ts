import { Vector3, type PerspectiveCamera } from 'three';
import { ARCHETYPES, FACELESS, type GhostId } from '../ai/archetypes';
import { Ghost, type GhostWorld, type Senses } from '../ai/Ghost';
import { NavGraph, type Spot } from '../ai/NavGraph';
import type { AudioSystem } from '../audio/AudioSystem';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import type { CarId } from '../story/ids';
import type { Story } from '../story/Story';
import { carAt, type TrainLayout } from './layout';
import type { Actor, ClipName } from './people';

export interface Hunted {
  feet: Readonly<Vector3Like>;
  eye: Vector3;
  direction: Vector3;
  speed: number;
  crouching: boolean;
  torch: boolean;
  hidden: boolean;
}
interface Vector3Like { x: number; y: number; z: number }
export interface Noise extends Spot { radius: number }

const EYES = 1.5;
/** Seat of the passenger who should not be woken. */
export const SLEEPER_SEAT = { side: 1, z: 6.75 } as const;
/** First meeting: he comes to inspect the ticket. */
const INSPECTION = { delay: 7, speed: 1.2, distance: 1.35, retry: 14 } as const;

/** The moment a hunter and the player see each other: how near, and how long until it may happen again with the same one. */
const MEETING = { near: 2.2, far: 10, apart: 50, chance: 0.8, askAgain: 12 } as const;

export interface GhostNews {
  caught(ghost: GhostId): void;
  /** It is after the player, in plain view, and the player may not even know. */
  met(ghost: GhostId): void;
  /** It has walked up and is about to speak. */
  addressed(ghost: GhostId): void;
}

/** Puts the ghosts on the train when the story calls for them, and shows what their minds decide. */
export class Threats {
  readonly nav: NavGraph;
  private readonly ghosts: Record<GhostId, Ghost>;
  private readonly active: Record<GhostId, boolean> = { conductor: false, passenger: false, faceless: false };
  /** The ghost that has hold of the player is shown by the scare, not here. */
  seizing: GhostId | null = null;
  private inspectIn: number = INSPECTION.delay;
  private inspecting = false;
  private leaving = 0;
  private stride: Record<GhostId, number> = { conductor: 0, passenger: 0, faceless: 0 };
  private readonly sinceMet: Record<GhostId, number> = { conductor: Infinity, passenger: Infinity, faceless: Infinity };
  private readonly scratch = new Vector3();
  private readonly forward = new Vector3();

  constructor(
    private readonly layout: TrainLayout,
    private readonly story: Story,
    private readonly physics: PhysicsWorld,
    private readonly actors: Record<GhostId, Actor>,
    private readonly audio: AudioSystem,
    private readonly doors: GhostWorld,
    private readonly random: () => number,
    private readonly news: GhostNews,
  ) {
    this.nav = new NavGraph(layout);
    const make = (id: GhostId, car: CarId, x: number, z: number, patrol: readonly CarId[]): Ghost =>
      new Ghost(ARCHETYPES[id], this.nav, doors, { x, z: this.carZ(car) + z }, patrol, random, () => this.news.caught(id));
    this.ghosts = {
      conductor: make('conductor', 'dining', 0, -2.8, ['storage', 'dining']),
      passenger: make('passenger', 'passengerB', SLEEPER_SEAT.side * 1.13, SLEEPER_SEAT.z, ['passengerB']),
      faceless: make('faceless', 'dining', 0, 8, ['dining']),
    };
    this.ghosts.passenger.yaw = -Math.PI / 2;
    for (const actor of Object.values(actors)) actor.root.visible = false;
  }

  /** Distance to the nearest ghost that is about. */
  nearest(player: Spot): number {
    return Math.min(Infinity, ...this.present().map((g) => Math.hypot(g.position.x - player.x, g.position.z - player.z)));
  }

  get hunted(): boolean {
    return this.present().some((g) => g.hunting);
  }

  /** Whether hiding would be seen through. */
  watching(player: Hunted): boolean {
    return this.present().some((g) => g.hunting && Math.hypot(g.position.x - player.feet.x, g.position.z - player.feet.z) < 6 && this.clear(g, player));
  }

  actor(id: GhostId): Actor {
    return this.actors[id];
  }

  wakeSleeper(player: Spot): void {
    this.ghosts.passenger.alert(player);
  }

  /** Follows the story: who is on the train right now. */
  arrange(): void {
    const { story } = this;
    const { car } = story.state.place;
    const has = story.has.bind(story);
    const chapter = story.state.chapter;
    const hunt = has('crewKeyTaken') && chapter === 'ch5';
    const patrol: readonly CarId[] | null =
      hunt ? ['medical', 'storage', 'dining', 'passengerB']
      : chapter === 'ch3' && has('ledgerRead') ? ['storage', 'storage', 'dining']
      : chapter === 'ch4' && has('cylinderPlaced') && !has('bellsRung') ? ['medical', 'storage']
      : null;
    if (patrol) this.ghosts.conductor.setPatrol(patrol);
    this.set('conductor', patrol !== null || this.inspecting || this.leaving > 0, () => {
      if (hunt) {
        this.ghosts.conductor.moveTo({ x: 0, z: this.carZ('storage') });
        this.ghosts.conductor.alert({ x: 0, z: this.carZ('lastCar') + 2 });
      } else if (chapter === 'ch4') this.ghosts.conductor.moveTo({ x: 0, z: this.carZ('storage') });
      else if (chapter === 'ch3') this.ghosts.conductor.moveTo({ x: 0, z: this.carZ('dining') });
    });
    this.set('passenger', car === 'passengerB' && (chapter === 'ch1' ? !has('power') : hunt));
    this.set('faceless', car === 'dining' && ((chapter === 'ch2' && has('clockSet')) || (hunt && !has('combReturned'))));
  }

  update(step: number, player: Hunted, noise: Noise | null): void {
    this.inspection(step, player);
    for (const id of Object.keys(this.ghosts) as GhostId[]) {
      if (!this.active[id] || (id === 'conductor' && (this.inspecting || this.leaving > 0))) continue;
      this.ghosts[id].update(step, this.sense(this.ghosts[id], player, noise));
      this.meet(id, step, player);
    }
  }

  /** Everybody stops where they are. */
  halt(): void {
    for (const ghost of Object.values(this.ghosts)) ghost.speed = 0;
  }

  private meet(id: GhostId, step: number, player: Hunted): void {
    const ghost = this.ghosts[id];
    this.sinceMet[id] += step;
    if (!ghost.hunting || player.hidden || this.sinceMet[id] < MEETING.apart) return;
    const distance = Math.hypot(ghost.position.x - player.feet.x, ghost.position.z - player.feet.z);
    if (distance < MEETING.near || distance > MEETING.far || !this.clear(ghost, player)) return;
    // Not every time: sometimes nothing warns the player.
    const happens = this.random() < MEETING.chance;
    this.sinceMet[id] = happens ? 0 : MEETING.apart - MEETING.askAgain;
    if (happens) this.news.met(id);
  }

  /** Peace of mind lost per second to what the player can see. */
  dread(player: Hunted): number {
    let sum = 0;
    for (const ghost of this.present()) {
      if (ghost.archetype.trait === 'sleeper' && ghost.state === 'idle') continue;
      if (!this.watched(ghost, player)) continue;
      const distance = Math.hypot(ghost.position.x - player.feet.x, ghost.position.z - player.feet.z);
      sum += ghost.archetype.trait === 'unseen' ? FACELESS.gazeDrain * (distance < 5 ? 1 : 0.6) : distance < 7 ? 2.4 : 0.8;
    }
    return player.hidden ? sum * 0.3 : sum;
  }

  render(delta: number, camera: PerspectiveCamera): void {
    for (const id of Object.keys(this.ghosts) as GhostId[]) {
      const ghost = this.ghosts[id];
      const actor = this.actors[id];
      const { root } = actor;
      if (this.seizing === id) continue;
      root.visible = this.active[id] && !ghost.gone && Math.abs(ghost.position.z - camera.position.z) < 34;
      if (!root.visible) continue;
      const seated = id === 'passenger' && ghost.state === 'idle';
      root.position.set(ghost.position.x, 0, ghost.position.z);
      root.rotation.y = ghost.yaw;
      const close = ghost.hunting && camera.position.distanceTo(root.position) < 2.6;
      const clip: ClipName = seated ? 'sit' : ghost.state === 'attack' || (close && id !== 'conductor') ? 'reach' : ghost.speed > 0 ? 'walk' : id === 'passenger' ? 'idle' : 'idle';
      // Nobody ever sees her take a step.
      const stone = id === 'faceless';
      actor.play(clip, stone ? 0 : 0.3, stone ? 0.15 : clip === 'walk' ? Math.max(0.5, ghost.speed / 1.35) : 1);
      actor.gaze = ghost.hunting || (ghost.state === 'suspicious' && id === 'conductor') ? camera.position : null;
      actor.update(delta, camera.position);
      this.footsteps(id, ghost, delta);
    }
  }

  private footsteps(id: GhostId, ghost: Ghost, delta: number): void {
    if (ghost.speed === 0 || id === 'faceless') return;
    this.stride[id] += ghost.speed * delta;
    if (this.stride[id] < 0.78) return;
    this.stride[id] = 0;
    const at = { x: ghost.position.x, y: 0.1, z: ghost.position.z };
    if (id === 'conductor') this.audio.play(Math.random() < 0.5 ? 'boot1' : 'boot2', at, 1);
    else this.audio.play('step2', at, 1.6);
  }

  /** The conductor's first round: he walks up, asks for the ticket, and leaves the way he came. */
  private inspection(step: number, player: Hunted): void {
    const { story } = this;
    const ghost = this.ghosts.conductor;
    if (this.leaving > 0) {
      this.leaving -= step;
      const gone = ghost.stroll({ x: 0, z: this.carZ('passengerA') }, INSPECTION.speed * 1.2, step);
      if (gone || this.leaving <= 0) {
        this.leaving = 0;
        this.arrange();
      }
      return;
    }
    if (story.has('conductorMet') || story.state.chapter !== 'ch1' || story.state.place.car !== 'passengerB') return;
    if (!this.inspecting) {
      this.inspectIn -= step;
      if (this.inspectIn > 0) return;
      this.inspecting = true;
      ghost.moveTo({ x: 0, z: this.carZ('passengerA') + 2.8 });
      this.arrange();
    }
    if (player.hidden) {
      // He looks along the seats, waits, and comes back later.
      if (ghost.stroll({ x: 0, z: this.carZ('passengerB') + 5 }, INSPECTION.speed, step)) {
        this.inspecting = false;
        this.inspectIn = INSPECTION.retry;
        this.leaving = 30;
      }
      return;
    }
    ghost.stroll({ x: player.feet.x, z: player.feet.z }, INSPECTION.speed, step, INSPECTION.distance);
    if (Math.hypot(ghost.position.x - player.feet.x, ghost.position.z - player.feet.z) > INSPECTION.distance + 0.15 || !this.clear(ghost, player)) return;
    this.inspecting = false;
    this.leaving = 45;
    this.news.addressed('conductor');
    story.talk('inspection');
  }

  private sense(ghost: Ghost, player: Hunted, noise: Noise | null): Senses {
    const clear = this.clear(ghost, player);
    const inBeam = player.torch && clear && this.angleTo(ghost, player) < 0.3;
    let heard = noise;
    if (noise) {
      // Every closed door in between halves how far a sound carries.
      const shut = this.layout.doors.filter((d) => !this.doors.passable(d.id) && (d.z - noise.z) * (d.z - ghost.position.z) < 0).length;
      heard = { ...noise, radius: noise.radius * 0.5 ** shut };
    }
    return {
      player: { x: player.feet.x, z: player.feet.z }, clear, hidden: player.hidden, crouching: player.crouching, torch: player.torch,
      torchOnMe: inBeam, watched: this.watched(ghost, player), playerSpeed: player.speed,
      sameCar: carAt(this.layout, ghost.position.z) === carAt(this.layout, player.feet.z), noise: heard,
    };
  }

  private watched(ghost: Ghost, player: Hunted): boolean {
    return this.angleTo(ghost, player) < 0.72 && this.clear(ghost, player);
  }

  private angleTo(ghost: Ghost, player: Hunted): number {
    this.scratch.set(ghost.position.x, 1.35, ghost.position.z).sub(player.eye).normalize();
    return this.forward.copy(player.direction).angleTo(this.scratch);
  }

  private clear(ghost: Ghost, player: Hunted): boolean {
    const from = { x: ghost.position.x, y: EYES, z: ghost.position.z };
    this.scratch.set(player.eye.x - from.x, player.eye.y - from.y, player.eye.z - from.z);
    const distance = this.scratch.length();
    if (distance > 32) return false;
    if (distance < 0.6) return true;
    return this.physics.distance(from, this.scratch.normalize(), distance) > distance - 0.3;
  }

  private present(): Ghost[] {
    return (Object.keys(this.ghosts) as GhostId[]).filter((id) => this.active[id] && !this.ghosts[id].gone).map((id) => this.ghosts[id]);
  }

  private set(id: GhostId, on: boolean, begin?: () => void): void {
    if (on === this.active[id]) return;
    this.active[id] = on;
    if (on) begin?.();
  }

  private carZ(id: CarId): number {
    return this.layout.cars.find((c) => c.id === id)?.z ?? 0;
  }
}
