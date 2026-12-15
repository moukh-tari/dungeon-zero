# Dungeon Zero

A small top-down roguelike that runs in the browser. You start in a cell on a dark, freshly generated dungeon floor. Somewhere out there is an iron key. It opens the vault, and the vault holds the portal out. A run takes three to six minutes, and when you die you go straight into a new dungeon.

![Gameplay: the hero fights a cave bat by torchlight](docs/screenshots/gameplay.gif)

## Why it exists

This is a portfolio project, and the point is depth rather than size. Plenty of game demos are a character walking around a tilemap. Dungeon Zero is one level built all the way: procedural layout with rules that are proven by tests, enemies driven by a state machine you can read, combat math that is unit tested, and art, font, lighting and sound that are all made in code. There are no downloaded assets.

## Features

- **A new dungeon every run.** Rooms and corridors come from a seed. The generator throws out any layout that breaks a rule: the vault has to be sealed until you have the key, and every other room has to be reachable. Add `?seed=1234` to the URL to replay a layout.
- **Key, locked door, exit portal.** The vault is always a dead-end room with a single entrance. The key is placed in the room that is farthest from both the start and the vault, so you have to cross the map twice.
- **Three enemy types with readable behaviour:**
  - *Bog slime* hops after you, flashes, squashes, then lunges.
  - *Cave bat* weaves while it closes in, hovers, dives, and then peels away.
  - *Bone archer* keeps its distance, backs off if you rush it, and draws its bow (you can see it) before it fires.
- **One weapon, tuned to feel good.** The notched shortsword swings in a 120° arc. Hits get a white flash, knockback, a short hit-stop and screen shake, and about one swing in eight is a critical hit. Quick taps are buffered, so a press is never lost.
- **Fair damage.** Enemies only hurt you with telegraphed attacks. Bumping into a wandering slime does nothing. Attacks have poise: you can hit an enemy mid-windup, but you can't stun-lock it, so you have to dodge.
- **Health, coins and drops.** You have three hearts (six half-hearts) and a short invulnerability window after each hit. Coins sit in rooms and fall from enemies. Sometimes an enemy drops a heart.
- **Torch lighting.** A darkness layer covers the map with light cut out of it. Torches flicker and give off embers. The portal's cold teal light leaks out of the vault, and players soon learn to follow it.
- **Retro RPG interface.** Framed HUD with hearts, coins and a key slot, toast messages, a title screen, and death and victory cards that show your time, coins, kills and the seed.
- **Restart right away.** Press R on the death or victory card to get a new dungeon, or T to go back to the title.

## Controls

| Action | Keys |
|---|---|
| Move | WASD or arrow keys |
| Swing sword | Space or J |
| Start / new dungeon | Enter, or R after a run |
| Back to title | T after a run |
| Mute | M |

## Screenshots

| | |
|---|---|
| ![Title screen](docs/screenshots/title.png) | ![A sword hit on a cave bat](docs/screenshots/combat.png) |
| Title screen | A hit lands: flash, slash arc, knockback |
| ![Locked vault door](docs/screenshots/vault-door.png) | ![Inside the vault](docs/screenshots/portal.png) |
| The vault door, key in hand | The portal is the only cold light in the dungeon |

![Victory card](docs/screenshots/victory.png)

## Tech stack

| | |
|---|---|
| Language | TypeScript 5.9 (strict) |
| Engine | Phaser 3.90 (Arcade Physics, tilemaps, particles, render textures) |
| Build | Vite 8 |
| Unit tests | Vitest 5 |
| End-to-end tests | Playwright |
| CI | GitHub Actions |

Phaser is the only runtime dependency.

## Architecture

Game rules live in plain TypeScript modules that never import Phaser. Phaser classes only render and apply what those modules decide. That split is what makes the combat and AI testable without a browser.

```
src/
├── main.ts               Phaser game config and scene list
├── config.ts             Resolution, player tuning, depths, event names
├── core/
│   ├── rng.ts            Seeded PRNG (mulberry32), so runs are replayable
│   ├── vec.ts            Small 2D vector helpers
│   └── run.ts            RunState: coins, kills, key, door, timer
├── map/
│   ├── dungeon.ts        Procedural generator and its validation rules
│   └── los.ts            Line of sight across the tile grid
├── combat/
│   └── combat.ts         Damage rolls, crits, armor, swing arc test, knockback, health
├── enemies/
│   ├── types.ts          Stats for the three enemy types
│   ├── brain.ts          Enemy state machine (pure logic)
│   └── Enemy.ts          Phaser sprite that applies the brain's decisions
├── player/
│   ├── movement.ts       Input to velocity, facing (pure logic)
│   └── Player.ts         Phaser sprite: input, cooldown, i-frames
├── art/
│   ├── palette.ts        The 30-colour palette
│   ├── sprites.ts        Hand-drawn sprites as character grids
│   ├── font.ts           5x7 bitmap font glyphs
│   └── textures.ts       Draws sprites, tiles, font, light, portal onto canvases
├── fx/
│   ├── lighting.ts       Darkness layer, flickering lights, coloured glows
│   └── particles.ts      Embers, dust, sparks, portal motes
├── audio/sfx.ts          Synthesised sound effects (Web Audio)
├── ui/widgets.ts         Pixel text and the framed panel
└── scenes/               Boot, Title, Game, Hud, End
tests/                    Vitest unit tests for the pure modules
e2e/                      Playwright tests that drive the real game in Chrome
docs/                     Design notes and screenshots
```

### The enemy state machine

```
wander ──sees player──▶ chase ──in range──▶ windup ──▶ attack ──▶ recover ─┐
  ▲                       │  ▲                                             │
  └──lost player / leash──┘  └─────────────────────────────────────────────┘
any state except windup/attack ──hit──▶ hurt ──▶ chase      ──hp 0──▶ dead
```

`EnemyBrain.update()` takes positions, the time, and whether the player is in line of sight. It returns a velocity and an optional action, such as firing an arrow. All three enemy types share the same machine. Only the chase movement and the attack differ, and their numbers live in `enemies/types.ts`.

### How a frame runs

1. `GameScene.update` moves the lights and dust, then ticks the player.
2. If a swing starts, `isInSwingArc` and a line-of-sight check pick the targets. `rollDamage` and `knockbackVector` resolve each hit.
3. Each enemy brain is given the player's position and line of sight. Its velocity is applied and any arrow is spawned.
4. Arcade Physics handles collisions with walls and overlaps with coins, keys, the portal, arrows and attacking enemies.
5. The HUD scene listens for events (`hp-changed`, `coins-changed` and the rest) and redraws only what changed.

### Generated art

Every sprite is a grid of characters in `src/art/sprites.ts`, and each character maps to a colour in `palette.ts`. At boot, `textures.ts` paints those grids, the floor and wall tiles, the bitmap font, the light falloff, the portal swirl and the sword arc onto canvases and registers them with Phaser. A unit test checks every sprite for consistent frame sizes and known colours. Design notes, including the palette, are in [docs/DESIGN.md](docs/DESIGN.md).

## Getting started

You need Node.js 22.12 or newer.

```bash
git clone https://github.com/moukh-tari/dungeon-zero.git
cd dungeon-zero
npm install
npm run dev
```

Then open http://localhost:5173.

There are no environment variables or secrets, so there is no `.env` file to set up.

### Production build

```bash
npm run build     # type-checks, then bundles to dist/
npm run preview   # serves dist/ at http://localhost:4173
```

The build uses relative paths, so `dist/` can be served from any static host or a sub-path such as GitHub Pages.

### URL options

| Parameter | Effect |
|---|---|
| `?seed=1234` | With `play`, starts that dungeon. The seed is shown on the death and victory cards. |
| `?play` | Skips the title screen. |
| `?debug` | Exposes `window.dungeonZero` (state, teleport, hurt, clear enemies). The end-to-end tests use it, and it does nothing unless the parameter is present. |

## Tests

```bash
npm test             # unit tests (Vitest)
npm run typecheck    # TypeScript, no emit
npm run test:e2e     # end-to-end tests (Playwright; builds and serves the game first)
```

The first time you run the end-to-end tests, install a browser with `npx playwright install chromium`. If you'd rather use the Chrome you already have, run `PW_CHANNEL=chrome npm run test:e2e`.

What is covered:

- **Combat** (`tests/combat.test.ts`): armor and the minimum-damage rule, crit maths and crit rate over 10,000 rolls, swing arc edges and angle wrap-around, knockback direction, invulnerability windows, death and healing rules, and hits-to-kill for each enemy.
- **Enemy behaviour** (`tests/enemyBrain.test.ts`): noticing and ignoring the player, line-of-sight gating, leash and lose-sight timeouts, the windup → attack → recover cycle, attack direction locking, poise, stagger, slime hops, bat weaving and retreat, archer kiting, one arrow per attack, and archer cooldowns.
- **Dungeon rules** (`tests/dungeon.test.ts`): determinism, vault sealed and reachable once opened across 60 seeds, every pickup and enemy reachable, all three enemy types present, nothing spawning in the start room, no shared tiles, torches only on walls, and line of sight.
- **Run bookkeeping and movement** (`tests/run.test.ts`).
- **Sprite data** (`tests/sprites.test.ts`).
- **In the browser** (`e2e/game.spec.ts`): the title starts a run, keyboard movement, a full run (locked door, key, door, portal, victory card), death and restart, frame rate above 45 fps, and no console errors at any point.

## Future improvements

- Touch controls with an on-screen stick, so the game is playable on phones. The canvas already scales to any screen.
- Gamepad support through Phaser's gamepad plugin.
- A second floor with a boss, reusing the same state machine with extra states.
- A local high-score table for best time and coins per seed.
- A daily seed shared by everyone.

## License

MIT. See [LICENSE](LICENSE). All art, the font and the sounds were made for this project and fall under the same license.
