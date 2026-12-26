import { Color, FogExp2, Mesh, MeshStandardMaterial, Scene, Vector3, type Group, type InstancedMesh, type WebGLRenderer } from 'three';
import { NOISE, type GhostId } from '../ai/archetypes';
import type { AudioSystem } from '../audio/AudioSystem';
import { createRandom, type Vec3 } from '../core/math';
import type { EventBus } from '../core/EventBus';
import type { GameEvents, GameSettings, Stage } from '../core/types';
import { EventDirector } from '../director/EventDirector';
import type { InputFrame } from '../input/types';
import { InteractionSystem } from '../interaction/InteractionSystem';
import { PhysicsWorld } from '../physics/PhysicsWorld';
import { Compulsion } from '../player/Compulsion';
import { FirstPersonView } from '../player/FirstPersonView';
import { Player } from '../player/Player';
import { disposeScene } from '../render/disposeScene';
import { FloorReflection } from '../render/FloorReflection';
import { installHaze, skipUnlit } from '../render/haze';
import type { QualityProfile } from '../render/quality';
import { HIDE_IDS, PROP_IDS, type CarId, type DocumentId, type HideId, type PromptId, type PropId, type SoundId } from '../story/ids';
import type { GameState } from '../story/state';
import { Story, type StoryEvent } from '../story/Story';
import { buildCarMesh, buildGangwayMesh } from './CarMesh';
import { HangingStraps } from './HangingStraps';
import { Horrors } from './Horrors';
import { CAR, carAt, createTrainLayout, PITCH, staticColliders, type DoorId, type Side } from './layout';
import { ModelLibrary, type PersonName } from './ModelLibrary';
import { Actor, Crowd, CrowdPoses } from './people';
import { HIDE_PLACES, PROP_PLACES } from './places';
import { PLANS, type ModelName } from './plans';
import { SCARE_SOUNDS, Scares } from './Scares';
import { PAPER_TEXT } from './papers';
import { PropViews, type CarLook } from './PropViews';
import { SlidingDoor } from './SlidingDoor';
import { SLEEPER_SEAT, Threats, type Hunted, type Noise } from './Threats';
import { TrainLights } from './TrainLights';
import { createCarMaterials, THEMES } from './trainMaterials';
import { createTrainTextures, loadCanvasFonts, type TrainTextures } from './trainTextures';
import { WindowScenery } from './WindowScenery';

const PEOPLE: readonly PersonName[] = ['conductor', 'salaryman', 'woman', 'oldwoman', 'schoolgirl', 'child', 'faceless', 'sleeper', 'lostchild'];
/** Loose things that may be there one moment and not the next. */
const CLUTTER: ReadonlySet<ModelName> = new Set(['bottles', 'teaset', 'oillamp', 'trashbag', 'wheelchair', 'stool', 'trashcan', 'extinguisher', 'crateSmall']);
const SANITY = {
  /** Per second in darkness without a torch, and gained back in lamplight. */
  dark: 0.55, calm: 0.3, calmLimit: 75, hunted: 1, darkness: 0.1,
} as const;
/** The first paper that is never safe to lower. */
const AMBUSH_PAPER: DocumentId = 'newspaper';
const STEP_LENGTH = 0.74;
const HOLD_BREATH = 6;
/** Seconds: the player's head is turned to the hunter and held there, and it gives them a moment to run. */
const MEETING = { turn: 0.18, hold: 0.8, start: 0.45 } as const;
const GREETING: Readonly<Record<GhostId, SoundId>> = { conductor: 'shriek3', passenger: 'shriek2', faceless: 'shriek4' };

const modelNames = (): ModelName[] => {
  const names = new Set<ModelName>();
  for (const plan of Object.values(PLANS)) for (const f of plan.furniture) if (f.kind === 'model') names.add(f.model);
  for (const { look } of Object.values(PROP_PLACES)) if (look.kind === 'model') names.add(look.model);
  return [...names];
};

const breathe = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

/** The train and everything on it. Turns input into play, and the story's wishes into pictures and sound. */
export class TrainStage implements Stage {
  readonly scene = new Scene();
  readonly ambientOcclusion = true;
  readonly player: Player;
  readonly story: Story;
  private readonly layout = createTrainLayout();
  private readonly view: FirstPersonView;
  private readonly lights: TrainLights;
  private readonly scenery: WindowScenery;
  private readonly straps = new Map<CarId, HangingStraps>();
  private readonly crowds = new Map<CarId, Crowd>();
  private readonly carGroups = new Map<CarId, Group[]>();
  private readonly clutter = new Map<CarId, InstancedMesh[]>();
  private readonly doors: SlidingDoor[] = [];
  private readonly interaction: InteractionSystem;
  private readonly props: PropViews;
  private readonly threats: Threats;
  private readonly horrors: Horrors;
  private readonly scares: Scares;
  private readonly gaze = new Compulsion();
  /** Seconds left of coming face to face with a hunter. */
  private meeting = 0;
  private readonly met = new Vector3();
  /** Seconds until something is there when the paper comes down, or null. */
  private ambush: number | null = null;
  private reading: DocumentId | null = null;
  private readonly director: EventDirector;
  private readonly reflection = new FloorReflection();
  private readonly cleanups: (() => void)[] = [];
  private readonly random: () => number;
  private hiding: HideId | null = null;
  private noise: Noise | null = null;
  private time = 0;
  private walked = 0;
  private stepIndex = 0;
  private drained = 0;
  private heartbeat = 0;
  private lastSanity = -1;
  private reduceMotion = false;
  private frame = 0;
  /** What mirrors the lamps of each carriage, and how strongly it does when they are lit. */
  private readonly shiny: { car: CarId; material: MeshStandardMaterial; strength: number; backlight: number }[] = [];
  private reported = '';
  private loops = 0;

  static async load(renderer: WebGLRenderer, events: EventBus<GameEvents>, audio: AudioSystem, state: GameState, quality: QualityProfile, onProgress: (e: GameEvents['progress']) => void): Promise<TrainStage> {
    onProgress({ step: 'fonts', ratio: 0 });
    const parts = { fonts: 0, physics: 0, textures: 0, models: 0 };
    const report = (step: 'fonts' | 'physics' | 'textures' | 'models', ratio: number): void => {
      parts[step] = ratio;
      onProgress({ step, ratio: parts.fonts * 0.05 + parts.physics * 0.1 + parts.textures * 0.3 + parts.models * 0.35 });
    };
    const [, physics, textures, library] = await Promise.all([
      loadCanvasFonts(PAPER_TEXT).then(() => report('fonts', 1)),
      PhysicsWorld.create().then((p) => (report('physics', 1), p)),
      createTrainTextures(quality.textureSize, (r) => report('textures', r)),
      ModelLibrary.load(modelNames(), PEOPLE, quality.strands, quality.textureSize, (r) => report('models', r)),
    ]);
    onProgress({ step: 'train', ratio: 0.82 });
    await breathe();
    return new TrainStage(renderer, physics, textures, library, events, audio, state, quality);
  }

  private constructor(
    renderer: WebGLRenderer,
    private readonly physics: PhysicsWorld,
    textures: TrainTextures,
    library: ModelLibrary,
    private readonly events: EventBus<GameEvents>,
    private readonly audio: AudioSystem,
    state: GameState,
    quality: QualityProfile,
  ) {
    const { scene, layout } = this;
    this.random = createRandom(state.seed);
    this.story = new Story(state, (event) => this.onStory(event));
    scene.background = new Color(0x020203);
    scene.fog = new FogExp2(0x050203, 0.045);
    installHaze();
    skipUnlit();
    for (const box of staticColliders(layout)) physics.addStaticBox(box);

    const looks = this.buildCars(renderer, textures, library, quality);
    this.interaction = new InteractionSystem((prompt) => this.events.emit('prompt', prompt));
    this.buildDoors(looks);
    this.props = new PropViews(scene, layout, looks, library);
    this.buildTargets();
    this.scenery = new WindowScenery(scene, layout);
    this.lights = new TrainLights(scene, layout);
    this.gatherShiny(looks);

    const spawn = this.worldPlace(state.place.car, state.place.x, state.place.z);
    this.player = new Player(physics.addCharacter(spawn), () => this.story.notice('player.noHeadroom'));
    this.player.yaw = state.place.yaw;
    this.view = new FirstPersonView(scene, physics);

    const env = looks.get('passengerB')!.envMap;
    const actor = (name: PersonName, shadow = false): Actor => {
      const made = new Actor(library.people.get(name)!, env, shadow);
      this.scene.add(made.root);
      return made;
    };
    const door = (id: DoorId): SlidingDoor => this.doors.find((d) => d.spec.id === id)!;
    this.threats = new Threats(
      layout, this.story, physics,
      { conductor: actor('conductor'), passenger: actor('sleeper'), faceless: actor('faceless') },
      audio,
      { locked: (id) => id === 'lastCar.rear' || id === 'passengerA.front', passable: (id) => door(id).motion.passable, openDoor: (id) => door(id).open() },
      this.random,
      {
        caught: (ghost) => this.onCaught(ghost), met: (ghost) => this.onMet(ghost),
        addressed: (ghost) => this.gaze.to(this.threats.actor(ghost).faceAt(this.met), 0.45, 0.2),
      },
    );
    const [woman, child] = [actor('sleeper'), actor('lostchild')];
    this.scares = new Scares({
      layout, lights: this.lights, audio, gaze: this.gaze, cast: [woman, child, actor('faceless')],
      room: (direction, limit) => physics.distance(this.view.camera.position, direction, limit), safe: () => !this.threats.hunted,
      shake: (amount) => this.jolt(amount), drain: (amount) => this.story.calm(-amount),
    }, this.random);
    this.horrors = new Horrors({
      layout, lights: this.lights, crowds: this.crowds, straps: this.straps, doors: this.doors, clutter: this.clutter, audio,
      face: woman, figure: child, scares: this.scares, gaze: this.gaze, safe: () => !this.threats.hunted,
      surprise: (id) => {
        if (this.threats.hunted) return;
        this.director.note(id);
        this.horrors.play(id);
      },
      shake: (amount) => this.view.shake(amount), noise: (at, radius) => this.makeNoise(at, radius),
      drain: (amount) => this.story.calm(-amount), wakeSleeper: () => this.threats.wakeSleeper({ x: this.player.feet.x, z: this.player.feet.z }),
    }, this.random);
    this.director = new EventDirector(this.random, (id) => this.horrors.play(id));

    // Fetched on demand, the first scream would come after the face.
    audio.preload(SCARE_SOUNDS);

    // Rapier only sees new colliders after a step.
    physics.step();
    scene.updateMatrixWorld(true);
    this.arrange();
    this.update(0, 1);
  }

  get camera() {
    return this.view.camera;
  }

  /** 0..1, for the picture and the sound. */
  get mind(): number {
    return this.story.state.sanity / 100;
  }

  get hidden(): boolean {
    return this.hiding !== null;
  }

  /** The player can do nothing but look. */
  private get gripped(): boolean {
    return this.scares.busy || this.gaze.active;
  }

  /** A copy that can be stored: the story's state plus where the player stands right now. */
  snapshot(): GameState {
    const { feet, yaw } = this.player;
    const car = carAt(this.layout, feet.z);
    const place = { car: car.id, x: feet.x, z: feet.z - car.z, yaw };
    return structuredClone({ ...this.story.state, place });
  }

  handleInput(input: InputFrame): void {
    if (this.gripped) {
      const look = this.gaze.active ? { lookX: 0, lookY: 0 } : {};
      this.player.handleInput({ ...input, ...look, moveX: 0, moveY: 0, sprint: false, pressed: new Set() });
      return;
    }
    if (this.hiding) {
      this.player.handleInput({ ...input, moveX: 0, moveY: 0, sprint: false, pressed: new Set() });
      if (input.pressed.has('interact') || Math.hypot(input.moveX, input.moveY) > 0.5) this.leaveHiding();
    } else {
      const torch = this.player.state.flashlight;
      this.player.handleInput(input);
      if (torch !== this.player.state.flashlight) this.audio.play('switch', undefined, 0.5);
      if (input.pressed.has('interact')) this.interaction.interact();
    }
    if (input.pressed.has('inventory')) this.story.openInventory();
    const { crouching, sprinting, flashlight } = this.player.state;
    const key = `${crouching}${sprinting}${flashlight}${this.hiding}`;
    if (key === this.reported) return;
    this.reported = key;
    this.events.emit('player', { crouching, sprinting, flashlight, hidden: this.hidden });
  }

  fixedUpdate(step: number, input: InputFrame): void {
    if (this.story.over || this.threats.seizing) return;
    this.story.begin();
    if (this.ambush !== null && (this.ambush -= step) <= 0) {
      this.ambush = null;
      this.horrors.play('inFace');
    }
    for (const door of this.doors) door.fixedUpdate(step, this.player.feet);
    if (!this.hiding) this.player.fixedUpdate(step, this.gripped ? { ...input, moveX: 0, moveY: 0 } : input);
    this.physics.step();
    this.story.state.playSeconds += step;
    this.trackPlace();
    this.footsteps();
    const hunted = this.hunted();
    if (this.meeting > 0) {
      this.meeting -= step;
      if (this.meeting <= MEETING.start && !this.scares.busy) this.lights.glare = null;
    } else {
      this.threats.update(step, hunted, this.noise);
      this.noise = null;
      this.feel(step, hunted);
    }
    if (this.story.over || this.story.modal) return;
    this.director.update(step, {
      car: this.story.state.place.car, sanity: this.story.state.sanity, hunted: this.threats.hunted,
      nearest: this.threats.nearest(this.player.feet), torch: hunted.torch, still: this.hidden || this.player.speed < 0.1, hidden: this.hidden,
    });
  }

  update(delta: number, alpha: number): void {
    this.time += delta;
    const { camera } = this.view;
    this.view.unrest = Math.max(0, 1 - this.mind / 0.6);
    this.gaze.update(delta, this.player, camera.position);
    this.view.staring = this.gaze.staring;
    this.view.update(this.player, this.time, delta, alpha);
    if (this.hiding) this.events.emit('prompt', 'leaveHiding');
    else this.interaction.update(camera.position, this.view.direction);
    for (const door of this.doors) door.update();
    this.showCars(camera.position.z);
    for (const [id, straps] of this.straps) if (this.isShown(id)) straps.update(this.time);
    for (const [id, crowd] of this.crowds) if (this.isShown(id)) crowd.update(camera.position, delta);
    this.frame++;
    this.scenery.update(this.time, delta, camera.position.z, this.reduceMotion, this.frame);
    this.lights.update(this.time, delta, camera.position.z, !this.reduceMotion, this.frame);
    this.dimReflections();
    this.props.update(delta, this.time, camera.position, (id) => this.story.visible(id), (id) => this.story.prompt(id) !== null);
    this.threats.render(delta, camera);
    this.horrors.update(delta, camera, this.story.state.place.car);
    // Nothing jumps out while the player is reading or choosing.
    if (!this.story.modal) this.scares.update(delta, camera);
    this.sound(delta);
  }

  *tour(): Iterable<void> {
    for (const car of this.layout.cars) {
      const { camera } = this.view;
      camera.position.set(0, 1.6, car.z + CAR.length / 2 - 0.6);
      camera.rotation.set(0, 0, 0);
      camera.updateMatrixWorld(true);
      yield;
    }
  }

  beforeRender(renderer: WebGLRenderer): void {
    this.reflection.render(renderer, this.scene, this.view.camera);
  }

  resize(aspect: number): void {
    this.view.resize(aspect);
  }

  applySettings(settings: GameSettings, quality: QualityProfile): void {
    this.reduceMotion = this.gaze.instant = settings.reduceMotion;
    this.view.configure(settings.fov, quality.shadows, settings.reduceMotion);
    this.lights.configure(quality.lampLights, quality.shadows);
    this.scenery.shining = quality.shadows;
    this.reflection.enabled = quality.reflections;
  }

  dispose(): void {
    this.audio.silence();
    for (const cleanup of this.cleanups) cleanup();
    this.reflection.dispose();
    // Hidden groups are still part of the scene, so everything is reached.
    disposeScene(this.scene);
    this.physics.dispose();
  }

  // ------------------------------------------------------------ building

  private buildCars(renderer: WebGLRenderer, textures: TrainTextures, library: ModelLibrary, quality: QualityProfile): Map<CarId, CarLook> {
    const { scene, layout } = this;
    const poses = new CrowdPoses(library, quality.tier === 'high' ? 'near' : 'far');
    const looks = new Map<CarId, CarLook>();
    layout.cars.forEach((car, i) => {
      const { materials, envMap, dispose } = createCarMaterials(renderer, textures, THEMES[car.id]);
      this.cleanups.push(dispose);
      looks.set(car.id, { materials, envMap });
      this.reflection.patch(materials.floor);
      const shell = buildCarMesh(materials, car.plan, i * 2);
      const floor = shell.getObjectByName('floor');
      if (floor) this.reflection.addFloor(floor);
      const models = library.furnish(car.plan, envMap);
      const groups = [shell, models];
      for (const group of groups) {
        group.position.z = car.z;
        scene.add(group);
      }
      this.clutter.set(car.id, models.children.filter((m) => CLUTTER.has(m.name as ModelName)) as InstancedMesh[]);
      if (car.plan.straps) this.straps.set(car.id, new HangingStraps(shell, materials.strap, 0, 7 + i));
      if (car.plan.crowd.count > 0) {
        const crowd = new Crowd(car.plan, car.z, poses, takenSeats(car.id), 40 + i);
        this.crowds.set(car.id, crowd);
        groups.push(crowd.group);
        scene.add(crowd.group);
      }
      this.carGroups.set(car.id, groups);
    });
    layout.gangways.forEach((z, i) => {
      const passage = buildGangwayMesh(looks.get(layout.cars[i]!.id)!.materials);
      passage.position.z = z;
      scene.add(passage);
    });
    return looks;
  }

  private gatherShiny(looks: ReadonlyMap<CarId, CarLook>): void {
    for (const [car, { envMap }] of looks) {
      const found = new Set<MeshStandardMaterial>();
      for (const group of this.carGroups.get(car) ?? []) group.traverse((o) => {
        if (o instanceof Mesh && o.material instanceof MeshStandardMaterial && o.material.envMap === envMap) found.add(o.material);
      });
      for (const material of found) this.shiny.push({ car, material, strength: material.envMapIntensity, backlight: material.emissiveMap ? material.emissiveIntensity : 0 });
    }
  }

  /** Lamps that are out leave no reflections behind, and the advertisements lose their light with them. */
  private dimReflections(): void {
    for (const { car, material, strength, backlight } of this.shiny) {
      const glow = this.lights.glowOf(car);
      material.envMapIntensity = strength * (0.15 + 0.85 * glow);
      if (backlight > 0) material.emissiveIntensity = backlight * (0.12 + 0.88 * glow);
    }
  }

  private buildDoors(looks: ReadonlyMap<CarId, CarLook>): void {
    for (const spec of this.layout.doors) {
      const door = new SlidingDoor(spec, this.physics, {
        locked: (id) => this.story.doorLocked(id),
        tryOpen: (id) => {
          const opens = this.tryDoor(id);
          if (opens) this.lurk(id);
          return opens;
        },
        moved: (moved, opening) => {
          this.audio.play(opening ? 'door_open' : 'door_close', { x: 0, y: 1, z: moved.spec.z });
          this.makeNoise({ x: 0, z: moved.spec.z }, NOISE.door);
        },
      });
      door.attachView(this.scene, looks.get(spec.car)!.materials);
      this.interaction.add(door);
      this.doors.push(door);
    }
  }

  private buildTargets(): void {
    const { story } = this;
    for (const id of PROP_IDS) {
      const { car, at, half } = PROP_PLACES[id];
      this.interaction.add({
        target: { center: this.worldPlace(car, at[0], at[2], at[1]), half: { x: half[0], y: half[1], z: half[2] } },
        get prompt() { return story.prompt(id); },
        interact: () => story.use(id),
      });
    }
    for (const id of HIDE_IDS) {
      const { car, at, half } = HIDE_PLACES[id];
      this.interaction.add({
        target: { center: this.worldPlace(car, at[0], at[2], at[1]), half: { x: half[0], y: half[1], z: half[2] } },
        prompt: 'hide' satisfies PromptId,
        interact: () => this.hide(id),
      });
    }
  }

  private worldPlace(car: CarId, x: number, z: number, y = 0.02): Vec3 {
    return { x, y, z: this.layout.cars.find((c) => c.id === car)!.z + z };
  }

  // ------------------------------------------------------------ play

  private onStory(event: StoryEvent): void {
    this.events.emit('story', event);
    switch (event.type) {
      case 'modal':
        if (event.modal?.kind === 'document') this.reading = event.modal.isNew ? event.modal.id : null;
        else if (!event.modal && this.reading) {
          this.lowerPaper(this.reading);
          this.reading = null;
        }
        break;
      case 'state':
        this.arrange();
        break;
      case 'sound':
        this.audio.play(event.id, event.prop ? this.props.object(event.prop)?.position ?? this.propSpot(event.prop) : undefined);
        break;
      case 'horror':
        this.director.note(event.id);
        this.horrors.play(event.id);
        if (event.id === 'phoneRing') this.makeNoise(this.player.feet, NOISE.alarm);
        break;
      case 'chapter':
        this.arrange();
        break;
    }
  }

  private propSpot(id: PropId): Vec3 {
    const { car, at } = PROP_PLACES[id];
    return this.worldPlace(car, at[0], at[2], at[1]);
  }

  /** Lets the world follow the story: who walks the train, what passes the windows, how red the lamps are. */
  private arrange(): void {
    // The story may speak while the stage is still being built.
    if (!this.horrors) return;
    this.threats.arrange();
    const { story } = this;
    const { chapter, place } = story.state;
    const hunt = story.has('crewKeyTaken');
    this.scenery.mode = chapter === 'ch5' || (chapter === 'finale' && place.car !== 'cab') ? 'tunnel' : chapter === 'ch4' ? 'sea' : 'forest';
    this.lights.danger = hunt && chapter === 'ch5' ? 1 : 0;
  }

  private trackPlace(): void {
    const { state } = this.story;
    const { feet } = this.player;
    const car = carAt(this.layout, feet.z);
    state.place.x = feet.x;
    state.place.z = feet.z - car.z;
    state.place.yaw = this.player.yaw;
    if (car.id === state.place.car || Math.abs(feet.z - car.z) > CAR.length / 2 - 0.4) return;
    // The carriage left behind rearranges itself.
    this.crowds.get(state.place.car)?.shuffle();
    this.story.enterCar(car.id);
  }

  private tryDoor(id: DoorId): boolean {
    if (!this.story.tryDoor(id)) return false;
    const { story } = this;
    const looping = id === 'passengerA.rear' && story.state.chapter === 'ch5' && story.has('crewKeyTaken') && !story.has('loopBroken');
    if (!looping) return true;
    if (!this.player.state.flashlight) {
      story.set('loopBroken');
      story.say('ren', 'ren.loopBroken');
      return true;
    }
    // Same passage, one carriage back. The door that opens is not the door that was pulled.
    const { feet } = this.player;
    this.player.teleport({ x: feet.x, y: feet.y, z: feet.z + PITCH });
    this.door('dining.front').close();
    this.door('passengerB.rear').open();
    this.door('passengerB.front').close();
    this.crowds.get('passengerB')?.shuffle(1);
    if (this.loops++ === 0) story.say('ren', 'ren.loop');
    story.notice('loop');
    story.calm(-4);
    return false;
  }

  private door(id: DoorId): SlidingDoor {
    return this.doors.find((d) => d.spec.id === id)!;
  }

  private hide(id: HideId): void {
    if (this.threats.watching(this.hunted())) return this.story.notice('hide.occupied');
    this.hiding = id;
    const { car, eye, yaw } = HIDE_PLACES[id];
    this.view.perch = this.worldPlace(car, eye[0], eye[2], eye[1]);
    this.player.yaw = yaw;
    this.player.pitch = 0;
    this.player.state.flashlight = false;
    this.audio.play('cloth');
    this.heartbeat = HOLD_BREATH;
  }

  private leaveHiding(): void {
    this.hiding = null;
    this.view.perch = null;
    this.audio.play('cloth');
    this.events.emit('prompt', null);
  }

  /** Reading takes the eyes off the carriage. Sometimes that is a mistake. */
  private lowerPaper(id: DocumentId): void {
    if (id !== AMBUSH_PAPER && !this.director.ambush({ hunted: this.threats.hunted })) return;
    if (id === AMBUSH_PAPER) this.director.note('inFace');
    this.ambush = 0.25 + this.random() * 0.9;
  }

  /** Every door is an opportunity. */
  private lurk(id: DoorId): void {
    if (this.story.state.chapter !== 'finale' && this.director.ambush({ hunted: this.threats.hunted }, 'doorway')) this.scares.doorway(this.view.camera, this.door(id).spec.z);
  }

  /** Eye to eye with something that hunts. Everything stands still for as long as the player cannot move. */
  private onMet(ghost: GhostId): void {
    if (this.scares.busy || this.threats.seizing) return;
    this.meeting = MEETING.turn + MEETING.hold + MEETING.start;
    this.threats.halt();
    this.gaze.to(this.threats.actor(ghost).faceAt(this.met), MEETING.turn, MEETING.hold, 1);
    // Whatever the lamps do, the face is seen.
    const { x, y, z } = this.met;
    const eye = this.view.camera.position;
    const near = 0.75 / Math.hypot(eye.x - x, eye.z - z);
    this.lights.glare = { at: new Vector3(x + (eye.x - x) * near, y - 0.25, z + (eye.z - z) * near), power: 1.1 };
    this.audio.startle(GREETING[ghost]);
    this.jolt(1.8);
  }

  private jolt(amount: number): void {
    this.view.shake(amount);
    // Felt in the hands, on phones that can.
    if (amount > 1 && !this.reduceMotion) navigator.vibrate?.([Math.round(amount * 60), 40, Math.round(amount * 90)]);
  }

  private onCaught(ghost: GhostId): void {
    if (this.threats.seizing) return;
    this.threats.seizing = ghost;
    this.audio.play('scream', undefined, 0.6);
    this.scares.seize(this.threats.actor(ghost), this.view.camera, () => {
      this.threats.seizing = null;
      this.wakeUp();
    });
  }

  private wakeUp(): void {
    this.lights.blackout(1.8);
    const { car } = this.story.state.place;
    const nearest = this.threats.nearest(this.player.feet);
    this.story.caught();
    if (this.story.over) return;
    // Wakes at the end of the carriage away from whatever it was.
    const z = this.player.feet.z - this.layout.cars.find((c) => c.id === car)!.z;
    const end: Side = z > 0 || nearest > 5 ? -1 : 1;
    this.player.teleport(this.worldPlace(car, 0, end * 8.1), end < 0 ? Math.PI : 0);
  }

  private makeNoise(at: { x: number; z: number }, radius: number): void {
    if (!this.noise || radius > this.noise.radius) this.noise = { x: at.x, z: at.z, radius };
  }

  private footsteps(): void {
    if (this.player.distance - this.walked < STEP_LENGTH) return;
    this.walked = this.player.distance;
    const { crouching, sprinting } = this.player.state;
    this.stepIndex = (this.stepIndex + 1 + Math.floor(Math.random() * 2)) % 4;
    this.audio.play(`step${(this.stepIndex + 1) as 1 | 2 | 3 | 4}`, undefined, crouching ? 0.25 : sprinting ? 1.5 : 0.8);
    this.makeNoise(this.player.feet, crouching ? NOISE.crouch : sprinting ? NOISE.sprint : NOISE.walk);
  }

  private hunted(): Hunted {
    const { crouching, flashlight } = this.player.state;
    return {
      feet: this.player.feet, eye: this.view.camera.position as Vector3, direction: this.view.direction,
      speed: this.hiding ? 0 : this.player.speed, crouching, torch: flashlight, hidden: this.hidden,
    };
  }

  /** What fear, darkness and lamplight do to the mind. Handed to the story twice a second. */
  private feel(step: number, player: Hunted): void {
    const { state } = this.story;
    let change = -this.threats.dread(player);
    if (this.threats.hunted && !player.hidden) change -= SANITY.hunted;
    const light = this.lights.brightnessAt(player.feet.z);
    if (light < SANITY.darkness && !player.torch && !player.hidden) change -= SANITY.dark;
    else if (change === 0 && light > 0.25 && state.sanity < SANITY.calmLimit) change += SANITY.calm;
    this.drained += change * step;
    if (Math.abs(this.drained) > 0.5) {
      this.story.calm(this.drained);
      this.drained = 0;
    }
    const shown = Math.round(state.sanity);
    if (shown !== this.lastSanity) {
      this.lastSanity = shown;
      this.events.emit('sanity', shown);
    }
  }

  private sound(delta: number): void {
    const { camera } = this.view;
    const { place, chapter } = this.story.state;
    const tunnel = this.scenery.mode === 'tunnel';
    const passage = Math.abs(place.z) > CAR.length / 2 ? 1.6 : 1;
    this.audio.loop('train', (tunnel ? 0.35 : 0.5) * passage);
    this.audio.loop('tunnel', tunnel ? 0.55 : 0);
    this.audio.loop('drone', Math.min(0.75, 0.14 + this.director.tension * 0.5 + (chapter === 'finale' ? 0.15 : 0)));
    this.audio.loop('whispers', Math.max(this.horrors.whisper * 0.8, this.mind < 0.45 ? (0.45 - this.mind) * 1.3 : 0));
    this.audio.update(delta, camera.position, this.player.yaw, this.mind);
    // The heart speeds up when hunted, hidden, or breaking.
    const beat = this.threats.hunted ? 0.52 : this.heartbeat > 0 ? 0.7 : this.mind < 0.4 ? 0.95 : 0;
    this.heartbeat = Math.max(0, this.heartbeat - delta);
    if (beat === 0) return;
    this.sinceBeat += delta;
    if (this.sinceBeat < beat) return;
    this.sinceBeat = 0;
    this.audio.play('heartbeat', undefined, this.threats.hunted ? 0.9 : 0.5);
  }
  private sinceBeat = 0;

  // ------------------------------------------------------------ what is drawn

  private readonly shown = new Set<CarId>();

  private isShown(id: CarId): boolean {
    return this.shown.has(id);
  }

  /** Neighbours are always drawn; carriages further off only through a line of open doors. */
  private showCars(z: number): void {
    const { cars } = this.layout;
    const here = cars.indexOf(carAt(this.layout, z));
    this.shown.clear();
    for (const direction of [-1, 1]) {
      for (let i = here; i >= 0 && i < cars.length; i += direction) {
        this.shown.add(cars[i]!.id);
        if (i !== here && !this.passageOpen(i, i + direction)) break;
      }
    }
    for (const [id, groups] of this.carGroups) for (const group of groups) group.visible = this.shown.has(id);
  }

  private passageOpen(a: number, b: number): boolean {
    const { cars } = this.layout;
    const [back, front] = [cars[Math.min(a, b)], cars[Math.max(a, b)]];
    return Boolean(back && front) && !this.isClosed(`${back!.id}.front`) && !this.isClosed(`${front!.id}.rear`);
  }

  private isClosed(id: DoorId): boolean {
    return this.door(id).motion.state === 'closed';
  }
}

/** Seats that people with a part to play need for themselves. */
function takenSeats(car: CarId): { side: Side; z: number }[] {
  const places = [...PROP_IDS.map((id) => PROP_PLACES[id]), ...HIDE_IDS.map((id) => HIDE_PLACES[id])];
  const taken = places.filter((p) => p.car === car && Math.abs(p.at[0]) > 0.8 && p.at[1] < 1).map((p) => ({ side: Math.sign(p.at[0]) as Side, z: p.at[2] }));
  return car === 'passengerB' ? [...taken, { ...SLEEPER_SEAT }] : taken;
}
