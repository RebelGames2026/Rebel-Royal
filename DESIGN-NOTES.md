# STREET FIGHTING BABE — design notes

The working documentation for the game: how the fight engine is put together,
why the numbers are what they are, and what every part of the sprite and audio
format means.

> **Note.** Some sections describe the art-generation and tagging pipeline used
> to author the assets, which is not part of this kit. They are kept because
> they document the ATLAS AND TAG FORMATS precisely, which is what you need if
> you want to bake your own.

---

A 16-bit style one-on-one fighting game built on six AutoSprite V3 characters and
their full animation sets, on a generated 21:9 street arena with an animated crowd.

Open `index.html` through any static server:

```
node tools/serve.mjs      # http://localhost:8777
```

## Controls

|            | Player 1        | Player 2 (2P mode, numpad) |
| ---------- | --------------- | -------------------------- |
| Move       | `←` / `→`       | `4` / `6`                  |
| Jump       | `↑`             | `8`                        |
| Crouch     | `↓`             | `5`                        |
| Fast jab   | `F`             | `7`                        |
| Strong jab | `D`             | `1`                        |
| Kick       | `S`             | `2`                        |
| Heavy kick | `A`             | `3`                        |
| Guard      | `Left Ctrl`     | `0`                        |
| Dash       | double-tap `←` / `→` | double-tap `4` / `6`  |

The four attack keys read outward from the middle: the punches on the right
(`F` fast, `D` strong) and the kicks on the left (`S` normal, `A` heavy), so each
pair sits under adjacent fingers with the heavier of the two on the outside.

`M` mutes, `T` opens the tuning panel, `B` brings up the move bar, `H` and `G`
play the hit react and the K.O. fall. **Double-click the arena for full screen.**

## Character select

The genre's own layout: the fighter you are on shown big at the left, her
opponent big at the right, the roster in a strip between them. One row, three
columns, nothing stacked over anything else.

The strip is deliberately small — the plate on the left is where you actually
look, and it follows the cursor (`showPick`), so a thumbnail only has to be big
enough to aim at. Its cards size themselves off a `--roster` count that
`showSelect` sets, so adding a fighter shrinks the strip to keep it on one row
rather than wrapping one card onto a second row by itself. The right-hand side stays a silhouette: the opponent is drawn
at random when the match starts, so there is nothing honest to put there. It
reads "Player 2" instead of "Opponent" in two-player mode.

Each card keeps its tagline in the markup even though the plate is what displays
it — that is the roster's own copy of the data, and it's what the roster checks
in `tools/test-moves.mjs` read.

The controls panel is gone. It was the biggest block on the screen and the least
looked-at; the full list lives in **Controls** above, and one dim line at the
bottom carries the handful of meta keys.

## Arenas

Two backdrops, chosen on the select screen: **Harbour Street** (sunset docks) and
**Moonlit Forest** (a night clearing, generated for Fang). Picking one rebuilds
the stage straight away, so the arena is drawn behind the select screen while
you're choosing it rather than being a name on a button.

Everything that belongs to a backdrop rather than to the game lives in `STAGES`
in `js/config.js` — the art, its own fight track, the ledges its spectators stand
on, and which spectators and props belong there. The crowd and prop atlases are
**shared pools**; each arena names the members that turn up in it, so a new
backdrop needs an entry and no code.

|  | Harbour Street | Moonlit Forest |
| --- | --- | --- |
| Music | `fight` | `fightForest` — *Moonlit Hunt* |
| Crowd | cap guy, hoodie girl, old timer | pitchfork farmer, torch woman, lantern elder |
| Props | harbour tug, seagull | bat flock, barn owl, ferryman's skiff |

The split matters both ways: dockworkers among the trees would read as an asset
mix-up, and so would an angry mob of villagers on the quay.

**The forest props are all clipped, and the street's gull is not.** The street's
sky is open right across the frame, so the gull can cross the whole width. The
forest's sky is a *gap between two masses of canopy* — anything unclipped flies
over the treetops and reads as a sprite laid on the art rather than something in
the scene. The lanes were measured off the backdrop rather than guessed: the sky
opening is x 430–860, and the lake sits between the stone banks at x 500–800 with
the near shore on y 370, where the flagstones start. The three sit at three
depths — bats fast and fluttering high up, the owl slow and level over the misty
valley, the skiff barely moving on the water.

What is *not* per-stage is the world. `GROUND_Y` (505 of 576), `BOUNDS` and every
fighter coordinate are fixed, so **a new backdrop has to be drawn to the same
floor line** — near enough seven eighths of the way down — or the fighters stand
in the air. The forest was generated with the street stage passed as a reference
image and the composition described against it: trees framing the edges where the
buildings do, the moon over a misty lake where the skyline and harbour sit, stone
banks either side mirroring the two quays, and the bottom third left clear.

Backdrops ship at 2688×1152, twice the world size, and are quantised to a
256-colour palette — that took the forest from 6.9MB to 1.8MB for a mean channel
deviation of 1.86/255, with no banding visible in the sky at 1:1.

## Display

The game fills the window. Everything in the code — `BOUNDS`, the crowd ledges,
the prop lanes, every fighter position — lives in a fixed 1344×576 world, so
`resizeCanvas` in `js/game.js` centres the largest 21:9 box that fits and hands
the rest of the frame one transform. Nothing else has to know the window exists.

* **The canvas is the window, not the arena.** It renders at the display's own
  resolution rather than at 1344×576 blown up by CSS, which matters because
  `assets/bg/stage.png` ships at 2688×1152: up to 2× the backdrop is downsampled
  from real detail instead of being invented from a small render.
* **The band above the arena is the HUD's.** It is drawn as a flat plate with a
  gold hairline along the arena's top edge, and `render` lifts the health bars,
  timer, names and win pips up onto it — centred on the plate where there's room
  for the whole block, as far up as the band goes otherwise, and not at all on
  21:9. On a 16:9 display that clears the HUD off the fight entirely and turns
  dead space into the cabinet's fascia. `HUD.TOP` / `HUD.BOTTOM` describe the
  block, and a short scrim inside the arena softens the join; it stops well above
  the height a jump reaches, so it never darkens a fighter. The round banner is
  not part of this — it belongs over the fight and stays there.
* **The band below** continues the pavement, by stretching the backdrop's own
  last row of pixels down to the window edge and fading it to black. It's out of
  the way, so an edge-clamp is enough.
* **Cropping to fill instead isn't an option.** Squaring a 21:9 arena off to a
  16:9 display would take about 100 world px off each side, and `BOUNDS.left` is
  110 — a cornered fighter would be half off the screen. On a 21:9 display there
  are no bands at all.
* The world drawing is clipped to the arena, so a screen shake, a stray particle
  or the HUD can never paint into the bands.

The select and boot overlays are sized to the arena rather than the window,
because everything in them is laid out as a share of that height.

Player one steers with the arrows and fights with the left hand; player two is
entirely on the numpad, since the arrows are taken. Guard is a button and holds its
ground — walking away just retreats. Best of three rounds, 99 seconds each. `M`
mutes the sound.

### Stances

There are only ever the four attack buttons; the stance you're in decides which
move comes out. That's two rewrites in `js/input.js`, applied to every attack
before the fighter sees it:

| Stance         | Either punch (`F` / `D`) | Kick (`S`) | Heavy kick (`A`) | Guard    |
| -------------- | ------------------------ | ---------- | ---------------- | -------- |
| Standing       | `jab` / `hpunch`         | `kick`     | `hkick`          | `block`  |
| Airborne (`↑`) | `jumppunch`              | `jumpkick` | `jumpkick`       | —        |
| Ducking (`↓`)  | `cpunch`                 | `ckick`    | `csweep`         | `cblock` |

The two kick buttons collapse into one move everywhere except the crouch, where
the heavy one is the spinning sweep. That is the only move in the game that
**knocks a clean hit straight down** instead of into hitstun — with the usual
second on the floor and grace window on the way up, so it ends a scramble and
resets the spacing rather than opening a combo. Guarding it stops the trip.

Only Shade's damaged set has sweep art. `MOVES.crouchSweep.fallback` names
`ckick` for everyone else, so the move itself is universal and the clip is what
varies — `Fighter.animFor` resolves it. Without that a move whose art one
fighter owns would crash the rest of the cast on a missing animation.

`MOVES` marks each move `air` or `crouch`, and `Fighter.startAttack` refuses one
that doesn't match the stance — so the rewrite is the only way in, and a low can
never come out standing. The move bar's aerial and crouching buttons work from
neutral because `playerIntent` hops or ducks first, then fires on the next frame.

## Game feel

The first build played slow, and measuring it against the genre said why — near
enough everything was running at half pace and impacts barely registered:

| | Before | Now | Street Fighter |
| --- | --- | --- | --- |
| Air time | 1.30s | **0.78s** | 0.67–0.78s |
| Light attack | 0.41s, 8f startup | **0.28s, 5f** | ~0.20s, 3–4f |
| Heavy attack | 0.78s, 19f startup | **0.52s, 13f** | ~0.50s, 8–12f |
| Hitstop | 0.055s flat (3f) | **0.12–0.16s** (7–10f) | 0.13–0.26s |
| Crossing the arena | 5.5s | **4.3s, or 7 dashes** | ~2.5s + dashes |

What was missing, in rough order of how much it mattered:

* **Hang time.** The arc was fine; the dwell at the top was double the genre.
  Height is `v²/2g` and air time is `2v/g`, so the fix is both dials at once —
  gravity nearly tripled and jump power up by two thirds keeps the same 195px
  peak and lands her in 0.78s. The peak later went up 10% to 215px, and for the
  same reason both dials moved by 10% to get there: raising the launch alone
  would have bought the height back out of the air time. There is no more room
  than that — at the top of the arc the tallest clip in the cast (Shade's
  damaged jump) draws its highest pixel 17px below the top of the arena, which
  `tools/test-moves.mjs` asserts.
* **An input buffer.** A press landing during hitstun or the tail of another move
  used to be dropped on the floor, so at speed the game answered maybe two thirds
  of what you asked it for. `COMBAT.inputBuffer` holds an attack for 0.13s and it
  comes out the frame she can act. Nothing else here bought as much
  responsiveness, and it changes no animation at all.
* **Clip rates.** Every clip is video-generated and carries a wind-up the model
  chose rather than one that was designed, so the attacks all run half again
  faster. `idle` is deliberately left alone — a fast idle reads as jittery.
* **Hitstop worth the name.** Both fighters stop dead on contact so the eye reads
  the collision. It now scales with damage, so a heavy lands heavier than a jab.
* **Being knocked out of the air.** Getting hit mid-jump used to be a flinch you
  finished the arc through. Now it pops you, shoves you away and the landing is a
  knockdown — which is what makes a jump-in a commitment rather than a free
  approach. Its own `airhit` state; `applyPhysics` turns the landing into the
  knockdown.
* **Dashes.** Double-tap a direction. Walking is meant to be a stroll in this
  genre; the dash is what makes the arena feel small. It runs the walk clip at
  three times pace — nobody reads the frames at that speed, they read the travel
  — and attacks cancel it, which is the point. The CPU dashes in too
  (`CPU.dashChance`), or it would be the only one in the arena that can't.

Every number above is on the tuning panel (`T`), grouped under Movement, Impact
and Opponent, so none of this is a one-way door.

Still not here, if it ever wants to be: special moves, throws, combo scaling,
meter, and separate standing/crouching hit reactions.

## The move bar

`B` brings up a button per animation along the bottom of the arena — dev chrome
for watching a clip on its own, hidden by default so the arena stays clean. Its
icons are drawn from the character's own atlas, so a rebuilt atlas updates them
for free and a button always shows the pose it plays. The hotkeys and the buttons
funnel through one queue, so the two can't drift apart.

Now that attacks resolve by stance, everything on it except the idle preview is
reachable from the keyboard; the bar is for watching, not for playing.

## Audio

`js/audio.js` runs one Web Audio graph with four buses — sfx, voice, crowd and
music — under a master gain, so the track can duck out of the way of a K.O.
without pulling the punches down with it. Levels live in `MIX` and every cue is
declared in one `SOUNDS` table at the top of the file.

Short cues are decoded into buffers at boot (they load in parallel with the
atlases, and the boot bar shows the weighted total); music streams from an
`<audio>` element so a three megabyte track doesn't hold up loading. Nothing is
audible until the player's first click or key press unlocks the context —
anything requested before that is queued and starts on unlock.

What makes it feel alive rather than sampled:

* every impact gets a random playback rate, so no two punches are identical
* cues are panned by where they happened on screen
* every fighter has her own voice, and her own shout for every single attack —
  see **Voice packs** below
* the victim's reaction is layered ~40ms behind the impact: you hear the strike
  land, then her react to it
* heavy hits stack a low, slowed copy of the heavy punch underneath for weight,
  plus a groan the clip audio alone doesn't carry
* the crowd bus swells when the round starts, on a K.O. and on the match win

**The announcer** calls each round instead of a bell: `round-1`, `round-2` and
`round-final` are generated vocal cues ("ROUND ONE … FIGHT!"). The clip starts as
the round banner appears and is delayed by `ROUND.startDelay - 2.3s`, because the
word "FIGHT!" sits 2.3s into every clip — measured off the audio, not guessed — so
the shout lands exactly on the FIGHT banner and stays aligned if the intro pause is
retuned. The bell still rings at the *end* of a round.

**Each animation's own soundtrack.** The image-to-video model baked an SFX track
into every AutoSprite clip, already timed to the motion — a hit clip carries its own
impact, a fall clip its own collapse. `node tools/pull-clip-audio.mjs` lifts those
out of the source MP4s with ffmpeg into `assets/audio/clip/<char>-<anim>.mp3` (96
tracks, 2.5MB, all of them carrying real audio). They drive the hit reactions, the
K.O. fall and every clip preview in the move tester, so watching a clip on its own
sounds like that clip rather than like silence. The generated one-shots still handle
the attacker's side of a hit, where a tight, pitch-varied impact beats a 2s track.

**Voice packs.** The whole cast used to share one voice actress, told apart by a
pitch offset per fighter — so eight very different women fought with one throat at
eight settings, and one "light yell" covered four different moves. Personality in a
fighting game lives in the voice, and that arrangement had none: Jazz should sound
like an aerobics instructor counting reps and Vesper should sound like something
enjoying this.

So every fighter now owns every noise she makes. `assets/audio/voice/` holds 123
files — per fighter, a shout for each of the **ten attacks** (`<char>-yell-<anim>.mp3`)
plus two hurt grunts, a groan, a K.O. cry and a victory cry. Ten shouts rather than
one reused ten times, because the jab is a clipped snap of breath and the sweep is
everything she has, and those should not be the same sample.

`node tools/gen-voices.mjs` builds the lot (~228 credits at 1/second). Its `VOICES`
table is who she is — husky street brawler, breathy kunoichi, vocoded android — and
`ATTACKS` is what the move does to her breath; the prompt is the two glued together.
Filters are per fighter or per cue (`gen-voices.mjs vesper`, `gen-voices.mjs blaze:hkick`,
`--force` to overwrite), and files already on disk are skipped, so re-rolling one dud
costs one credit's worth.

Two passes finish the job, and neither is optional:

* `tools/audio-onset.mjs` — **the reason the old voices felt late.** The generator
  returns a fixed-length clip with the vocal wherever it landed inside it, so a
  shout asked for on the punch could turn up 300ms after it (the worst was 865ms —
  more than fifty frames). It decodes each file, reports where the sound actually
  starts, and `--fix` trims the dead air. Everything now starts within ~15ms.
* `tools/level-voices.mjs` — one batch came back spanning 18dB, which no amount of
  tuning `gain` can fix when the cue is one file per fighter. Normalises to −19dB
  RMS with a −1.5dB ceiling, measured over the *audible* part only so a K.O. cry
  isn't punished for trailing away.

Both correct from the current file rather than rewinding to their own archive, so
they compose in either order and converge; archives go to `.tmp/`, not `assets/`.

**Vocal Lab — judging them by ear.** Measurements only get you so far: a shout can
start on time, sit at the right level, and still be the wrong noise for the
character. The Canvas tool `vocal-lab` (installed globally, so it follows you to
other projects) is the surface for the part that needs ears.

```
node tools/canvas-vocals.mjs blaze --out .tmp/vocals-blaze.json   # measure the pack
# → canvas_load({ toolId: "vocal-lab", … })                       # agent loads it
# … user auditions, trims, re-levels, flags duds …
node tools/apply-vocal-edits.mjs --dry-run                        # what would change
node tools/apply-vocal-edits.mjs                                  # do it
node tools/level-voices.mjs                                       # re-level after cuts
```

The stage draws each waveform against dashed guides at the −19dB RMS target and
the −1.5dB ceiling, and reddens anything over the top. Drag the amber handles to
trim, space bar plays the trimmed range, **Play all** walks the pack. The right
rail holds the sound list, numeric trim, a gain slider and the prompt.

It loads **her pack and everyone's together**, in labelled and colour-coded rows,
because which row a sound is in is the answer to "why do all my fighters sound the
same": `Attack` and `Reaction` are hers; `Shared · Impact` is foley that always
was and always will be shared; `Shared · Voice` is the old one-actress pack, now
fallback-only; `Shared · Stage` is announcer, bell, crowd and UI. Add `--clips`
for her sixteen baked animation soundtracks, `--no-shared` for just her voice.

A shared cue can be trimmed and re-levelled but **not re-rolled** — there is no
per-character prompt behind one, and inventing one would replace everybody's punch
with a guess. Both the Prompt tab and the apply script enforce that. Files other
things time themselves against — the announcer clips, the seamless crowd loop —
carry a `warn` banner and refuse to be trimmed without `--allow-timed`.

The split is deliberate and worth keeping if you extend this: **the panel never
edits audio and never spends credits.** It has no API key and cannot write project
files — it records trim / gain / "this one is wrong, try this wording instead"
into the Canvas session, and `apply-vocal-edits.mjs` reads that back and does the
cutting, re-gaining and re-rolling. Regeneration goes through the same
`sfx_generate` path as `gen-voices.mjs`, with the prompt rebuilt from the voice
clause + the (possibly edited) cue clause + the studio clause.

Re-rolling **resets that sound's trim**, deliberately: the new take is a different
performance, and a trim measured against the old one describes a moment that no
longer exists. Originals are archived under `.tmp/audio-preEdit/`.

In the engine, `audio.play(cue, { voice: id })` prefers `voice:<id>:<cue>` and skips
the pitch shift for it (she isn't a pitched copy of anything). If one of her files
ever fails to decode it falls the rest of the way to the shared cue rather than
going silent. All ten attack shouts share one throttle (`gapKey: 'yell'`) — each
move has its own sound, but she is still one throat and shouldn't talk over herself
mid-chain. The `fired` log stays on the logical name either way, so "a grunt
happened" means the same thing whoever made the noise.

The rest was generated with Sorceress: sound effects with Seed Audio 1.0
(`assets/audio/sfx`, 24 clips) and the music with Suno (`assets/audio/music` —
`menu.mp3`, plus one fight track per arena: `fight.mp3` for the harbour and
`fight-forest.mp3` — *Moonlit Hunt*, gothic organ and harpsichord over a
downtuned riff — for the forest). Each keeps its second variation alongside as
`*-alt.mp3`.

`node tools/test-audio.mjs` drives the whole thing in a real browser and asserts
that every clip decodes and each moment of the fight fires the cues it should.

## The opponent

The CPU closes the distance, throws something when it gets there, drifts back out
afterwards, and blocks. It's built to be *readable* rather than ruthless: it commits
to each decision for `decisionTime`, sits behind `attackCooldown` between swings, and
backs off about as often as it presses.

**Guarding is reactive, not sampled.** It rolls `guardChance` the instant a swing
starts rather than at the next decision point — a strike is over in a few frames, so
sampling every `decisionTime` meant most attacks arrived between looks and it blocked
almost nothing. It re-rolls per swing (detected by the attacker's clip restarting), so
a chained flurry doesn't get one verdict for the whole string.

Measured: against a player who stands still it crosses the arena and takes ~34 health
in 7 seconds. Against a scripted bot that blocks every telegraphed swing and attacks
at machine speed, it loses — that bot is sharper than a person, so treat it as the
ceiling, not the expectation. If it feels wrong when *you* play, the panel moves it.

Every dial is in `CPU_SETTINGS` and on the tuning panel under **Opponent**, read
live so sliders bite mid-round: aggression, attack gap, guard rate, how often it
closes in, backs off, or jumps in, and its reaction time.

**Stay put** and **Only retaliate** (both 0/1) restore the old passive move-tester
without touching code — handy when you're working on animations and don't want a
sparring partner walking into frame. Both take effect immediately: `provoked` is
derived from `retaliateOnly` rather than latched at round start, so turning it on
mid-round really does make the opponent hold fire again, and a swing re-arms it.

## Tuning panel

Press `T` mid-fight for a live tuning panel over the arena: movement, impact,
per-move damage, round rules, the audio mix and the breathing bob. Sliders drive
the real constants in `js/config.js`, so changes land on the next frame.

The panel is built around never losing your way back:

* **every row shows the value the code ships with**, in green, next to its own
  reset — so you can always see what you've wandered away from
* **each setting resets on its own** (`⟲`), leaving every other tweak intact;
  the button is greyed out while the row still matches the code
* a modified row is highlighted with an orange bar, so a stray drag is obvious
* per-group `reset` and a global **Reset all** for the bigger undo
* tweaks persist in `localStorage`, and the defaults are snapshotted from the
  modules *before* the saved values are applied — so "default" always means what
  the source says, never what you last left it at

A few settings only take effect on the next round or match (round clock, health,
rounds to win, the pauses); their labels say so on hover. `node tools/test-tuning.mjs`
covers all of it, including that the shown default survives a reload with tweaks saved.

## The crowd

Three spectators — Cap Guy, Hoodie Girl and Old Timer — stand along the two ledges,
placed once at match start with jittered position, depth, scale and mirroring so the
row doesn't look stamped out. They bounce on the spot, each on its own phase, and
bounce **harder for a couple of seconds after a hit lands** (`Stage.cheer`, fed by
the same `impact()` that shakes the camera).

They are single keyed stills rather than the cheer clips: those clips exist in
AutoSprite but their Corridor Key jobs never came back, so the character stills were
keyed instead with `sorceress_parallax_key` (0 credits) and baked to 122px tall
(52KB for all three). `tools/build-crowd.mjs` still handles the animated path and
reports `no keyed animation yet` until those sheets exist.

Worth knowing: Cap Guy wears **olive cargo shorts**, and Corridor Key's despill —
which can't tell green fabric from green spill — comes back with them brown. The
matte keeps the shorts (it segments the subject rather than thresholding a colour),
only the hue shifts, and at this size it doesn't read.

## Background life

A tugboat crosses the harbour and a seagull crosses the sky, on their own random
schedules (`PROPS` in `js/config.js`: lane, speed, scale, and a random wait between
crossings, with the direction picked fresh each time and the sprite mirrored to
suit). The boat's lane is **clipped to the gap between the two quays**, so it slides
out of sight behind the concrete instead of gliding over it.

Both are single keyed stills rather than animated clips: AutoSprite's image-to-video
step failed four times in a row with a server-side "Internal Error", so the motion is
done in-engine instead — a slow sine bob for each, and **the funnel smoke is a
particle emitter**. That turned out better than a baked clip would have been: the
plume never loops, it keeps rising after the boat has moved on, and it costs nothing.
The funnel position is stored as a fraction of the drawn sprite (`smoke.fx/fy`) so it
stays put at any scale.

`node tools/build-props.mjs` rebuilds the atlases from keyed AutoSprite clips if
those animations are ever regenerated; the current stills were keyed with
`sorceress_parallax_key` and trimmed to their on-screen height (112KB for both).

## Animation notes

**Retreating** has no clip of its own — the source animations don't include
a backwards walk — so walking away plays the forward walk in reverse
(`setAnim('walk', { dir: -1 })`), slowed by `backSpeed / walkSpeed` so her feet
don't skate. It does not guard: guard is its own button and stands still.

**Centring.** The re-centring anchor modes align each frame on the silhouette's
centre of mass (`alignX` / `alignY`, emitted per frame by the build) rather than on
its bounding box, because box edges track whichever limb sticks out furthest:

* horizontally, a swinging arm widens the box on one side only, so the walk cycle
  lurched sideways — 5.1px of frame-to-frame jitter and 17px of drift on
  `blaze/walk`, against 1.0px on the centroid.
* vertically, the box's bottom edge is the lowest pixel, i.e. the feet. Tucking
  the legs mid-jump moved the pin relative to the body, so the fighter bobbed
  against her own physics arc — 5.2–10.3px of body jerk per frame across the jump
  clips. On the centroid it is **0.51–0.60px measured on the real canvas**. The
  clip's opening frame supplies a `footDrop` constant so a re-grounded clip still
  stands exactly where the old anchor put it.

**Static clips.** Blaze's original idle came back from the video model as a held
still — 45 of its 46 frames were pixel-identical, so nothing downstream could
animate it. It has since been replaced (see below), but the guard stays: the build
measures mean frame-to-frame motion, flags any clip under `STATIC_MOTION` as
`static: true` and shouts about it in the build log, and the game gives flagged
clips a gentle vertical bob (`BREATH` in `js/config.js`) rather than standing the
fighter there frozen. No clip is currently flagged.

**Odd-length clips.** `GRID_OVERRIDES` in the build carries a per-character grid for
clips keyed at a different length to the rest of the set, and `FRAME_OVERRIDES`
trims a range. Both are used by the replacement idle below.

**Hand-picked frames.** The AutoSprite analyzer marks a clip up two different ways
and they mean different things:

* **`animSections`** — named playback phases (start / hold / land) with their own
  loop flags and rates. `node tools/pull-anim-sections.mjs <char> <anim> <id>`
  writes them to `data/anim-sections.json`; they drive playback at *runtime*
  (`Fighter.tickSectionFrame`) and already confine a clip to its tagged frames.
* **`selectedFrames`** — a flat list of the frames the move is actually made of.
  `node tools/pull-anim-frames.mjs <char> <anim> <id>` writes them to
  `data/anim-frames.json` and they are a *build* input: unselected frames never
  reach the atlas, and the fade/duplicate trimming is skipped, because a
  hand-picked frame stays picked.

The crouching normals need the second one. Their source clips stand up out of the
squat and drop back into it either side of the attack, and playing those frames
read as a stumble — `shade/cpunch` is 7 chosen frames out of 31. Because a picked
clip is only as long as its selection, `ANIM_FPS` for those is far lower than for
a clip that keeps everything, and `ANIM_FPS_BY_CHAR` covers the case where the two
characters' selections differ in length.

Only run `pull-anim-frames` on clips whose selection is deliberate: scrubbing the
analyzer leaves `selectedFrames` covering the whole range on clips nobody
narrowed, so the tool takes explicit char/anim arguments and refuses a selection
that spans the entire sheet.

### Reading the tags

Section names are written by hand, and nobody is working from a vocabulary — the
same phase has come back as `jump land`, `land` and `jump kick end` across the
cast. `Fighter.sectionRoles` therefore sorts them by meaning rather than by exact
name, on whole words:

| Role | Matches |
| ---- | ------- |
| land | *land / landing / end / touchdown / recover* — so `enter crouched block` and `punch start and hold` aren't caught, `and` is not `end` |
| hold | *hold / airbourne / airborne / middle / loop* — both spellings of airborne, because these are hand-typed |
| wind-up | *start / startup / windup / launch / begin* |

Hold is matched before wind-up, because `punch start and hold` is one tag doing
both jobs and it is the held pose that has to survive the air time. A tag whose
name says nothing (`kick`, `punch`) fills whichever role is still empty, earlier
first. A clip tagged with only a hold works too.

**Position used to decide this** — last non-land tag was the hold — and it isn't
safe. The API returns tags in whatever order they were authored, and Shade's
damaged jump and jump kick come back airbourne-first: that sorted her six-frame
airborne hold into the wind-up slot and left her holding a single wind-up frame
for the whole arc. Sorting by name leaves all 24 other tagged clips in the cast
assigned exactly as they were.

**A tagged hold on an aerial always stretches to the air time**, whether or not
its loop or ping-pong box was ticked. Those flags say how a hold *animates*, not
whether it persists, and air time comes from physics and moves with the tuning
sliders — so `animFinished` suppresses "played through" for any airborne fighter
with a hold. Requiring the flag meant Shade's and Fang's jump kicks, both tagged
without it, snapped back to the jump clip a few frames into the arc and landed on
the *jump's* recovery instead of the kick's.

**Only a hold gets its own rate, and it gets it whether or not the analyzer
marked the rate "custom".** That flag only records whether the artist touched the
control; a tag that says 5fps means 5fps. Fang's airborne hold is tagged 5 but
unmarked, so it was falling back to the clip's 46 and ping-ponging four times a
jump.

A per-section fps is what makes a held pose read as held rather than as a loop —
every aerial hold in the set is tagged at 5fps for exactly that. A wind-up or a
landing has to fit around physics instead, so those run at `ANIM_FPS`, the one
dial for how fast the move reads. Fang's replacement jump is the only clip tagged
with a rate on its wind-up (15fps, the sheet's native rate) and honouring it was
plainly wrong:

| phase | honouring the tag rate | at `ANIM_FPS` | Blaze, for scale |
| ----- | ---------------------- | ------------- | ---------------- |
| wind-up | 0.536s, rising to 151px | **0.167s**, to 136px | 0.099s |
| airborne hold | 0.214s | **0.583s** | 0.649s |
| landing | 0.349s | **0.117s** | 0.099s |

Two thirds of a 0.78s arc went on the crouch-to-launch: she was drawn gathering
herself while already three quarters of the way up, and the airborne pose she had
been tagged into barely appeared.

## Source assets

All six fighters came from AutoSprite V3 jobs, with sixteen animations each:

| Fighter | Job ID | Animations |
| ------- | ------ | ---------- |
| Blaze (street brawler) | `afa05ce7-67a9-44d2-a375-ff9dbf681111` | idle, walk, crouch, block, cblock, jump, hit, fall, jab, hpunch, kick, hkick, cpunch, ckick, jump punch, jump kick |
| Shade (kunoichi)       | `3e6cf4b9-99da-48e4-b861-1f08c973aac3` | same sixteen |
| Coral (beach brawler)  | `f357bb44-091f-44f2-be37-0b363fb35847` | same sixteen |
| Viper (jungle merc)    | `134c38d2-7e33-457b-ad98-1b7d1eb090f4` | same sixteen |
| Fang (moonlit werewolf)| `c5eabd50-7980-4dbb-a4bd-590ba331c98e` | same sixteen |
| Nova (combat android)  | `6ad34498-fe55-43a4-a709-8b504ba9757f` | same sixteen |

### Alternate sets

Shade has a second, battered set — job `2af43e62-1291-4330-a2da-30c133c9c0c6`,
built from `assets/sheets/shade-hurt/` and declared in `VARIANTS`
(`tools/build-sprites.mjs`). `COMBAT.damagedAt` swaps her onto it at half health
and back off above it; only the art changes, and it anchors to the *base*
character's neutral so her feet land in the same place through the swap.

It is not a seventh fighter — the roster, the picker and every count still see
six. A variant carries only the clips it has and the loader merges the base set
underneath as fallback, which is how it answers everything the healthy set does
while owning seventeen sheets of its own. Seventeen because the sweep
(`csweep`) is currently hers alone.

Two consequences worth knowing:

- Its clips were generated separately and are rarely the same length as the
  healthy ones, so playback rates key on `char-set` in `ANIM_FPS_BY_CHAR` and
  are checked before the character's own entry. Untuned, her damaged light low
  ran 0.89s — longer than the heavy sweep it is meant to be the quick answer to.
- **Tags are keyed by set, not by character.** `data/anim-sections.json` and
  `tools/pull-anim-sections.mjs` both take `shade-hurt` as a first-class name;
  `animsForSet` in `js/loader.js` resolves it. Tags are applied *before* the
  fallback merge on purpose — a merged variant shares the base set's clip
  objects for everything it doesn't own, so tagging afterwards would write the
  variant's sections onto the healthy clip too.

### Adding a fighter

She is named in more places than is obvious, and half-wiring one is quiet — the
roster checks at the top of `tools/test-moves.mjs` exist to make it loud. In
order:

1. `assets/sheets/<id>/` — the sixteen keyed sheets, named for the anim ids in
   `ANIMS` (`tools/build-sprites.mjs`).
2. `CHARS` in `tools/build-sprites.mjs`, then re-run it.
3. `CHARACTERS` in `js/config.js` — name, tagline, health-bar colour, portrait.
4. `assets/chars/fighter?.png` + a job in `tools/key-portraits.mjs`.
5. A block in `tools/pull-clip-audio.mjs`, then re-run it.
6. Her voice: a `VOICES` entry in `tools/gen-voices.mjs` describing how she
   sounds, her id appended to `ROSTER` there, then `node tools/gen-voices.mjs <id>`
   followed by `node tools/level-voices.mjs`. That is ~15 files and ~29 credits.
   Nothing in `js/audio.js` needs touching — the clip-audio table, the ten attack
   shouts and the reaction pack are all built by looping over `CHARACTERS`, and
   `tools/test-audio.mjs` fails loudly if a fighter is missing a file.
7. `VOICE_PITCH` in `js/audio.js` — optional. It only applies to the fallback
   taken when one of her own files fails to decode.

The opponent is drawn at random from the rest of the roster each match. With two
fighters "the other one" was the only answer; with five, anything fixed is a rut.

The clips ship as 8-column keyed sheets of 512px cells at 15fps (31 or 46 frames;
the jab came off a longer take and keys to 76 on a 10-row sheet). Where the
AutoSprite analyzer UI carried a frame selection or hand-placed hitboxes, the build
honours them — `shade/kick`'s authored punch boxes on frames 12–23 are used as-is.

**Shade's jump kick was replaced** with asset
`9e303b91-3ee6-42ba-a689-bca1108f2bdb`; the original (`2ebc2598-…`) carried
corrupt image data. Same 8×4 / 31-frame grid, re-tagged on the website, so only
the sheet, the atlas and its `anim-sections` entry moved.

**Coral came with two jump kicks.** `1e91873b-…` is the one in the game — it
extends the leg properly; the other (`1193bc66-…`) tucks the knee and reads as a
bicycle kick.

**Four of Coral's clips need regenerating.** The video model didn't follow the
brief on them and they are wired up as-is, so the moves work but don't read
right:

| Clip | What came back |
| ---- | -------------- |
| `jump` | She never leaves the ground. 41 of 46 frames deduped to a near-still — the same failure as Blaze's original idle. |
| `cpunch` | A standing punch. |
| `ckick` | A standing high kick. |
| `cblock` | A standing guard. |

None of her clips are tagged in the analyzer either, so her aerials play straight
through instead of holding the pose for the airtime, and her crouching normals
play the whole take. `ANIM_FPS_BY_CHAR` holds the two crouch attacks at the
full-clip rate meanwhile.

**Viper came with duplicates of two clips and three spares.** In the game:
`ad0c17d5-…` for the jump kick (it extends the leg; `daccd3b2-…` tucks into a
knee) and `0dfa4dfb-…` for the crouched block, which is at least a guard —
`b2cedad1-…` came back as a spinning ground sweep.

Her `jump` is the best of the four, a real crouch-launch-tuck-land, and her
`ckick` is a genuine low kick. `cpunch` and `cblock` are standing versions like
Coral's, and her `crouch` is a lunge rather than a squat. Nothing of hers is
analyzer-tagged either.

**Three clips of hers aren't wired to anything**, because the game has four
attack buttons and they are all spoken for: `08be4491-…` ("kicking attack 1"),
`b2cedad1-…` (the spinning ground sweep) and `daccd3b2-…` (the second jump kick).
Giving them a home means per-character movesets — `MOVES` is shared by the whole
cast today, so a move only one fighter owns would crash the others on
`data.anims[move.anim]`.

**Fang is the one that was properly marked up**, and she is the reference for
what the analyzer buys. Her `crouch`, `cblock`, `jump`, `jumppunch` and `jumpkick`
carry `animSections`, and her `cpunch` / `ckick` carry frame selections — so she
is the only generated fighter whose crouching normals actually crouch (they build
at 193–213px against the others' ~238) and whose jump holds its airborne pose for
the real air time. Traced side by side:

```
fang   jump 14→19 (start) · 24,23,22,21 (airborne hold, ping-pong) · land 25,27,29,39
viper  jump 0→33 straight through the take, no landing phase
```

**Her jump and jump kick were both replaced** (`9700d25f-…` and `d2eeee24-…`);
the originals didn't read well. The new jump keys to 31 frames on a 4-row sheet
where `jump` is 46 on 6 everywhere else, hence the `fang/jump` entry in
`GRID_OVERRIDES`. Both replacements needed a fix in the fighter to work at all —
see *Reading the tags* below.

Two of her clips are tagged but deliberately **not** pulled. `walk` has
`walk start` / `walk loop` sections, and `tickFrame` ignores `animDir` once a clip
has sections — which would break both the reversed retreat walk and the dash,
since both drive the walk clip. `block` has sections too, but no other fighter
does and blockstun would replay the entry each time. Her `jab` and `hit` also
carry frame selections that aren't applied, for the same reason Shade's jab isn't:
it would cut a move that already looks right from ~30 frames to 7.

Her second crouching kick (`1775f2c9-…`, a feral sweep that drops her to all
fours) is a spare like Viper's — untagged, long recovery, and there is only one
crouching-kick slot.

**Nova came with six spare clips**, and the tags settled every choice: two jumps
(the 8×6/46 take is in; `609a385c-…` is the same leap keyed to 31 on a 4-row
sheet, which would have wanted a `GRID_OVERRIDES` entry), two near-identical jump
punches, **three** jump kicks of which only `307afe9a-…` was tagged, and two
crouched sweeping kicks that have nowhere to go — the same orphan case as Viper's.

Her `block` and `cblock` are tagged, so she was the second fighter to get `block`
sections pulled and Fang's were pulled to match. A tagged block plays its entry
then ping-pongs the hold at 5fps, which reads as a guard being held rather than a
frame being clamped.

**Her `crouch` came back static** — three near-identical standing frames, caught
by the build's own `STATIC_MOTION` check. She never ducks when you hold `↓`, even
though her crouching *attacks* are properly crouched (195–214px against 237
standing). That one clip wants regenerating.

**Three of Coral's source MP4s are gone from storage** (`cblock`, `cpunch`,
`ckick` — HTTP 404). The extracted MP3s are in `assets/audio/clip` and the game is
unaffected, but `pull-clip-audio.mjs` can no longer rebuild them; it reports the
failure and leaves the existing files alone rather than treating it as silence.

**Blaze's idle was replaced** with AutoSprite asset
`e2edfd91-f5ee-4f7c-aa30-c04bb655a9e2`, because the original
(`a007cda1-1686-48a1-822d-37241caeb4f6`) rendered as a still. The replacement came
off a 10s / 24fps video and keyed to 151 frames on a 19-row sheet — still 512px
cells resampled to 15fps, so it plays at real speed on the shared `ANIM_FPS`. The
build takes frames 0–138 of it: a video-generated idle never closes its loop
exactly, and 138 is the closest match to frame 0 in the back half. Her neutral
reference and every other clip's anchor came out byte-identical to before the
swap, so nothing else moved.

The stage and the three spectators were generated with GPT Image 2; the spectators
were animated through AutoSprite V3 and keyed with Corridor Key.

## Start screen UI

The logo, the character frames, the mode-button plate and the controls panel in
`assets/ui/` were generated with GPT Image 2 at 2K on a chroma-green background and
keyed to transparent PNGs with Corridor Key. Two rules made that work:

* **No green in the artwork.** Corridor Key removes *any* green, so every prompt
  locks the palette to gold, amber, chrome, magenta and violet. The frame goes
  further and asks for a green *interior* as well, which is what turns it into a
  genuinely hollow frame rather than a picture of one.
* **Never assume `#00FF00`.** These plates key at **`#02a93b`**. Sample the chroma
  from the image border; hardcoding pure green produces solid mats.

`assets/ui/raw/` keeps the green-screen originals and `assets/ui/keyed/` the
full-resolution mattes; the files the game actually loads are downscaled to about
twice their on-screen size (12.2MB → 2.3MB for the set).

Two keying paths exist. `node tools/key-ui.mjs` drives Corridor Key running locally
(`sorcgcs-server` on :8100) for free on the machine's own GPU — it border-samples
the chroma, builds the alpha hint the server requires, and posts `/process`. The
cloud equivalent is `sorceress_parallax_key` (~2 credits per image at 1024px), which
is what the current set was keyed with after the local server stopped responding.

One layout trap worth remembering: `#stage-wrap` zeroes `line-height` to kill the
canvas's inline gap, and `.overlay` inherits it — every line of overlay text then
lands on the one above. `.overlay` sets its own `line-height`.

## Build pipeline

Raw assets are far too heavy to ship straight to a browser (the 24 fighter sheets
alone are 122MB and would need ~526MB of texture memory). `tools/` reprocesses them:

| Script | What it does |
| ------ | ------------ |
| `build-sprites.mjs` | Crops every frame to its animation's union content box, halves it, repacks it, and writes `data/sprites.json` |
| `build-crowd.mjs`   | Same idea for the spectators, baked to their on-screen size |
| `key-portraits.mjs` | Chroma-keys the green-screen portraits for the select screen |
| `shoot.mjs`         | Drives the game in Playwright and captures frames |

```
node tools/build-sprites.mjs
node tools/build-crowd.mjs
node tools/key-portraits.mjs
```

Alongside the atlas, the build emits the data the fight engine needs:

- **per-frame alpha boxes** — hurtboxes match the drawn silhouette
- **anchors** — every clip starts from the same source portrait, so aligning each
  clip's first frame keeps all sixteen animations in register. `walk` and the jump
  family opt out (`ANCHOR` in `js/config.js`) because they carry their own travel
- **hitboxes** — authored boxes where the analyzer has them, otherwise derived from
  how far the silhouette reaches past the neutral stance
- **`playCount`** — the video model holds a pose long after the blow lands, so
  attacks are cut shortly after their last active frame

Two things the build has to special-case, both consequences of AI-generated clips:
held poses are collapsed so attacks snap (idle and walk are exempt — their motion is
too subtle to survive the test), and any attack whose limb never reads as extended
gets a fallback active window so it still deals damage.

## Rendering

The stage renders at 1344×576, exactly half the background's native 2688×1152, which
is also the scale the sprite atlases are baked at — so every frame draws 1:1 with no
resampling, and the canvas is upscaled to the window with nearest-neighbour.

## Layout

```
index.html
css/style.css
js/     config, loader, input, fighter, ai, stage, hud, audio, tuning, actionbar, game
tools/  build + capture scripts
data/   sprites.json, crowd.json, props.json, anim-overrides.json  (generated)
assets/ sheets/ (raw)  atlas/ (packed)  bg/  chars/  crowd/  props/  ui/  audio/
```

## Refining animations on the Canvas

The build guesses an attack's active frames by measuring how far the silhouette
reaches past the neutral stance. That works for grounded attacks (48–66px of
reach) and is weak on aerials, where the limbs stay tucked — `shade/jumpkick`
peaks at **0**, so it falls back to a blind window over the back half of the clip.

The **Sprite Sheet Editor** Canvas tool is how a human answer beats that guess.
It is installed globally (reusable in any project) and renders whatever sheets the
session carries, so it is not StreetBabe-specific:

1. Load it: every animation goes in as an `image` element carrying its grid
   (`cols`, `frameW`, `frameH`, `count`), the game's `fps`, the frames it currently
   plays (`keep`) and the current strike window (`hit`).
2. In the tab: FRAMES mode toggles a frame in and out of playback, STRIKE mode marks
   where the blow connects, and **Lock X / Lock Y** set the clip's anchor mode. The
   preview pins the character the way the game will and reports how far she still
   wanders frame to frame, so a shuffling walk cycle is visible before it ships.
   Shift-click selects a range and right-click **tags** it — `intro`, `loop`,
   `startup`, `active`, `recovery`, `hold` or a custom name — which is how you say
   "these four frames are the walk's wind-up, the rest is the loop". Edits save into
   `.wizardgenie/canvas/session.json` as they happen; the sticky **Copy changes**
   button puts a readable summary of everything you touched on the clipboard.
3. `node tools/apply-canvas-frames.mjs` diffs the session against the current build
   and writes only real changes to `data/anim-overrides.json`.
4. `node tools/build-sprites.mjs` bakes them in.

`blaze/jumpkick` is the first clip authored this way: the aerial's own jump frames
were dropped in the editor, leaving `keep: [2, 12, 17-27]` — 30 frames down to 13,
so the move is just the kick (the fighter is already airborne from the jump clip).
The strike window re-derived to frames 2-5 on the trimmed clip, which is the fully
extended leg.

Overrides are keyed `char/anim` with `keep`, `hit`, `playCount`, `anchor` and `tags`,
the frame lists in the indices the editor showed. Tags land on the built animation as
`anim.tags` (`{ intro: [0,1,2,3], loop: [4,…] }`) and are remapped through any frame
drop, so a clip can play its wind-up once and then loop only the tagged range. Dropped frames are removed before the
atlas is packed and the hit list is mapped through the drop, so picking both at once
still lands right. An `anchor` override is baked into the clip as `anchorMode`, which
`Fighter.frameOffset` prefers over the `ANCHOR` table; the two axes are independent
(`fixed`, `lockX`, `lockY`, `lockXY`).
