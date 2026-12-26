# Getting started

This kit is **fully source-editable**. There is no build step, no bundler and no
dependencies — the browser loads `index.html` and the ES modules in `js/`
directly. What you see in the folder is what runs.

---

## 1. Play it first

```
node tools/serve.mjs
```

Open <http://localhost:8777>. Pass a different port if that one is busy:
`node tools/serve.mjs 5500`.

Any static server works — `python -m http.server`, `npx serve`, the Live Server
extension in VS Code. It has to be *served*, though: browsers refuse to load ES
modules over `file://`, so double-clicking `index.html` will show a blank page.

Play a few rounds. Press `T` while fighting to open the tuning panel and drag
things — walk speed, jump height, gravity, damage — so you get a feel for what
the numbers do before you change any of them permanently.

---

## 2. Open the folder in your coding agent

This kit is built to be worked on with an AI coding agent — Claude Code, Cursor,
GitHub Copilot, Codex, Windsurf, whatever you use. Open **this folder** as the
project root.

The code is written for that: long explanatory comments, one concept per module,
and every tuning number in a single file. An agent can read the whole game in a
few minutes.

### Start by asking it to understand the project

Before requesting any change, have the agent build a picture. Something like:

> Read `AGENTS.md`, then `README.md`, then `js/config.js` and `js/fighter.js`.
> Summarise for me: how a round is structured, how an attack resolves from key
> press to damage, and where the numbers that control game feel live.

Then check the summary matches what you expect. If it does, the agent has enough
to work with. If it doesn't, point it at `DESIGN-NOTES.md` — that is the long
form, and it explains *why* things are the way they are, not just what they do.

### Then ask for changes in plain language

Once it understands the shape of the project, ordinary requests work:

> Make the jump lower and snappier.

> Give Coral a faster recovery on her sweep so it's less punishable.

> Add a new arena using `assets/bg/…` with the crowd on ledges at y=340.

> The CPU blocks too much on hard difficulty — make it more aggressive at close
> range but keep the current spacing behaviour.

> Add a fifth round-win condition: a perfect round should show a special banner.

**A tip that matters:** ask the agent to explain what it is about to change
*before* it changes it, especially the first few times. The systems here are
more interconnected than they look — animation timing is tied to movement speed,
and hitboxes are derived from the artwork rather than hand-placed.

---

## 3. Things worth knowing before you edit

**`js/config.js` is the control panel.** Speeds, gravity, damage, hitstun, round
length, animation rates, the roster, the arenas, the CPU's personality. Most
changes you want are a number in here, not new code.

**Animation rate and movement speed are coupled.** `ANIM_FPS.walk` is tuned to
`PHYSICS.walkSpeed`. Change one without the other and her feet skate along the
floor. The same applies to the jump: peak height and air time trade against each
other through `gravity` and `jumpV`, so moving one alone changes the feel of the
arc, not just its size.

**Hitboxes are generated, not drawn.** A frame counts as an active strike when
the character's silhouette reaches further forward than her neutral standing
pose. That data is already baked into `data/sprites.json`. You can adjust damage
and timing freely in `config.js`; changing the *shape* of a strike means new
artwork.

**Don't hand-edit `data/sprites.json`.** It is generated, it is large, and every
number in it is in a specific coordinate space. Change the game through
`config.js` and the module code instead.

**Adding a fighter is mostly one table.** An entry in `CHARACTERS` plus her
packed atlases under `assets/atlas/<id>/`. The select screen, the random opponent
pool, the audio cue table and the CPU all read from that one table.

---

## 4. Where things are

| I want to change… | look in |
| --- | --- |
| how it feels — speed, weight, damage | `js/config.js` |
| what a move does | `MOVES` in `js/config.js` |
| how a fighter behaves frame to frame | `js/fighter.js` |
| the CPU | `js/ai.js` |
| screens, menus, the round loop | `js/game.js` |
| health bars, timer, banners | `js/hud.js` |
| sound and music | `js/audio.js` |
| arenas, crowd, background life | `js/stage.js` and `STAGES` in `config.js` |
| menu and select-screen looks | `css/style.css` |

`AGENTS.md` says the same thing in the form an agent reads best, along with the
invariants it should not break. `DESIGN-NOTES.md` is the deep reference.

---

## 5. Publishing your version

It is a static site. Any host that serves files will do — itch.io, GitHub Pages,
Netlify, a plain web server. Upload the folder as it is; there is nothing to
compile.

The one requirement is that the files are served over `http://` or `https://`
rather than opened from disk.
