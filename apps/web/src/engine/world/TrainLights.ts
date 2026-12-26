import { Color, CylinderGeometry, HemisphereLight, InstancedMesh, Matrix4, MeshBasicMaterial, Object3D, PointLight, SpotLight, type Scene, type Vector3 } from 'three';
import { damp, lerp, smoothstep } from '../core/math';
import type { CarId } from '../story/ids';
import { CAR, type TrainLayout } from './layout';
import { THEMES } from './trainMaterials';
import { lampLevel, type LampFault } from './trainMotion';

interface Lamp {
  car: CarId;
  z: number;
  fault: LampFault;
  color: Color;
  power: number;
  level: number;
}

interface Lit {
  lamp: Lamp;
  distance: number;
}

const luminance = (c: Color): number => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
const FADE = 2.2;
const TUBE_X = [-0.1, 0.1] as const;
/** Hunted: every lamp bleeds to this. */
const GLARE = new Color(0.86, 0.95, 1);
const DANGER = new Color(1, 0.05, 0.03);
const NIGHT = new Color(0x8fa3b5);
/** Light that has bounced around the carriage: how much is left with all lamps out, and how far it takes on their colour. */
const BOUNCE = { power: 0.52, dark: 0.4, tint: 0.5 } as const;
/** The part of the nearest lamp that casts shadows, and what it takes from the part that does not. */
const KEY = { share: 0.75, taken: 0.5 } as const;

/**
 * Every lamp glows, but only the few nearest the player cast real light. A lamp fades to
 * nothing before its light is handed to another, so nothing visibly pops, and the light
 * count never changes, so shaders are never recompiled mid-game.
 */
export class TrainLights {
  private readonly lamps: Lamp[];
  private readonly lights: PointLight[] = [];
  private readonly tubes: InstancedMesh;
  private readonly tint = new Color();
  private readonly bounce = new HemisphereLight(NIGHT, 0x33241f, BOUNCE.power);
  /** Shines down from the lamp nearest the player and casts shadows. */
  private readonly key = new SpotLight(0xffffff, 0, 8.5, 1.22, 0.45, 1.8);
  private readonly keyAim = new Object3D();
  /** Per carriage: what its lamps give when all is well, and the share of it they give now, smoothed. */
  private readonly cars = new Map<CarId, { z: number; usual: number; now: number; glow: number }>();
  private darkUntil = 0;
  private surgeUntil = 0;
  private time = 0;
  /** A cold light that belongs to no lamp, for what must be seen in the dark. */
  glare: { at: Vector3; power: number } | null = null;
  /** 0 normal colours, 1 all red. */
  danger = 0;

  constructor(
    private readonly scene: Scene,
    layout: TrainLayout,
  ) {
    this.lamps = layout.cars.flatMap(({ id, plan, z }) => {
      const theme = THEMES[id];
      return plan.lamps.map((lamp, i) => ({
        car: id, z: z + lamp, fault: plan.faults[i] ?? 'steady', color: theme.lamp, power: theme.power, level: 0,
      }));
    });
    for (const { id, plan, z } of layout.cars) {
      const usual = plan.lamps.reduce((sum, _, i) => sum + lampLevel(plan.faults[i] ?? 'steady', i, 0, false), 0);
      this.cars.set(id, { z, usual: Math.max(0.1, usual), now: 0, glow: 1 });
    }
    this.key.castShadow = true;
    this.key.shadow.mapSize.set(1024, 1024);
    this.key.shadow.camera.near = 0.08;
    this.key.shadow.autoUpdate = false;
    this.key.shadow.bias = -0.0008;
    this.key.shadow.normalBias = 0.015;
    this.key.shadow.radius = 3;
    this.key.target = this.keyAim;
    scene.add(this.bounce);
    const tube = new CylinderGeometry(0.014, 0.014, 1.3, 8).rotateX(Math.PI / 2);
    this.tubes = new InstancedMesh(tube, new MeshBasicMaterial(), this.lamps.length * TUBE_X.length);
    const matrix = new Matrix4();
    this.lamps.forEach((lamp, i) =>
      TUBE_X.forEach((x, k) => {
        this.tubes.setMatrixAt(i * 2 + k, matrix.makeTranslation(x, CAR.height - 0.112, lamp.z));
        this.tubes.setColorAt(i * 2 + k, this.tint.setScalar(0));
      }),
    );
    this.tubes.computeBoundingSphere();
    scene.add(this.tubes);
  }

  configure(count: number, shadows: boolean): void {
    if (shadows) this.scene.add(this.key, this.keyAim);
    else this.scene.remove(this.key, this.keyAim);
    while (this.lights.length > count) {
      const light = this.lights.pop()!;
      this.scene.remove(light);
      light.dispose();
    }
    while (this.lights.length < count) {
      const light = new PointLight(0xffffff, 0, 8.5, 1.8);
      this.lights.push(light);
      this.scene.add(light);
    }
  }

  blackout(seconds: number): void {
    this.darkUntil = this.time + seconds;
  }

  surge(seconds: number): void {
    this.surgeUntil = this.time + seconds;
  }

  get dark(): boolean {
    return this.time < this.darkUntil;
  }

  /** Lamp light reaching a point along the train, about 0..1. */
  brightnessAt(z: number): number {
    let sum = 0;
    for (const lamp of this.lamps) {
      const distance = Math.abs(lamp.z - z);
      if (distance < 6) sum += (lamp.level * lamp.power * 0.25) / (1 + distance * distance * 0.35);
    }
    return Math.min(1, sum);
  }

  /** 0 with all lamps of a carriage out, 1 when they burn as they usually do. Lags a little, as eyes do. */
  glowOf(car: CarId): number {
    return this.cars.get(car)!.glow;
  }

  /** `frame` counts pictures: shadows are not drawn anew for each one. */
  update(time: number, delta: number, playerZ: number, animated: boolean, frame: number): void {
    this.time = time;
    for (const car of this.cars.values()) car.now = 0;
    // A surge first flares, then dies back; with less motion it is a steady dimming.
    const surging = time < this.surgeUntil;
    const overall = time < this.darkUntil ? 0 : surging ? (animated ? (Math.sin(time * 31) * Math.sin(time * 7.3) > 0.1 ? 1.5 : 0.08) : 0.35) : 1;
    this.lamps.forEach((lamp, i) => {
      lamp.level = lampLevel(lamp.fault, i, time, animated) * overall;
      this.cars.get(lamp.car)!.now += lamp.level;
      this.tint.copy(lamp.color).lerp(DANGER, this.danger).multiplyScalar(0.04 + lamp.level * 3);
      this.tubes.setColorAt(i * 2, this.tint);
      this.tubes.setColorAt(i * 2 + 1, this.tint);
    });
    if (this.tubes.instanceColor) this.tubes.instanceColor.needsUpdate = true;

    this.scatter(playerZ, delta);
    const lit = this.lamps
      .filter((lamp) => lamp.fault !== 'dead')
      .map((lamp) => ({ lamp, distance: Math.abs(lamp.z - playerZ) }))
      .sort((a, b) => a.distance - b.distance);
    const cutoff = lit[this.lights.length]?.distance ?? Infinity;
    const share = this.shine(lit[0], lit[1], frame);
    this.lights.forEach((light, i) => {
      const entry = lit[i];
      if (!entry) {
        light.intensity = 0;
        return;
      }
      const { lamp, distance } = entry;
      const fade = cutoff === Infinity ? 1 : 1 - smoothstep(cutoff - FADE, cutoff, distance);
      light.position.set(0, CAR.height - 0.3, lamp.z);
      light.color.copy(lamp.color).lerp(DANGER, this.danger);
      light.intensity = lamp.power * lamp.level * fade * (i === 0 ? 1 - share * KEY.taken : 1);
    });
    const last = this.lights.at(-1);
    if (!this.glare || !last) return;
    last.position.copy(this.glare.at);
    last.color.copy(GLARE);
    last.intensity = this.glare.power;
  }

  /** Walls and floor pass on the colour of the lamps, and go dark with them. */
  private scatter(playerZ: number, delta: number): void {
    let here: { car: CarId; away: number } | null = null;
    for (const [id, car] of this.cars) {
      car.glow = lerp(car.glow, Math.min(1.2, car.now / car.usual), damp(7, delta));
      const away = Math.abs(car.z - playerZ);
      if (!here || away < here.away) here = { car: id, away };
    }
    const glow = this.cars.get(here!.car)!.glow;
    const lamp = this.lamps.find((l) => l.car === here!.car)!;
    this.tint.copy(lamp.color).lerp(DANGER, this.danger);
    // As bright as the night's own light, whatever its colour.
    this.tint.multiplyScalar(luminance(NIGHT) / luminance(this.tint)).lerp(NIGHT, 1 - BOUNCE.tint * Math.min(1, glow));
    this.bounce.color.lerp(this.tint, damp(4, delta));
    this.bounce.intensity = BOUNCE.power * lerp(BOUNCE.dark, 1, glow);
  }

  /** Moves the shadows to the nearest lamp. Halfway between two lamps there are none, so they never jump. */
  private shine(first: Lit | undefined, second: Lit | undefined, frame: number): number {
    if (!this.key.parent || !first) return 0;
    const { lamp } = first;
    const share = smoothstep(0, 1.5, (second?.distance ?? Infinity) - first.distance);
    this.key.intensity = lamp.power * lamp.level * share * KEY.share;
    this.key.color.copy(lamp.color).lerp(DANGER, this.danger);
    this.key.position.set(0, CAR.height - 0.2, lamp.z);
    this.keyAim.position.set(0, 0, lamp.z);
    // Never in the same picture as the shadows from outside.
    if (frame % 4 === 1 && this.key.intensity > 0) this.key.shadow.needsUpdate = true;
    return share;
  }
}
