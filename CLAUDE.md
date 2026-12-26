# AGENTS.md

Orientation for an AI coding agent working on this project. Written to be read
first, in full, before touching anything.

> Using Claude Code? It reads `CLAUDE.md`. Copy or rename this file and it will
> pick it up automatically.

---

## What this is

A 2D fighting game. Vanilla JavaScript ES modules, HTML5 canvas, **no framework,
no build step, no dependencies.** The browser loads `index.html` and the modules
in `js/` directly. There is nothing to compile and no `package.json` to install.

Serve the folder (`node tools/serve.mjs`) — ES modules will not load over
`file://`.

## Shape of it

A fixed 1344x576 world drawn into a canvas that fills the window. `GROUND_Y` is
the floor line; fighters are positioned by their feet.

```
js/config.js     EVERY tuning number, the roster, the arenas, the move table
js/game.js       screens, round flow, the frame loop, rendering, input plumbing
js/fighter.js    one fighter: state machine, physics, hurt/hitboxes, drawing
js/input.js      keyboard, and the stance rewrites that choose which move fires
js/ai.js         the CPU opponent
js/stage.js      backdrop, crowd, ambient props, screen shake
js/hud.js        health bars, timer, round pips, banners
js/audio.js      music, impacts, per-fighter voice, crowd
js/loader.js     boot: fetches atlases, merges playback tags onto clips
js/portrait.js   animated bust on the select screen
js/actionbar.js  the `B` move tester (dev chrome)
js/tuning.js     the `T` live tuning panel (dev chrome)
js/demo.js       attract-mode auto-fight; safe to delete

data/sprites.json        GENERATED atlas metadata - do not hand-edit
data/anim-sections.json  named playback phases per clip
data/crowd|props|portraits.json   packed sprite metadata for those
assets/atlas/<char>/     one PNG grid per animation
```

## How a hit happens

Worth tracing once before changing combat:

1. `input.js` reads the keyboard into an intent, then `resolveStance` rewrites
   the attack for the stance — the same kick button is a standing kick, a jump
   kick in the air, a low kick crouching.
2. `fighter.startAttack` checks the move is legal for that stance and starts the
   clip.
3. Each frame, `fighter.hitbox()` returns a box for frames the build marked as
   an active strike, or null.
4. `game.resolveHits` tests it against the other fighter's `hurtbox()` and calls
   `hurt()`, which applies damage, hitstun, pushback and the stun meter.

## Invariants — break these and it looks wrong, not broken

These are the couplings that are not obvious from reading one file.

**Animation rate is tied to movement speed.** `ANIM_FPS.walk` is set against
`PHYSICS.walkSpeed`. Change one alone and the feet skate. The walk cycle also
runs at `ANIM_FPS`, never at a clip's own tagged rate, for this reason.

**Jump height and air time trade against each other.** They come from
`PHYSICS.gravity` and `PHYSICS.jumpV` together. Raising `jumpV` alone buys height
by spending air time and changes how the arc feels. Move both.

**Clips are aligned by their first frame.** Every animation's opening frame is
anchored to the idle stance's feet and centre, which is what keeps a fighter from
jumping half a pixel when she changes state. Clips that carry their own travel
(walk, jump) opt out via the `ANCHOR` table.

**A fighter must be one size in every clip.** Her atlases are all baked at the
same scale. A clip built at a different size makes her change height mid-move.

**Playback tags drive aerials.** `data/anim-sections.json` splits some clips into
wind-up / hold / landing. The hold is what stretches to fill however long physics
keeps her airborne — without it an air punch finishes at the top of the arc and
reverts to the jump pose. The loader merges these onto clips at boot; they are
deliberately not inside `sprites.json`.

**Hitboxes are derived from the art**, by finding frames where the silhouette
reaches further forward than the neutral stance. Damage and timing are yours to
change in `config.js`; the *shape* and *frame* of a strike come from the artwork.

## Where to make a change

| goal | place |
| --- | --- |
| game feel — speed, weight, gravity, damage | `js/config.js` |
| a move's damage, hitstun, cancel window | `MOVES` in `config.js` |
| which button throws what | `ACTIONS` / `P1_KEYS` in `config.js`, `input.js` |
| fighter behaviour, states, physics | `js/fighter.js` |
| CPU aggression, spacing, blocking | `CPU_SETTINGS` in `config.js`, `js/ai.js` |
| rounds, screens, menus | `js/game.js` |
| a new arena | `STAGES` in `config.js` |
| a new fighter | `CHARACTERS` in `config.js` + atlases in `assets/atlas/<id>/` |
| HUD | `js/hud.js` |
| look of menus and select screen | `css/style.css` |

## Please don't

- **Hand-edit `data/sprites.json`.** Generated, large, and its numbers are in a
  specific coordinate space. Nothing good comes of it.
- **Add a build step, a bundler or a dependency** unless asked. "Open the folder
  and it runs" is a feature of this project, not an accident.
- **Change `ANIM_FPS` without checking what it is coupled to.** See the
  invariants above.
- **Assume a clip exists for every fighter.** Some moves fall back to another
  clip — see `MOVES[...].fallback` and `Fighter.animFor`.

## Checking your work

There is no test runner to install. `js/tuning.js` (`T` in game) moves most of
the numbers live, and `js/actionbar.js` (`B`) plays any single clip on its own,
which is the fastest way to see whether an animation change did what you meant.

For logic changes, the modules import cleanly in Node with `window`,
`AudioContext` and `Audio` stubbed, so a fighter can be constructed and stepped
through frames headlessly without a browser.

`DESIGN-NOTES.md` is the long-form reference: why the numbers are what they are,
and the exact format of the sprite and tag data.
