import { Color, CylinderGeometry, InstancedMesh, Matrix4, MeshBasicMaterial, PointLight, type Scene, type Vector3 } from 'three';
import { smoothstep } from '../core/math';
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

const FADE = 2.2;
const TUBE_X = [-0.1, 0.1] as const;
/** Hunted: every lamp bleeds to this. */
const GLARE = new Color(0.86, 0.95, 1);
const DANGER = new Color(1, 0.05, 0.03);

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

  setLightCount(count: number): void {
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

  update(time: number, playerZ: number, animated: boolean): void {
    this.time = time;
    // A surge first flares, then dies back; with less motion it is a steady dimming.
    const surging = time < this.surgeUntil;
    const overall = time < this.darkUntil ? 0 : surging ? (animated ? (Math.sin(time * 31) * Math.sin(time * 7.3) > 0.1 ? 1.5 : 0.08) : 0.35) : 1;
    this.lamps.forEach((lamp, i) => {
      lamp.level = lampLevel(lamp.fault, i, time, animated) * overall;
      this.tint.copy(lamp.color).lerp(DANGER, this.danger).multiplyScalar(0.04 + lamp.level * 3);
      this.tubes.setColorAt(i * 2, this.tint);
      this.tubes.setColorAt(i * 2 + 1, this.tint);
    });
    if (this.tubes.instanceColor) this.tubes.instanceColor.needsUpdate = true;

    const lit = this.lamps
      .filter((lamp) => lamp.fault !== 'dead')
      .map((lamp) => ({ lamp, distance: Math.abs(lamp.z - playerZ) }))
      .sort((a, b) => a.distance - b.distance);
    const cutoff = lit[this.lights.length]?.distance ?? Infinity;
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
      light.intensity = lamp.power * lamp.level * fade;
    });
    const last = this.lights.at(-1);
    if (!this.glare || !last) return;
    last.position.copy(this.glare.at);
    last.color.copy(GLARE);
    last.intensity = this.glare.power;
  }
}
