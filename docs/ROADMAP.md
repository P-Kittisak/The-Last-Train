# Roadmap

All ten phases are built.

| Phase | Contents |
| --- | --- |
| 1. Setup and architecture | Workspace, engine/UI split, tests |
| 2. Scene and player | Carriages, doors, collisions, PC and touch controls, menu, settings, 3 languages |
| 3. Train and interactions | Eight carriages, objects to use, spatial sound, changing environment |
| 4. Ghost AI and events | Conductor, Passenger, Faceless Woman, event director, surprise scares |
| 5. Inventory, puzzles, sanity | Six slots, puzzles, hiding, sanity effects |
| 6. Story and chapters | Prologue, five chapters, dialogues, documents, choices, four endings |
| 7. Full UI | Chapter select, saves, collection, achievements, endings, account |
| 8. Backend and saves | NestJS and PostgreSQL, local saves with cloud sync |
| 9. Performance | Quality tiers, detail by distance, compressed models, offline cache |
| 10. Testing and release | Browser tests, Docker images, CI workflow |

## Known limits

- **Not tried on real phones.** They were emulated in Chrome and in WebKit, the engine of Safari. WebKit on Windows has no Web Audio, so sound on an iPhone is untested. The frame rate on a phone is therefore unknown; the low setting is meant for them.
- **Sounds were checked by measurement only** (loudness, length, clipping, loops), not by ear.
- The CI workflow has not run on GitHub yet. Its commands were tried on Windows. It runs only a part of the browser tests, because its machines have no graphics card.
- No password reset and no e-mail confirmation: both need a mail service. A forgotten password means a new account; the saves on the device stay.
- Textures are WebP, not KTX2. They are smaller to download but take more graphics memory. Weak devices load the people at half size instead.
- Physics is a 1.6 MB download (compressed), because Rapier ships its WebAssembly inside the script.
- `npm audit` reports the `effect` package. Only Prisma's command line uses it, not the running server; the fix is Prisma 8, a breaking change.
