# arras.io+ (Desert 2.5D RTX + Tactical HUD Edition)

An enhanced fork of [vvaahhee/arras.io-plus](https://github.com/vvaahhee/arras.io-plus) (`v2.0.10` WASM base) with heavy client features hosted cleanly on GitHub and loaded via a lightweight userscript.

## Features
- **Desert 2.5D Canyon RTX (`WebGL2`)**: World-pinned wind-rippled sand dunes, terracotta sandstone ridges, oasis pools, succulents, drifting cloud shadows, 2.5D extruded sandstone mesa walls with seamless connected joints, 3D metallic tanks & cylindrical barrels, and soaring desert birds with cast ground shadows.
- **Restored Tactical HUD**: Native-speed **Red Dead Ends** highlighted on both the Labyrinth floor and bottom-right minimap (solved from server `"R"` tile grids with dynamic wall fallback), plus **Red Aim Line** and black-outlined white `+` **Crosshair**.
- **FOV Zoom & Removed-Entity Viewer** (P-R-2000 WebSocket ChaCha20 hook for `v1.4` / `v1.3.1` / `arras.io`): Mouse-wheel zoom (`F9` to reset), retained out-of-FOV entities (`keepRemoved`), and white dashed 16:9 Server FOV bounds box when zoomed out.
- **Keep Latest `v2.0.10` Updates**: Includes Spytab Mode, Extrapolation, Notifications HUD, and US East server fixes.

## Hotkeys
| Key | Action |
|---|---|
| `F4` | Toggle Desert 2.5D RTX |
| `F6` | Toggle FOV Wheel Zoom & Ghosts |
| `F7` | Toggle Aim Line & Crosshair |
| `F8` | Toggle Highlight Dead Ends in Red |
| `F9` | Reset FOV Zoom (`1.00x`) |
| `Insert` / `Shift+F4` | Open/Close RTX + HUD Settings Drawer |

## Install
> **Important:** Enable **only** this script (disable the original `arras.io+` loader if you have it installed, otherwise both loaders will race and stick on `Connecting...`). This fork uses an isolated `client-desert-rtx` IndexedDB cache.

1. Install [Tampermonkey](https://www.tampermonkey.net/) or [Violentmonkey](https://violentmonkey.github.io/).
2. Install [arras.io-plus.user.js](https://raw.githubusercontent.com/ObamaRizz/arras.io-plus/main/arras.io-plus.user.js).
3. Open [arras.io/+](https://arras.io/+). Click **`Options >`** (or press `Esc` / `Insert`) and open the **`Desert RTX`** tab under `Presets`.

## Build from Source
```bash
node scripts/build.mjs
```
Source modules live under [src/](src/):
- `src/protocol-fov.js` — ChaCha20 WebSocket packet hook, FOV wheel zoom, removed-entity preservation, and Labyrinth `"R"`/dynamic dead-end solver.
- `src/desert-rtx-gl.js` — WebGL2 `We` shader upgrade and `Ro` multi-pass renderer (desert floor, floor dead-ends, 2.5D mesas, birds, FOV box, aim line, minimap dead-ends).
- `src/mod-ui.js` — Native WebGL2-rendered `Desert >` green-arrow side tab & integrated `Desert RTX` tab inside `Options`, sliders, and hotkeys.
