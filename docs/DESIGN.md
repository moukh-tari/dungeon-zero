# Dungeon Zero design notes

## What it is

A one-floor dungeon crawl you can finish in three to six minutes. You wake in a cell, find the iron key somewhere in the dark, open the vault door and step through the portal. Three kinds of monster stand in the way. Dying sends you back to a fresh dungeon.

It is a portfolio piece, so the goal is a small level that feels good to play: tight movement, a sword swing that lands with weight, enemies whose intentions you can read, and a dungeon that is dark enough that a torch matters.

Non-goals: inventory, levelling, multiple floors, save files, touch controls.

## Visual direction

The dungeon is old, cold stone lit only by fire. Everything you can see is lit warm, by wall torches and the faint glow the hero carries. The one cold light in the whole floor is the portal: a teal glow that leaks out from behind the vault door. Players learn to follow the cold light. That warm/cold split is the single bold idea, and everything else stays quiet so it reads.

The art is 16 px tiles on a 320 x 180 canvas, scaled up by whole numbers. Sprites have a one-pixel dark outline so they read against the floor. No anti-aliasing, no smooth gradients on sprites; the lighting is the only thing allowed to be soft.

### Palette

| Token | Hex | Used for |
|---|---|---|
| void | `#0d0b14` | Background, darkness, outlines |
| stone-900 | `#1d1926` | Wall faces in shadow |
| stone-700 | `#2e2839` | Wall tops |
| stone-500 | `#463d55` | Floor |
| stone-300 | `#685c79` | Floor highlights, mortar |
| bone | `#e8dcc0` | Text, skeletons, highlights |
| torch | `#f2a541` | Torch light, UI frames, coins shading |
| flame | `#e8642c` | Flame cores, damage numbers |
| blood | `#c8324a` | Hearts, hurt flashes |
| gold | `#f7d154` | Coins, key |
| moss | `#5f8f3e` | Slime, floor moss |
| dusk | `#7a4b8c` | Bat |
| portal | `#5fd3c9` | Portal, the only cool light |

### Type

The UI uses a 5 x 7 bitmap font drawn for this game (`src/art/font.ts`). Uppercase letters, digits and the few symbols the UI needs. It renders at native pixel size, so it is always crisp.

### UI

A retro RPG frame: a dark panel with a two-tone torch-colored border, used for the HUD bar and for the title, death and victory cards. The HUD sits top left and shows hearts, coins and a key slot. Nothing else is on screen during play.

Copy stays short and direct: "Press Enter to descend", "You died on floor 1", "Press R to try a new dungeon".

### Motion

- Torches flicker (light radius and intensity jitter at different rates per torch).
- Embers drift up from torches, dust hangs in the air near the player.
- Hits get a white flash, knockback, a 60 ms hit-stop and a small camera shake. That is the one orchestrated moment: every hit feels the same and feels good.
- `prefers-reduced-motion` turns off camera shake and halves particle counts.

## Layout of a run

```
+-------------------------------------------------------+
| [hearts] [coins] [key]                                |
|                                                       |
|        ####         ######                            |
|        #  #=========#    #======+                     |
|        # @#         # s  #      |                     |
|        ####         ######   ###D###  <- vault door   |
|                              #  O  #  <- portal      |
|                              #######                 |
+-------------------------------------------------------+
```

Rooms are 5 to 9 tiles each way, joined by 2-tile-wide corridors. The vault is a dead end with exactly one entrance, so the locked door always gates the exit.

## Accessibility and comfort

- Arrow keys or WASD; Space or J to swing; both layouts work at once.
- M mutes sound. Sound starts muted until the first key press, as browsers require.
- Every state change (key picked up, door opened, hurt) has both a sound and a visual cue.
- Canvas scales to any window with integer-friendly fit; the game pauses when the tab loses focus.
