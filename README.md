# THE LAST TRAIN 終電

A first-person 3D horror game that runs in the browser, on PC and phones. You are Ren Takahashi, looking for your younger sister on a midnight train that is on no timetable. Prologue, five chapters, eight carriages, four endings. In Thai, English and Japanese.

It contains sudden frightening images, blood and flashing lights. The game also turns your view towards what frightens you, and the scares are loud. Flashing and camera sway can be turned off in the settings, and the view then cuts instead of swinging; the scares stay. Turn the volume down first if you wear headphones.

## Play

On Windows: run `npm install` and `npm run build` once, then double-click `start.cmd`. It opens <http://localhost:4189/>. Close the black window when you are done.

| Key | Action |
| --- | --- |
| `W` `A` `S` `D` or arrows | Move |
| Mouse | Look |
| `Shift` | Sprint |
| `C` | Crouch |
| `E` | Interact, hide, open doors |
| `F` | Torch |
| `Tab` or `I` | Bag |
| `Esc` or `P` | Pause |

On a phone, the left thumb moves, dragging on the right looks around, and buttons cover the rest. Portrait and landscape both work.

The first visit offers a one-minute trailer. It can be skipped, and watched again from the menu.

The game saves by itself and has three slots of its own. Once it has loaded, it also plays without a network, and it can be installed from the browser's menu.

It can be played at <https://p-kittisak.github.io/The-Last-Train/>. Saves stay on the device there.

## Run it with accounts

Accounts carry saves between devices. They need the server in `apps/api`; without it the game works the same and saves on the device only.

**With Docker** (game, server and database on one machine):

```
npm run secrets
docker compose up -d --build
```

Open <http://localhost:8080/>. `npm run secrets` writes `.env` once; keep that file, it holds the database password. The saves live in the Docker volume `last-train_db`.

**Without Docker**, for development. Start each in its own window:

```
npm run dev:api
VITE_API_URL=http://localhost:3000 npm run dev
```

The first brings its own PostgreSQL and keeps its data in `apps/api/.data`. In PowerShell, write `$env:VITE_API_URL='http://localhost:3000'; npm run dev`.

[Deployment](docs/DEPLOYMENT.md) covers putting it online.

## Develop

Needs Node 20 or newer.

| Command | What it does |
| --- | --- |
| `npm run dev` | Game on port 5189, reloads on change |
| `npm run build` | Checks types and builds into `apps/web/dist` |
| `npm test` | Unit and integration tests. The server's run on a real PostgreSQL that they start themselves |
| `npm run typecheck` | TypeScript check of both parts |
| `npm run e2e` | Plays every chapter and ending in Chrome, and checks every screen in 3 languages and 3 shapes |
| `npm run e2e:safari -w @last-train/web` | The same tests in Safari's engine. Run `npx playwright install webkit` in `apps/web` first |
| `npm run e2e:built` | Tests the finished build: offline play, accounts. Run `npm run build:api` first |

To try it on a phone in the same Wi-Fi, run `npm run preview -- -- --host` and open the "Network" address it prints. Offline play and installing need HTTPS, so they do not work that way.

[Architecture](docs/ARCHITECTURE.md) explains how the code is organised, [the roadmap](docs/ROADMAP.md) what is done and what is not. Everything downloaded is listed with its licence: [models](apps/web/public/models/CREDITS.md), [sounds](apps/web/public/sounds/CREDITS.md), [textures](apps/web/public/textures/CREDITS.md).
