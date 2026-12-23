import { clamp, damp } from '../core/math';
import type { DoorId } from '../world/layout';
import { FACELESS, SLEEPER, type Archetype } from './archetypes';
import type { NavGraph, PathStep, Spot } from './NavGraph';

export type GhostState = 'idle' | 'patrol' | 'suspicious' | 'investigate' | 'search' | 'chase' | 'attack' | 'return';

/** What the ghost can find out about the player this step. */
export interface Senses {
  player: Spot;
  /** Nothing solid between its eyes and the player. */
  clear: boolean;
  hidden: boolean;
  crouching: boolean;
  torch: boolean;
  /** The torch beam rests on the ghost. */
  torchOnMe: boolean;
  /** The ghost is on screen and in plain view. */
  watched: boolean;
  playerSpeed: number;
  sameCar: boolean;
  /** Loudest sound since the last step, already muffled by closed doors. */
  noise: (Spot & { radius: number }) | null;
}

export interface GhostWorld {
  locked(door: DoorId): boolean;
  passable(door: DoorId): boolean;
  openDoor(door: DoorId): void;
}

const ATTACK_SECONDS = 0.55;
const SUSPICIOUS = 0.35;

/** Eight-state behaviour shared by every ghost; the archetype and its trait make them differ. */
export class Ghost {
  state: GhostState = 'idle';
  /** 0 unaware, 1 certain. */
  awareness = 0;
  /** Not in the world for now. */
  gone = false;
  yaw = 0;
  speed = 0;
  readonly position: Spot;
  lastKnown: Spot | null = null;
  private readonly home: Spot;
  private timer = 0;
  private rest = 0;
  private lostFor = 0;
  private lit = 0;
  private calm = 0;
  private path: PathStep[] = [];
  private pathAge = 0;
  private goal: Spot | null = null;

  constructor(
    readonly archetype: Archetype,
    private readonly nav: NavGraph,
    private readonly world: GhostWorld,
    home: Spot,
    /** Carriages it wanders through. */
    private patrol: readonly string[],
    private readonly random: () => number,
    private readonly onCatch: () => void,
  ) {
    this.home = { ...home };
    this.position = { ...home };
    this.wait();
  }

  get hunting(): boolean {
    return !this.gone && (this.state === 'chase' || this.state === 'attack');
  }

  setPatrol(cars: readonly string[]): void {
    this.patrol = cars;
  }

  /** Sends it straight after the player, as a scripted event. */
  alert(where: Spot): void {
    this.awareness = 1;
    this.lostFor = 0;
    this.lastKnown = { ...where };
    this.enter('chase');
  }

  /** Scripted walk, outside its own mind. True once within `distance` of the spot. */
  stroll(spot: Spot, speed: number, step: number, distance = 0.1): boolean {
    this.speed = 0;
    if (this.distanceTo(spot) <= distance) {
      this.face(spot, step);
      return true;
    }
    this.goal = spot;
    this.walk(step, speed);
    return false;
  }

  moveTo(spot: Spot): void {
    this.position.x = spot.x;
    this.position.z = spot.z;
    this.path = [];
    this.pathAge = Infinity;
  }

  update(step: number, senses: Senses): void {
    this.timer += step;
    this.rest = Math.max(0, this.rest - step);
    this.speed = 0;
    if (this.gone) {
      if (this.timer > FACELESS.goneSeconds) this.reappear();
      return;
    }
    if (this.archetype.trait === 'unseen' && this.freeze(step, senses)) return;
    if (this.rest === 0) this.perceive(step, senses);
    this.act(step, senses);
  }

  // ------------------------------------------------------------ senses

  private sees(s: Senses): boolean {
    if (s.hidden || !s.clear) return false;
    const { range, halfAngle } = this.archetype.sight;
    const dx = s.player.x - this.position.x;
    const dz = s.player.z - this.position.z;
    const distance = Math.hypot(dx, dz);
    // A torch gives you away from afar; crouching in the dark halves the distance.
    const reach = range * (s.torch ? 1.25 : 1) * (s.crouching && !s.torch ? 0.55 : 1);
    if (distance > reach) return false;
    return distance < 1 || Math.abs(turn(this.yaw, Math.atan2(dx, dz))) < halfAngle;
  }

  private perceive(step: number, s: Senses): void {
    const { archetype } = this;
    const awake = archetype.trait !== 'sleeper' || this.wakes(step, s);
    if (awake && this.sees(s)) {
      const near = 1 - clamp(this.distanceTo(s.player) / (archetype.sight.range * 1.25), 0, 0.85);
      this.awareness = Math.min(1, this.awareness + (step / archetype.noticeSeconds) * near * 1.6);
      if (this.awareness > SUSPICIOUS) this.lastKnown = { ...s.player };
      this.lostFor = 0;
    } else {
      this.lostFor += step;
      if (this.state !== 'chase') this.awareness = Math.max(0, this.awareness - step * 0.18);
    }
    if (s.noise && !this.hunting) {
      const heard = this.distanceTo(s.noise) < s.noise.radius * archetype.hearing;
      if (heard && (archetype.trait !== 'sleeper' || s.sameCar)) {
        this.lastKnown = { x: s.noise.x, z: s.noise.z };
        this.awareness = Math.max(this.awareness, 0.5);
        if (this.state !== 'investigate') this.enter('investigate');
        else this.goal = this.lastKnown;
      }
    }
    if (this.awareness >= 1 && !this.hunting && this.state !== 'attack') this.enter('chase');
  }

  /** A sleeping passenger only opens its eyes for light in its face, or once already up. */
  private wakes(step: number, s: Senses): boolean {
    this.lit = s.torchOnMe && s.clear ? this.lit + step : Math.max(0, this.lit - step * 2);
    if (this.state !== 'idle') {
      this.calm = s.playerSpeed < 0.1 && !s.torch ? this.calm + step : 0;
      if (this.calm > SLEEPER.calmSeconds && this.state !== 'return') {
        this.awareness = 0;
        this.enter('return');
      }
      return this.state !== 'return';
    }
    if (this.lit < SLEEPER.torchWakeSeconds) return false;
    this.alert(s.player);
    return true;
  }

  /** The Faceless Woman: stone while watched, gone when the light stays on her. */
  private freeze(step: number, s: Senses): boolean {
    if (!s.watched) {
      this.lit = Math.max(0, this.lit - step);
      return false;
    }
    if (s.torchOnMe) this.lit += step;
    if (this.lit > FACELESS.banishSeconds) {
      this.lit = 0;
      this.gone = true;
      this.timer = 0;
      this.awareness = 0;
      this.enter('return');
    }
    return true;
  }

  private reappear(): void {
    this.gone = false;
    this.moveTo(this.home);
    this.wait();
  }

  // ------------------------------------------------------------ behaviour

  private act(step: number, s: Senses): void {
    const { archetype: a } = this;
    switch (this.state) {
      case 'idle':
        if (this.timer > this.idleFor) this.startPatrol();
        break;
      case 'patrol':
        if (this.walk(step, a.speed.patrol)) this.wait();
        if (this.awareness > SUSPICIOUS) this.enter('suspicious');
        break;
      case 'suspicious':
        if (this.lastKnown) this.face(this.lastKnown, step);
        if (this.timer < 1.3) break;
        if (this.awareness > SUSPICIOUS * 0.6) this.enter('investigate');
        else this.enter('return');
        break;
      case 'investigate':
        if (this.walk(step, a.speed.investigate)) this.enter('search');
        break;
      case 'search':
        if (this.walk(step, a.speed.patrol * 1.15)) this.goal = this.searchPoint();
        if (this.timer > a.searchSeconds) this.enter('return');
        break;
      case 'chase':
        this.chase(step, s);
        break;
      case 'attack':
        this.face(s.player, step * 3);
        if (this.timer < ATTACK_SECONDS) break;
        if (!s.hidden && s.clear && this.distanceTo(s.player) < a.attackRange * 1.5) {
          this.rest = a.restSeconds;
          this.awareness = 0;
          this.enter('return');
          this.onCatch();
        } else this.enter('chase');
        break;
      case 'return':
        if (this.walk(step, a.speed.investigate)) this.wait();
        break;
    }
  }

  private chase(step: number, s: Senses): void {
    const { archetype: a } = this;
    // It keeps guessing right for a moment after you slip out of view, unless it lost you to a hiding place.
    if (this.lostFor < a.memory * 0.35 && !s.hidden) this.lastKnown = { ...s.player };
    const target = this.lastKnown ?? s.player;
    this.goal = target;
    if (!s.hidden && s.clear && this.distanceTo(s.player) < a.attackRange) return this.enter('attack');
    const arrived = this.walk(step, a.speed.chase);
    if (this.lostFor > a.memory || (arrived && this.lostFor > 0.6)) {
      this.awareness = 0.6;
      this.enter('search');
    }
  }

  private enter(state: GhostState): void {
    this.state = state;
    this.timer = 0;
    this.path = [];
    this.pathAge = Infinity;
    if (state === 'investigate' || state === 'chase') this.goal = this.lastKnown;
    if (state === 'search') this.goal = this.searchPoint();
    if (state === 'return') this.goal = this.home;
  }

  private idleFor = 0;
  private wait(): void {
    const [min, max] = this.archetype.idleSeconds;
    this.idleFor = min + this.random() * (max - min);
    this.enter('idle');
  }

  private startPatrol(): void {
    const car = this.patrol[Math.floor(this.random() * this.patrol.length)];
    const nodes = car ? this.nav.inCar(car) : [];
    const node = nodes[Math.floor(this.random() * nodes.length)];
    if (!node) return this.wait();
    this.enter('patrol');
    this.goal = { x: 0, z: node.z };
  }

  private searchPoint(): Spot {
    const around = this.lastKnown ?? this.position;
    const car = this.nav.nodes[this.nav.nearest(around)]!.car;
    const nodes = this.nav.inCar(car);
    const node = nodes[Math.floor(this.random() * nodes.length)]!;
    return { x: 0, z: node.z };
  }

  // ------------------------------------------------------------ legs

  /** Moves toward the goal. True on arrival, or when there is no way there. */
  private walk(step: number, speed: number): boolean {
    if (!this.goal) return true;
    this.pathAge += step;
    if (this.pathAge > 0.4) {
      this.pathAge = 0;
      const opens = this.archetype.opensDoors;
      const path = this.nav.path(this.position, this.goal, (door) => (opens ? this.world.locked(door) : true));
      if (!path) return true;
      this.path = path;
    }
    let left = speed * step;
    while (left > 0) {
      const next = this.path[0];
      if (!next) return true;
      if (next.door && !this.world.passable(next.door)) {
        this.world.openDoor(next.door);
        this.face(next, step);
        return false;
      }
      const dx = next.x - this.position.x;
      const dz = next.z - this.position.z;
      const distance = Math.hypot(dx, dz);
      if (distance <= left + 0.02) {
        this.position.x = next.x;
        this.position.z = next.z;
        this.path.shift();
        left -= distance;
        continue;
      }
      this.position.x += (dx / distance) * left;
      this.position.z += (dz / distance) * left;
      this.face(next, step);
      left = 0;
    }
    this.speed = speed;
    return false;
  }

  private face(spot: Spot, step: number): void {
    const wanted = Math.atan2(spot.x - this.position.x, spot.z - this.position.z);
    this.yaw += turn(this.yaw, wanted) * damp(7, step);
  }

  private distanceTo(spot: Spot): number {
    return Math.hypot(spot.x - this.position.x, spot.z - this.position.z);
  }
}

/** Shortest way from one heading to another. */
function turn(from: number, to: number): number {
  const d = (to - from) % (Math.PI * 2);
  return d > Math.PI ? d - Math.PI * 2 : d < -Math.PI ? d + Math.PI * 2 : d;
}
