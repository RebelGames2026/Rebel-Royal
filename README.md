# STREET FIGHTING BABE — game kit

A complete 16-bit-style 2D fighting game in vanilla JavaScript. No framework, no
build step, no dependencies: the browser loads `index.html` and the ES modules in
`js/` directly, and everything the game draws is already packed in `assets/`.

Ten fighters, seven arenas, best-of-three rounds, one player against the CPU or
two players on one keyboard. Every fighter has her own voice pack — attack
shouts, hurt grunts, a K.O. cry and a victory shout, recorded in character.

**New here? Read [GETTING-STARTED.md](GETTING-STARTED.md) first.** It covers
running the game and, more usefully, how to work on it with an AI coding agent —
which is what this kit is built for.

| file | for |
| --- | --- |
| `GETTING-STARTED.md` | **start here** — running it, and the agent workflow |
| `AGENTS.md` | hand this to your coding agent; it orients in one read |
| `DESIGN-NOTES.md` | the deep reference: why the numbers are what they are |
| this file | overview, controls, module map |

---

## Running it

ES modules will not load over `file://`, so the folder has to be served. A
minimal static server is included and needs nothing installed beyond Node:

```
node tools/serve.mjs
```

Then open <http://localhost:8777>. Any other static server works just as well —
`python -m http.server`, `npx serve`, the Live Server extension in VS Code.

Double-click the arena for full screen.

---

## Controls

|            | Player 1              | Player 2 (numpad)     |
| ---------- | --------------------- | --------------------- |
| Move       | `←` / `→`             | `4` / `6`             |
| Jump       | `↑` or `Space`        | `8`                   |
| Crouch     | `↓`                   | `5`                   |
| Guard      | `Left Ctrl`           | `0`                   |
| Fast jab   | `F`                   | `7`                   |
| Strong jab | `D`                   | `1`                   |
| Kick       | `S`                   | `2`                   |
| Heavy kick | `A`                   | `3`                   |
| Dash       | double-tap `←` / `→`  | double-tap `4` / `6`  |

The attack keys read outward from the middle: punches on the right (`F` fast,
`D` strong), kicks on the left (`S` normal, `A` heavy), heavier of each pair on
the outside.

Attacks resolve against your stance rather than needing keys of their own — the
same kick button throws a standing kick, a jump kick in the air, and a low kick
while crouching. Hold `↓` and press heavy kick for the sweep.

`M` mutes. `T` opens a live tuning panel. `B` brings up a move tester that plays
any single clip.

---

## What's in here

```
index.html         the whole page
css/style.css      menus, select screen, HUD chrome
js/                the game, 13 modules
data/              sprite atlas metadata + playback tags
assets/            art and audio, packed and ready to load
tools/serve.mjs    the static server above
DESIGN-NOTES.md    long-form notes on how and why it works
```

### The modules

| file | what it owns |
| --- | --- |
| `config.js` | **every tuning number in the game** — start here |
| `game.js` | screens, the round loop, rendering, input plumbing |
| `fighter.js` | one fighter: state machine, physics, hitboxes, drawing |
| `input.js` | keyboard, and the stance rewrites that pick which move comes out |
| `ai.js` | the CPU opponent |
| `stage.js` | arena backdrop, crowd, ambient props, screen shake |
| `hud.js` | health bars, timer, round pips, banners |
| `audio.js` | music, effects, per-fighter voice, crowd |
| `loader.js` | boot: fetches the atlases and merges the playback tags |
| `portrait.js` | the animated bust on the select screen |
| `actionbar.js` | the `B` move tester |
| `tuning.js` | the `T` live tuning panel |
| `demo.js` | attract-mode auto-fight, safe to delete |

---

## Changing things

**Tuning.** Nearly everything is a number in `js/config.js`: walk speed, jump
height, gravity, damage, hitstun, round length, animation rates, how aggressive
the CPU is. Press `T` in game to move most of them live and hear and see the
effect before committing them to the file.

**A new arena.** Add an entry to `STAGES` in `config.js` — a backdrop path, the
y of the crowd ledges, which spectators and ambient props appear, and a music
cue. Nothing else needs to change; the select screen and the arena picker both
build their lists from that table.

**A new fighter.** Add an entry to `CHARACTERS` in `config.js` and drop her
packed atlases under `assets/atlas/<id>/`. The roster, the select screen, the
random-opponent pool, the audio cue table and the CPU all read from that one
table, so nothing else needs editing. `data/sprites.json` describes each clip:
its grid, per-frame boxes, anchors and strike frames.

**Playback phases.** `data/anim-sections.json` splits some clips into named
phases — a jump into wind-up, airborne hold and landing, for example — so the
airborne pose stretches to fill however long physics keeps her in the air rather
than finishing early. The loader merges these onto the clips at boot.

---

## About the art pipeline

The sprite atlases were baked from large source sheets by a set of tools tied to
a specific media-generation account, so those tools and those sheets are not part
of the kit.

In practice: you can edit every line of the game, retune it, re-time and re-order
animations, add arenas, and add fighters from atlases you supply. To bake a new
atlas from raw frames you would supply your own packer — `DESIGN-NOTES.md`
documents the format in full, `data/sprites.json` is plain JSON, and the atlases
are plain PNG grids.

---

## Browser support

Anything current. It needs ES modules, `<canvas>` 2D and the Web Audio API.
Audio stays silent until the first click or key press, as browsers require.
