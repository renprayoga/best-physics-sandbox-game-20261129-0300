# TUMBLEYARD — Physics Sandbox

[![make.fun · best-physics-sandbox-game-20261129-0300](https://make.fun/badge/best-physics-sandbox-game-20261129-0300.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![rank](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/renprayoga/best-physics-sandbox-game-20261129-0300/rank.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![reward](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/renprayoga/best-physics-sandbox-game-20261129-0300/reward.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)

**Entry for [Make the best physics sandbox game](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300) ($100, 50 places paid).**

Build anything from planks, crates, balls, wheels, ropes and springs — then
knock it down with a bomb and watch the chaos score climb. A complete,
original 2D physics sandbox that runs offline in a desktop browser from
static files, with keyboard and mouse controls.

## How to play

Open `game/index.html` (or run `node serve.ts` and open http://localhost:8080),
click anywhere to start, then build:

| Tool | Key | What it does |
| --- | --- | --- |
| Grab | 1 | Drag any part around |
| Plank | 2 | Drag to place a wooden beam |
| Box | 3 | Click to drop a crate |
| Ball | 4 | Click to drop a bouncy ball |
| Wheel | 5 | Click to drop a wheel |
| Rope | 6 | Drag to hang a rope |
| Spring | 7 | Drag to place a spring |
| Pin | 8 | Click a part to anchor it in mid-air |
| Bomb | 9 | Click to detonate — nearby joints snap |
| Erase | 0 | Click a part to remove it |

One-click presets below the yard: **Tower**, **Bridge**, **Domino Run**,
**Car + Ramp** (drive it with **A / D** — jump the ramp!), **Catapult**.
**Space** pauses, **S** is slow-mo, **G** is moon gravity, **C** clears the
yard, **H** shows help. **Challenge (T)** builds a tower and starts a
30-second clock — earn as much chaos as you can before it hits zero.

Beams glow red before they snap — build triangles, not tall single columns.
Hard landings thud. The **Chaos** score counts kinetic energy, snapped
joints and bombs; beat your best.

## How it works

A from-scratch Verlet physics engine (`game/src/physics.js`): points carry
position + previous position, distance constraints hold bodies together
(rod / rope / spring), and collisions run through a spatial hash grid
(circle-vs-circle) plus point-vs-capsule tests against every solid beam, so
crates stack on planks instead of falling through them. Two 1/120 s
substeps per frame, 10 constraint iterations, and breakable joints that snap
past a strain threshold. Resting contact is velocity-stable: the capsule
push removes the into-surface velocity, so a wheel on a ramp sits still
instead of launching itself. Each step also reports its hardest hit, which
the game turns into a thud sound. Rendering is one canvas with a cached
background layer; sound is synthesized WebAudio (no audio files). No
libraries, no network requests — every file the game loads lives under
`game/`.

## Screenshots

Rendered from the game's own code in headless Chrome, deterministic from
`?seed=1` (see `shots.json` for the staging queries):

1. `1-cover.png` — tower + domino run mid-chaos after a bomb
2. `2-collapse.png` — a crate tower mid-collapse
3. `3-vehicle.png` — the car mid-flight off the ramp
4. `4-build.png` — the rope bridge half-built, toolbar visible

## Layout

- `main.ts` — entrypoint: copies `game/` + `screenshots/` to `/output` and
  writes `dossier.json` via `vendor/makefun-game.ts` (kit copy, unchanged)
- `game/index.html` — the page: canvas + toolbar + HUD, all inline CSS
- `game/src/` — `config.js`, `random.js`, `physics.js`, `world.js`,
  `render.js`, `input.js`, `audio.js`, `shots.js`, `main.js`
- `screenshots/` — the four real renders above
- `serve.ts` — tiny static server for local play
- `shots.json` — the staging query for each screenshot

MIT licensed. Original game, art, sounds and name — no existing game's assets.
