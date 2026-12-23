# Building the characters

`tools/build-characters.mjs` puts every person in the game together and writes `public/models/person_*.glb`. The game does not need the source files, only this tool does.

## 1. Get the sources

All of them are CC0. The tool reads the licence line of each piece and refuses anything else, because a few pieces inside the packs carry other licences.

| Unpack into | Archive |
| --- | --- |
| `core/makehuman-master` | `https://codeload.github.com/makehumancommunity/makehuman/zip/refs/heads/master` |
| `system` | `https://files.makehumancommunity.org/asset_packs/makehuman_system_assets/makehuman_system_assets_cc0.zip` |
| `suits01`, `dress01`, `skirts01`, `shirts01`, `shoes01`, `gloves01`, `bodyparts04` | `https://files.makehumancommunity.org/asset_packs/<name>/<name>_cc0.zip` |

## 2. Build

```sh
MAKEHUMAN_DIR=<folder with the above> node tools/build-characters.mjs            # everybody
MAKEHUMAN_DIR=<folder with the above> node tools/build-characters.mjs woman child # only these
```

One person takes 5 to 20 seconds. Several can be built at once in separate processes.

## Where things are

| File | Does |
| --- | --- |
| `cast.mjs` | Who the nine people are: body, clothes, wounds, hair |
| `human.mjs` | MakeHuman body, morph targets, clothes fitted to the body, bone weights |
| `field.mjs` | Distance to the body, for hair that lies on it and for contact shadows |
| `hair.mjs` | Grows locks of hair and packs them for the game |
| `paint.mjs`, `atlas.mjs` | Skin, eyes, teeth and cloth, painted into one texture per person |
| `clips.mjs` | Skeleton and movements |
| `props.mjs` | The conductor's cap, stitches |

The file holds the locks only. `src/engine/render/hair.ts` splits them into single hairs when the game loads, as many as the device can draw.
