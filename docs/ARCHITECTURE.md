# Architecture

## Layers

```
apps/web/src/ui        Vue screens, HUD, touch buttons, Pinia stores, translations
        │  calls methods on Game, listens to GameEvents
        ▼
apps/web/src/engine    plain TypeScript; never imports Vue (a test enforces this)
  core/                Game (composition root), Stage interface, fixed-step loop, event bus
  config/              all tunable numbers
  input/               desktop and touch sources merged into one InputFrame
  physics/             the only code that touches Rapier
  player/              movement rules (Player), camera + torch (FirstPersonView), forced looks (Compulsion)
  interaction/         what is under the crosshair
  render/              renderer, quality tiers, adaptive resolution, floor reflection, film look
  world/               train layout, carriages, doors, lamps, people, scares, scenery
  story/               state, rules and content: chapters, dialogues, documents, puzzles, endings
  ai/                  ghost minds: eight states, senses, paths through the train
  director/            decides when something small should happen
  audio/               spatial sound and the changing ambience
  title/               title screen scene

apps/web/src/save      save format, versions, storage on the device, sync with the server
apps/web/src/offline   registers the service worker that build/offline.ts writes
apps/web/tools         made the textures, models, people and sounds; not part of the game

apps/api               NestJS server; one folder per module, zod checks every request
  prisma/              tables and migrations
```

The engine sends ids such as `door.open`, never text. The UI owns the wording, and a missing translation is a compile error.

## One frame

1. `InputManager.sample()` merges every device into one `InputFrame`.
2. `stage.handleInput()` applies look and button presses once.
3. `FixedStep` runs `stage.fixedUpdate()` at 60 Hz: doors, player, physics.
4. `stage.update()` blends between the last two steps, so motion is smooth on any display.
5. `RenderPipeline` draws and records frame time; `AdaptiveResolution` lowers sharpness only when it helps.

While paused nothing is drawn unless the window or a setting changes.

## Decisions

| Decision | Reason |
| --- | --- |
| `world/layout.ts` produces both meshes and colliders | They cannot drift apart. |
| A door's collider is either shut or fully aside, while its picture slides | A sliding collider dragged players who leaned on it. |
| Shadows of the lamp and the moon are redrawn every 4th frame, those of passing lamps every 2nd, never both at once | Nobody sees the difference, and two more shadowed lights cost less than one extra pass. |
| A fixed pool of 2 to 5 point lights follows the player | Cost does not grow with the train, and shaders never recompile during play. |
| Surfaces are baked offline by `apps/web/tools/bake-textures.mjs` | No generation work on phones while loading. |
| three.js is pinned to 0.187.0 | 0.188 removed `GTAOPass`, which draws the contact shadows. |
| Vite 5 and Vitest 2 | The newest versions do not support Node 21. |
| Rapier loads on demand | The title screen appears without waiting for 1.6 MB of physics. |

## Saves

The device is always written first, so the game never waits for the network. With an account, `save/sync.ts` sends what changed and takes what is newer: for each slot the latest save wins, while chapters, documents, endings and achievements are added together. Without a connection it tries again when the browser reports one. Both sides check a save before accepting it.

Passwords are hashed with scrypt. Access tokens live for minutes; refresh tokens are stored as hashes and replaced at every use. Tabs of one browser take turns renewing, and a used token that turns up again later ends its session.

## Offline

The build puts a hash of each file's content into its address. The service worker may therefore keep files for ever, and drops those that a new version no longer uses. Only the page itself is asked for again each time.

## Trailer

`public/video/trailer.mp4` was filmed in the game itself and holds no words; `ui/trailer.ts` lists them with their times, and `TrailerScreen.vue` lays them over the picture in the player's language. It waits for a press, because browsers allow sound only after one. While it is on, `Game.covered` stops the drawing behind it. The service worker leaves it alone: 58 seconds of film are not worth keeping on every device, so it needs a connection.

A new cut must not flash more than three times a second (WCAG 2.3.1), and its times belong in `ui/trailer.ts`.

## Scares

`director/EventDirector.ts` decides when, `world/Scares.ts` how. Both roll dice: the wait between two surprises has no rhythm, and each kind varies in direction, delay, voice and face. Some come to nothing, some are followed by a second one.

A face appears at a place in the carriage, not on the lens. `player/Compulsion.ts` then turns the player's head to it, and the player can neither look away nor walk until it lets go. The same happens when a ghost that hunts comes into view; it stands still for as long as the player cannot move, and a moment longer.

`AudioSystem.startle()` clears the way for the scream: the other sounds drop, the filter of a failing mind opens, and a limiter keeps the sum from clipping. The sounds are fetched while the train loads, so the first one is on time.

## Hair

A person's model stores locks, not hairs. `render/hair.ts` splits each lock into single strands while loading, draws them at least one pixel wide, and lights them along the strand. Tiers differ in strands per lock. From afar, flat locks are enough.

## Light

`TrainLights` moves a fixed pool of point lights to the nearest lamps. The nearest one also gets a downward spotlight with shadows, which fades out halfway to the next lamp, so shadows never jump. Light bounced off the walls, reflections on metal and the lit advertisements follow the lamps of their carriage: a blackout is dark everywhere.

`world/outside.ts` says where the track lamps, the moon and the tunnel lamps are. `WindowScenery` paints them and shines one shadowed light through the windows from the same place. With reduced motion nothing sweeps by; tunnel lamps pass 1.4 times a second, below the 3 flashes a second that can trigger seizures.

`render/haze.ts` adds lamp light scattered by the air to every lit material. It is a formula per light, not an extra pass, so phones have it too.

## Quality tiers

| | Low | Medium | High |
| --- | --- | --- | --- |
| Max pixel ratio | 1 | 1.5 | 2 |
| Real lamp lights | 2 | 3 | 5 |
| Floor reflection | no | yes | yes |
| Strands per lock of hair | 3 | 4 | 14 |
| Textures of people | half size | half size | full size |
| Torch and lamp shadows, light through the windows, contact shadows, bloom, film look | no | no | yes |

`auto` picks a tier from the input type, GPU name, CPU cores and memory (`render/quality.ts`).

## Adding things

- **Carriage:** add its id to `CAR_IDS` in `story/ids.ts`; the compiler then asks for its look in `THEMES` and the rest.
- **Something to use:** implement `Interactable` and pass it to `InteractionSystem.add()`.
- **Document, dialogue or puzzle:** add it under `story/content`, with its id in `story/ids.ts`.
- **Text:** add the key to `ui/i18n/messages.ts`; the compiler lists the missing languages.
