import { Color, DoubleSide, Mesh, Object3D, PlaneGeometry, ShaderMaterial, SpotLight, type Scene } from 'three';
import { damp, lerp, smoothstep } from '../core/math';
import { SIDES, type TrainLayout } from './layout';
import { outsideLight, TRACK_LAMP, trackOffset, TUNNEL_LAMP, type OutsideLight } from './outside';

const glsl = (n: number): string => n.toFixed(6);

const vertexShader = /* glsl */ `
  varying vec3 vWorld;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }`;

/** Three views from one shader: forest by moonlight, a black sea where no sea should be, and the tunnel. */
const fragmentShader = /* glsl */ `
  uniform float uTime;
  uniform float uSea;
  uniform float uTunnel;
  uniform float uDawn;
  varying vec3 vWorld;
  float hash(float n) { return fract(sin(n * 127.1) * 43758.5453); }
  float noise(float x) {
    float i = floor(x);
    float f = fract(x);
    return mix(hash(i), hash(i + 1.0), f * f * (3.0 - 2.0 * f));
  }
  float trees(float x) { return noise(x * 0.35) * 0.9 + noise(x * 1.7) * 0.45 + noise(x * 6.0) * 0.18; }
  void main() {
    // Where the view ray would meet a far backdrop: that is what gives parallax.
    vec3 ray = normalize(vWorld - cameraPosition);
    float side = abs(ray.x) + 1e-3;
    vec2 slope = ray.zy / side;
    vec2 far = vec2(vWorld.z, vWorld.y) + slope * 26.0;
    vec2 near = vec2(vWorld.z, vWorld.y) + slope * 7.0;
    float sky = smoothstep(-2.0, 22.0, far.y);
    vec3 night = mix(vec3(0.050, 0.070, 0.082), vec3(0.075, 0.115, 0.150), sky);
    vec3 dawn = mix(vec3(0.95, 0.45, 0.22), vec3(0.20, 0.26, 0.42), sky);
    vec3 air = mix(night, dawn, uDawn);
    float back = trees(far.x * 0.16 - uTime * 1.1) * 9.0 - 0.5;
    vec3 forest = mix(air * vec3(0.26, 0.29, 0.27), air, smoothstep(-0.4, 0.6, far.y - back));
    float front = trees(near.x * 0.3 - uTime * 5.2 + 40.0) * 4.6 - 1.6;
    forest = mix(vec3(0.0025, 0.0035, 0.004), forest, smoothstep(-0.15, 0.25, near.y - front));
    float track = near.x - uTime * ${glsl(TRACK_LAMP.speed)} + (ray.x > 0.0 ? ${glsl(trackOffset(1))} : ${glsl(trackOffset(-1))});
    float cell = floor(track / ${glsl(TRACK_LAMP.spacing)});
    vec2 lamp = vec2((track / ${glsl(TRACK_LAMP.spacing)} - cell - 0.5) * ${glsl(TRACK_LAMP.spacing)}, near.y - ${glsl(TRACK_LAMP.y)});
    forest += vec3(0.9, 0.55, 0.25) * step(${glsl(TRACK_LAMP.share)}, fract(cell * ${glsl(TRACK_LAMP.golden)})) * exp(-dot(lamp, lamp) * 0.5) * 0.8;

    // Sea: a level horizon with the moon lying on the water.
    float moon = exp(-pow((slope.x - 0.25) * 3.0, 2.0));
    vec3 sea = mix(vec3(0.020, 0.030, 0.045), vec3(0.060, 0.085, 0.120), smoothstep(0.0, 0.5, slope.y));
    sea += vec3(0.75, 0.80, 0.85) * smoothstep(0.055, 0.045, length(slope - vec2(0.25, 0.42)));
    if (slope.y < 0.02) {
      float depth = 1.0 / max(0.02 - slope.y, 0.004);
      float swell = noise(slope.x * depth * 1.6 + uTime * 0.5) * noise(depth * 1.3 - uTime * 0.9);
      sea = vec3(0.006, 0.011, 0.018) + vec3(0.30, 0.36, 0.42) * moon * smoothstep(0.32, 0.6, swell);
    }

    // Tunnel: rough wet wall a hand's breadth away, one lamp after another.
    vec2 wall = vec2(vWorld.z, vWorld.y) + slope * 0.9;
    float run = wall.x - uTime * ${glsl(TUNNEL_LAMP.speed)};
    float stone = 0.5 + 0.5 * noise(run * 1.3) * noise(wall.y * 6.0 + noise(run * 0.4) * 3.0);
    float bulb = (fract(run / ${glsl(TUNNEL_LAMP.spacing)}) - 0.5) * ${glsl(TUNNEL_LAMP.spacing)};
    vec3 tunnel = vec3(0.011, 0.010, 0.010) * stone;
    tunnel += vec3(1.0, 0.42, 0.16) * stone * exp(-bulb * bulb * 0.22 - pow(wall.y - 2.0, 2.0) * 0.6) * 0.34;

    vec3 color = mix(mix(forest, sea, uSea), tunnel, uTunnel);
    gl_FragColor = vec4(color, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

export type SceneryMode = 'forest' | 'sea' | 'tunnel' | 'dawn';

/** Colour, candela, cone and near plane of what shines in from outside. */
const SHINE: Readonly<Record<OutsideLight['kind'], { color: Color; power: number; angle: number; near: number }>> = {
  lamp: { color: new Color(1, 0.62, 0.3), power: 300, angle: 0.95, near: 1 },
  moon: { color: new Color(0.6, 0.78, 1), power: 9500, angle: 0.24, near: 20 },
  tunnel: { color: new Color(1, 0.45, 0.18), power: 26, angle: 1.15, near: 0.3 },
};

export class WindowScenery {
  mode: SceneryMode = 'forest';
  /** Shines through the windows. Only with shadows: without them it would shine through the walls as well. */
  private readonly shine = new SpotLight(0xffffff, 0, 0, 1, 0.35, 2);
  private readonly aim = new Object3D();
  private readonly uniforms = { uTime: { value: 0 }, uSea: { value: 0 }, uTunnel: { value: 0 }, uDawn: { value: 0 } };

  constructor(private readonly scene: Scene, layout: TrainLayout) {
    this.shine.castShadow = true;
    this.shine.shadow.mapSize.set(1024, 1024);
    this.shine.shadow.autoUpdate = false;
    this.shine.shadow.bias = -0.0004;
    this.shine.shadow.normalBias = 0.02;
    this.shine.shadow.radius = 2;
    this.shine.target = this.aim;
    const material = new ShaderMaterial({ vertexShader, fragmentShader, side: DoubleSide, uniforms: this.uniforms });
    const length = layout.bounds.z1 - layout.bounds.z0 + 40;
    const geometry = new PlaneGeometry(length, 9).rotateY(Math.PI / 2);
    for (const side of SIDES) {
      const mesh = new Mesh(geometry, material);
      mesh.position.set(side * 2.6, 1.4, (layout.bounds.z0 + layout.bounds.z1) / 2);
      scene.add(mesh);
    }
  }

  set shining(on: boolean) {
    if (on) this.scene.add(this.shine, this.aim);
    else this.scene.remove(this.shine, this.aim);
  }

  /** `z` is where the player stands; `frame` counts pictures: shadows are not drawn anew for each one. */
  update(time: number, delta: number, z: number, still: boolean, frame: number): void {
    const { uTime, uSea, uTunnel, uDawn } = this.uniforms;
    uTime.value = time;
    const blend = damp(0.9, delta);
    uSea.value = lerp(uSea.value, this.mode === 'sea' ? 1 : 0, blend);
    uTunnel.value = lerp(uTunnel.value, this.mode === 'tunnel' ? 1 : 0, blend);
    uDawn.value = lerp(uDawn.value, this.mode === 'dawn' ? 1 : 0, blend);
    if (this.shine.parent) this.shineIn(time, z, still, frame);
  }

  private shineIn(time: number, z: number, still: boolean, frame: number): void {
    const { shine, aim, uniforms } = this;
    const [sea, tunnel] = [uniforms.uSea.value, uniforms.uTunnel.value];
    const view = tunnel > 0.5 ? 'tunnel' : sea > 0.5 ? 'sea' : 'forest';
    // One view fades into another; its light has gone before the next one comes.
    const settled = smoothstep(0.5, 1, view === 'tunnel' ? tunnel : view === 'sea' ? sea : 1 - Math.max(sea, tunnel));
    const light = outsideLight(view, time, z, still);
    const { color, power, angle, near } = SHINE[light.kind];
    shine.intensity = power * light.level * settled;
    if (shine.intensity <= 0) return;
    shine.color.copy(color);
    shine.angle = angle;
    shine.shadow.camera.near = near;
    shine.position.set(light.x, light.y, light.z);
    aim.position.set(0, 1, z);
    // Lamps rush by; the moon hardly moves.
    if (frame % (light.kind === 'moon' ? 4 : 2) === 0) shine.shadow.needsUpdate = true;
  }
}
