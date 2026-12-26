/**
 * STREET BABE audio.
 *
 * One Web Audio graph for every noise the fight makes: four buses (sfx, voice,
 * crowd, music) under a master gain, so music can duck out of the way of a K.O.
 * without touching the punches.
 *
 * Short cues are decoded into buffers at boot and fired with a little random
 * pitch and a pan taken from where they happened on screen - the same punch
 * never sounds twice, and hits land on the side of the arena you can see them
 * on. Music streams from an <audio> element instead, so a three megabyte track
 * doesn't hold up the loading bar.
 *
 * Browsers won't make a sound until the player touches something, so the whole
 * engine stays silent (and remembers what it wanted to play) until unlock().
 */

import { VIEW, ROUND, CHARACTERS } from './config.js';

const SFX_DIR = 'assets/audio/sfx/';
const CLIP_DIR = 'assets/audio/clip/';
const MUSIC_DIR = 'assets/audio/music/';

/** Bus levels. Everything else is relative to these. */
export const MIX = {
  master: 0.95,
  sfx: 0.95,
  voice: 0.9,
  crowd: 0.3,
  music: 0.15,
};

/**
 * Every cue the game can fire.
 *   files  - variants; one is picked at random, never the same one twice running
 *   gain   - level relative to its bus
 *   rate   - random playback-rate range, i.e. how much the pitch wanders
 *   minGap - seconds before this cue may retrigger, so grunts can't machine-gun
 */
const SOUNDS = {
  punchLight:  { bus: 'sfx',   files: ['punch-light.mp3'],  gain: 0.95, rate: [0.93, 1.08] },
  punchHeavy:  { bus: 'sfx',   files: ['punch-heavy.mp3'],  gain: 1.00, rate: [0.94, 1.04] },
  kickLight:   { bus: 'sfx',   files: ['kick-light.mp3'],   gain: 0.95, rate: [0.93, 1.08] },
  kickHeavy:   { bus: 'sfx',   files: ['kick-heavy.mp3'],   gain: 1.00, rate: [0.94, 1.04] },
  block:       { bus: 'sfx',   files: ['block.mp3'],        gain: 0.80, rate: [0.95, 1.06] },
  whooshLight: { bus: 'sfx',   files: ['whoosh-light.mp3'], gain: 0.45, rate: [0.95, 1.12] },
  whooshHeavy: { bus: 'sfx',   files: ['whoosh-heavy.mp3'], gain: 0.55, rate: [0.92, 1.05] },
  land:        { bus: 'sfx',   files: ['land.mp3'],         gain: 0.45, rate: [0.94, 1.08], minGap: 0.08 },
  bodyFall:    { bus: 'sfx',   files: ['body-fall.mp3'],    gain: 1.00, rate: [0.96, 1.04] },
  bell:        { bus: 'sfx',   files: ['bell.mp3'],         gain: 0.65 },
  round1:      { bus: 'voice', files: ['round-1.mp3'],      gain: 1.15 },
  round2:      { bus: 'voice', files: ['round-2.mp3'],      gain: 1.15 },
  roundFinal:  { bus: 'voice', files: ['round-final.mp3'],  gain: 1.15 },
  uiSelect:    { bus: 'sfx',   files: ['ui-select.mp3'],    gain: 0.55 },

  grunt:       { bus: 'voice', files: ['grunt-1.mp3', 'grunt-2.mp3', 'grunt-3.mp3'], gain: 0.9, rate: [0.96, 1.07], minGap: 0.1 },
  groan:       { bus: 'voice', files: ['groan-big.mp3'],    gain: 0.9,  rate: [0.97, 1.04], minGap: 0.5 },
  koCry:       { bus: 'voice', files: ['ko-cry.mp3'],       gain: 1.0 },
  victory:     { bus: 'voice', files: ['victory.mp3'],      gain: 0.85 },
  yellLight:   { bus: 'voice', files: ['yell-light.mp3'],   gain: 0.5,  rate: [0.97, 1.06], minGap: 0.3 },
  yellHeavy:   { bus: 'voice', files: ['yell-heavy.mp3'],   gain: 0.6,  rate: [0.96, 1.04], minGap: 0.3 },

  crowdKo:     { bus: 'crowd', files: ['crowd-ko.mp3'],     gain: 1.6 },
};

const CROWD_LOOP = 'crowd-loop.mp3';

/**
 * Every animation's own soundtrack, lifted out of the AutoSprite clip it was
 * generated with (tools/pull-clip-audio.mjs). These are the sound of *that*
 * motion by *that* fighter, already timed to it - better than anything generated
 * separately, so the hit reactions, the K.O. fall and every clip preview use them.
 */
const CLIP_ANIMS = [
  'idle', 'walk', 'crouch', 'block', 'cblock', 'jump', 'hit', 'fall',
  'hpunch', 'kick', 'hkick', 'jumppunch', 'jumpkick',
  'jab', 'cpunch', 'ckick',
];

// Driven off the roster rather than a list of its own, so adding a fighter to
// CHARACTERS can't leave her silent.
for (const char of Object.keys(CHARACTERS)) {
  for (const anim of CLIP_ANIMS) {
    SOUNDS[`clip:${char}:${anim}`] = {
      bus: 'voice',
      dir: CLIP_DIR,
      files: [`${char}-${anim}.mp3`],
      gain: 0.85,
      minGap: 0.12,
    };
  }
}

const VOICE_DIR = 'assets/audio/voice/';

/**
 * The pitch offset the human cast used to be told apart by, back when they all
 * shared one actress - Viper lowest through Shade highest.
 *
 * Every fighter now has her own recordings for every voice cue, so in an ordinary
 * run this does nothing. It stays as the safety net underneath the packs: if one
 * of her files ever fails to decode, `play` drops back to the shared cue and the
 * offset is what stops that fallback from being audibly Somebody Else.
 */
const VOICE_PITCH = { shade: 1.07, coral: 1.0, viper: 0.88, nova: 1.13, jazz: 1.02, vesper: 0.95, 'jolo-reeves': 0.707107, nvck: 0.594604 };

/**
 * Attack vocalizations, one per move per fighter.
 *
 * The impacts are shared - a punch is a punch, whoever threw it - but the SHOUT
 * is where a fighter's personality lives, and one "light yell" reused across four
 * moves for eight women is how a roster ends up sounding like one person. So each
 * of these is its own recording: a jab is a clipped snap of breath, a heavy kick
 * is a full-chest roar, and the sweep is the most committed noise she makes.
 *
 * The weight picks the level and pitch wander, and names which shared yell stands
 * in for a fighter whose own file is missing. Generated by tools/gen-voices.mjs.
 */
const ATTACK_ANIMS = {
  jab: 'light', hpunch: 'light', kick: 'light', cpunch: 'light', jumppunch: 'light',
  hkick: 'heavy', jumpkick: 'heavy', chpunch: 'heavy', ckick: 'heavy', csweep: 'heavy',
  syllables80: 'heavy',
};

const YELL_TONE = {
  light: { gain: 0.5, rate: [0.97, 1.06] },
  heavy: { gain: 0.6, rate: [0.96, 1.04] },
};

/*
 * All ten cues share one throttle (`gapKey`), which is the point of it: each move
 * gets its own SOUND, but a fighter mixing jabs and kicks is still one throat, and
 * without a shared gap she'd shout over herself on every chain.
 */
for (const [anim, weight] of Object.entries(ATTACK_ANIMS)) {
  const shared = weight === 'heavy' ? 'yellHeavy' : 'yellLight';
  SOUNDS[`yell:${anim}`] = { ...SOUNDS[shared], gapKey: 'yell', minGap: 0.3 };

  for (const char of Object.keys(CHARACTERS)) {
    SOUNDS[`voice:${char}:yell:${anim}`] = {
      bus: 'voice',
      dir: VOICE_DIR,
      files: [`${char}-yell-${anim}.mp3`],
      ...YELL_TONE[weight],
      gapKey: 'yell',
      minGap: 0.3,
    };
  }
}

/**
 * The other half of a voice: what she sounds like when the fight happens to her.
 *
 * Two hurt grunts each rather than one, because a hit lands every few seconds and
 * `pickBuffer` alternates variants - a single grunt reads as a stuck sample.
 */
const REACTIONS = {
  grunt:   { takes: ['grunt-1', 'grunt-2'], gain: 0.9,  rate: [0.96, 1.07], minGap: 0.1 },
  groan:   { takes: ['groan'],              gain: 0.9,  rate: [0.97, 1.04], minGap: 0.5 },
  koCry:   { takes: ['ko-cry'],             gain: 1.0 },
  victory: { takes: ['victory'],            gain: 0.85 },
};

for (const char of Object.keys(CHARACTERS)) {
  for (const [cue, def] of Object.entries(REACTIONS)) {
    SOUNDS[`voice:${char}:${cue}`] = {
      bus: 'voice',
      dir: VOICE_DIR,
      files: def.takes.map((take) => `${char}-${take}.mp3`),
      gain: def.gain,
      rate: def.rate,
      minGap: def.minGap,
    };
  }
}

/**
 * Per-file corrections, where a fighter's pack doesn't have the shape the table
 * above assumed.
 *
 * Fang is the only one, and only for her grunts: hers were generated first and
 * separately and came back with a third usable snarl, which is worth keeping -
 * one more variant is one less chance of hearing the same wolf twice.
 *
 * What used to live here as well were hand-picked gains for her K.O. cry and her
 * victory howl, because those two files came off the generator well off everyone
 * else's level. Those are gone: tools/level-voices.mjs now normalises the whole
 * pack to one loudness before it ships, so the numbers in `REACTIONS` mean what
 * they say and a per-file lift on top would just make her 35% too loud.
 */
const VOICE_OVERRIDES = {
  'jolo-reeves': {
    'yell:syllables80': {
      files: ['jolo-reeves-80syllables.MP3', 'jolo-reeves-80syllables-2.MP3'],
    },
  },
  fang: {
    grunt: { files: ['fang-grunt-1.mp3', 'fang-grunt-2.mp3', 'fang-grunt-3.mp3'] },
  },
};

for (const [char, pack] of Object.entries(VOICE_OVERRIDES)) {
  for (const [cue, patch] of Object.entries(pack)) {
    const key = cue.startsWith('yell:')
      ? `voice:${char}:${cue}`
      : `voice:${char}:${cue}`;
    if (!SOUNDS[key]) SOUNDS[key] = { bus: 'voice', dir: VOICE_DIR };
    Object.assign(SOUNDS[key], patch);
  }
}

/**
 * One fight track per arena, named by the `music` key on its STAGES entry, so a
 * new backdrop brings its own theme without touching the audio engine.
 */
const MUSIC = {
  menu:        `${MUSIC_DIR}menu.mp3`,
  fight:       `${MUSIC_DIR}fight.mp3`,
  fightForest: `${MUSIC_DIR}fight-forest.mp3`,
  // One per arena, keyed from that stage's STAGES entry.
  fightTemple:  `${MUSIC_DIR}fight-temple.mp3`,
  fightBeach:   `${MUSIC_DIR}fight-beach.mp3`,
  fightJungle:  `${MUSIC_DIR}fight-jungle.mp3`,
  fightStation: `${MUSIC_DIR}fight-station.mp3`,
  fightKeep:    `${MUSIC_DIR}fight-keep.mp3`,
};

/*
 * Content-pack audio banks. The tables above are the default (Street Babes)
 * bank; `configureAudioBank` points the engine at a pack's directories and
 * music map and registers per-fighter cues for that pack's roster, so a new
 * pack brings its own sounds without editing this file.
 */
const BANK = {
  sfxDir: SFX_DIR, clipDir: CLIP_DIR, voiceDir: VOICE_DIR,
  crowdLoop: CROWD_LOOP, music: { ...MUSIC },
};

function registerCharacterCues(charId) {
  for (const anim of CLIP_ANIMS) {
    const key = `clip:${charId}:${anim}`;
    if (!SOUNDS[key]) {
      SOUNDS[key] = { bus: 'voice', dir: BANK.clipDir, files: [`${charId}-${anim}.mp3`], gain: 0.85, minGap: 0.12 };
    } else {
      SOUNDS[key].dir = BANK.clipDir;
    }
  }
  for (const [anim, weight] of Object.entries(ATTACK_ANIMS)) {
    const key = `voice:${charId}:yell:${anim}`;
    if (!SOUNDS[key]) {
      SOUNDS[key] = {
        bus: 'voice', dir: BANK.voiceDir, files: [`${charId}-yell-${anim}.mp3`],
        ...YELL_TONE[weight], gapKey: 'yell', minGap: 0.3,
      };
    } else SOUNDS[key].dir = BANK.voiceDir;
  }
  for (const [cue, def] of Object.entries(REACTIONS)) {
    const key = `voice:${charId}:${cue}`;
    if (!SOUNDS[key]) {
      SOUNDS[key] = {
        bus: 'voice', dir: BANK.voiceDir,
        files: def.takes.map((take) => `${charId}-${take}.mp3`),
        gain: def.gain, rate: def.rate, minGap: def.minGap,
      };
    } else SOUNDS[key].dir = BANK.voiceDir;
  }
}

export function configureAudioBank(bank, characterIds = Object.keys(CHARACTERS)) {
  if (bank) {
    if (bank.sfxDir) BANK.sfxDir = bank.sfxDir;
    if (bank.clipDir) BANK.clipDir = bank.clipDir;
    if (bank.voiceDir) BANK.voiceDir = bank.voiceDir;
    if (bank.crowdLoop) BANK.crowdLoop = bank.crowdLoop;
    if (bank.music) BANK.music = { ...bank.music };
  }
  for (const id of characterIds) registerCharacterCues(id);
}

const rand = (lo, hi) => lo + Math.random() * (hi - lo);

class AudioEngine {
  constructor() {
    this.ctx = null;
    this.buffers = new Map();
    this.buses = {};
    this.lastPlayed = new Map();  // cue -> ctx time, for minGap
    this.lastVariant = new Map(); // cue -> index, so variants alternate
    this.muted = false;
    this.unlocked = false;
    this.crowdSource = null;
    this.music = null;            // { name, el, gain }
    this.pendingMusic = null;     // asked for before the first click
    this.pendingCrowd = false;
    this.fired = [];              // recent cue names, newest last - read by tools/test-audio.mjs
  }

  /* ------------------------------------------------------------- graph --- */

  /**
   * Contexts may be created before the player has clicked anything - they just
   * start suspended, which is fine for decoding.
   */
  ensureContext() {
    if (this.ctx) return this.ctx;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;

    this.ctx = new Ctx();
    this.master = this.ctx.createGain();
    this.master.gain.value = MIX.master;
    this.master.connect(this.ctx.destination);

    for (const name of ['sfx', 'voice', 'crowd', 'music']) {
      const g = this.ctx.createGain();
      g.gain.value = MIX[name];
      g.connect(this.master);
      this.buses[name] = g;
    }
    return this.ctx;
  }

  /** Called off the first real input; anything queued up starts here. */
  unlock() {
    this.unlocked = true;
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (!this.muted && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    if (this.pendingMusic) {
      const p = this.pendingMusic;
      this.pendingMusic = null;
      this.playMusic(p);
    }
    if (this.pendingCrowd) {
      this.pendingCrowd = false;
      this.startCrowd();
    }
  }

  /** Push the MIX levels onto the live graph, for the tuning panel's sliders. */
  applyMix() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(t);
    this.master.gain.setTargetAtTime(this.muted ? 0 : MIX.master, t, 0.03);
    for (const name of ['sfx', 'voice', 'crowd', 'music']) {
      this.buses[name].gain.cancelScheduledValues(t);
      this.buses[name].gain.setTargetAtTime(MIX[name], t, 0.03);
    }
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    const t = this.ctx ? this.ctx.currentTime : 0;
    if (this.master && this.master.gain) {
      this.master.gain.cancelScheduledValues(t);
      this.master.gain.setValueAtTime(this.muted ? 0 : MIX.master, t);
    }
    if (this.buses) {
      for (const name of ['sfx', 'voice', 'crowd', 'music']) {
        const g = this.buses[name]?.gain;
        if (!g) continue;
        g.cancelScheduledValues(t);
        g.setValueAtTime(this.muted ? 0 : (MIX[name] ?? 1), t);
      }
    }
    if (this.ctx) {
      if (this.muted && this.ctx.state === 'running') {
        this.ctx.suspend().catch(() => {});
      } else if (!this.muted && this.unlocked && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
    }
    return this.muted;
  }

  toggleMute() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  /* -------------------------------------------------------------- load --- */

  /**
   * Decodes every short cue. A missing file is a warning, not a crash: the fight
   * should still be playable if one clip failed to generate.
   */
  async load(onProgress = () => {}) {
    const ctx = this.ensureContext();
    if (!ctx) return;

    // Cues live in different folders, so the buffer key is the full path.
    const urls = new Set([BANK.sfxDir + BANK.crowdLoop]);
    for (const cue of Object.values(SOUNDS)) {
      for (const f of cue.files) urls.add((cue.dir || BANK.sfxDir) + f);
    }

    let done = 0;
    const total = urls.size;
    // What a complete load looks like, so a test can say "everything decoded"
    // without keeping its own count of the cast's files in step with this one.
    this.expected = total;
    await Promise.all([...urls].map(async (url) => {
      try {
        const res = await fetch(url);
        if (!res.ok) throw new Error(String(res.status));
        this.buffers.set(url, await ctx.decodeAudioData(await res.arrayBuffer()));
      } catch (err) {
        console.warn(`audio: skipped ${url} (${err.message})`);
      }
      onProgress(++done / total);
    }));
  }

  /* --------------------------------------------------------------- sfx --- */

  /**
   * Fire a cue.
   *   x      - world position, for the stereo image
   *   voice  - character id, applies that fighter's pitch offset
   *   delay  - seconds to wait, for layering a grunt behind an impact
   */
  play(name, opts = {}) {
    /*
     * `opts.voice` names the fighter making the noise. If she has her own take on
     * this cue it wins over the shared one - and she isn't pitch-shifted on top,
     * because she is not a copy of the shared actress.
     *
     * `name` stays the logical cue everywhere else: the min-gap and the `fired`
     * log are about "a grunt happened", not about which file it came from.
     */
    const own = opts.voice ? `voice:${opts.voice}:${name}` : null;
    let key = own && SOUNDS[own] ? own : name;
    let cue = SOUNDS[key];
    if (!cue || !this.ctx || this.muted) return null;

    const now = this.ctx.currentTime;
    /*
     * The throttle is per `gapKey` where a cue names one, so all ten attack
     * shouts share a single one - see ATTACK_ANIMS. Everything else throttles
     * under its own logical name.
     */
    const gapKey = cue.gapKey ?? name;
    const gap = cue.minGap ?? 0;
    if (gap && now - (this.lastPlayed.get(gapKey) ?? -Infinity) < gap) return null;

    let buffer = this.pickBuffer(key, cue);
    /*
     * Her own recording exists in the table but not in the buffers, i.e. that one
     * file failed to fetch or decode. Fall the rest of the way to the shared cue
     * rather than letting the moment pass in silence - a fighter whose sweep
     * shout didn't download should still grunt when she sweeps.
     */
    if (!buffer && key !== name && SOUNDS[name]) {
      key = name;
      cue = SOUNDS[name];
      buffer = this.pickBuffer(key, cue);
    }
    if (!buffer) return null;
    this.lastPlayed.set(gapKey, now);

    const src = this.ctx.createBufferSource();
    src.buffer = buffer;

    let rate = cue.rate ? rand(cue.rate[0], cue.rate[1]) : 1;
    if (key === name && opts.voice && VOICE_PITCH[opts.voice]) rate *= VOICE_PITCH[opts.voice];
    src.playbackRate.value = rate * (opts.rate ?? 1);

    const gain = this.ctx.createGain();
    gain.gain.value = (cue.gain ?? 1) * (opts.gain ?? 1);

    let tail = gain;
    if (opts.x !== undefined && this.ctx.createStereoPanner) {
      const pan = this.ctx.createStereoPanner();
      // Two thirds of full width: the arena is wide, but nothing should vanish
      // into one ear.
      pan.pan.value = Math.max(-1, Math.min(1, (opts.x / VIEW.w) * 2 - 1)) * 0.65;
      gain.connect(pan);
      tail = pan;
    }
    tail.connect(this.buses[cue.bus] || this.buses.sfx);
    src.connect(gain);
    src.start(now + (opts.delay ?? 0));

    this.fired.push(name);
    if (this.fired.length > 64) this.fired.shift();
    return src;
  }

  /** Round-robin-ish variant pick: never the same clip twice in a row. */
  pickBuffer(name, cue) {
    const dir = cue.dir || BANK.sfxDir;
    const files = Array.isArray(cue.files) ? cue.files : [];
    const pool = files.map((f) => dir + f).filter((u) => this.buffers.has(u));
    if (!pool.length) return null;
    if (pool.length === 1) {
      this.lastVariant.set(name, 0);
      return this.buffers.get(pool[0]);
    }
    const prev = this.lastVariant.get(name);
    let next;
    if (pool.length === 2) {
      next = prev === 0 ? 1 : 0;
    } else {
      next = Math.floor(Math.random() * pool.length);
      if (next === prev) next = (next + 1) % pool.length;
    }
    this.lastVariant.set(name, next);
    return this.buffers.get(pool[next]);
  }

  /* ------------------------------------------------------------- crowd --- */

  startCrowd() {
    if (!this.ctx || this.crowdSource) return;
    if (!this.unlocked) { this.pendingCrowd = true; return; }
    const buffer = this.buffers.get(BANK.sfxDir + BANK.crowdLoop);
    if (!buffer) return;

    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    const gain = this.ctx.createGain();
    gain.gain.value = 0;
    gain.gain.setTargetAtTime(1, this.ctx.currentTime, 0.8);
    src.connect(gain);
    gain.connect(this.buses.crowd);
    src.start();
    this.crowdSource = { src, gain };
  }

  stopCrowd(fade = 0.6) {
    const c = this.crowdSource;
    if (!c) return;
    this.crowdSource = null;
    this.pendingCrowd = false;
    c.gain.gain.setTargetAtTime(0, this.ctx.currentTime, fade / 3);
    c.src.stop(this.ctx.currentTime + fade);
  }

  /** A short surge, for the moment the crowd sees someone go down. */
  swellCrowd(amount = 2.2, hold = 1.4) {
    if (!this.ctx) return;
    const sfxVol = (typeof this.getSfxVolume === 'function') ? Number(this.getSfxVolume()) : 1;
    if (this.muted || sfxVol <= 0) return;
    const t = this.ctx.currentTime;
    const g = this.buses.crowd.gain;
    const base = Math.min(1, MIX.crowd * sfxVol);
    g.cancelScheduledValues(t);
    g.setTargetAtTime(Math.min(1, base * amount), t, 0.08);
    g.setTargetAtTime(base, t + hold, 0.5);
  }

  /* ------------------------------------------------------------- music --- */

  playMusic(name, { fade = 1.2 } = {}) {
    const src = BANK.music[name];
    if (!src) return;
    if (this.music?.name === name) return;
    if (!this.unlocked) { this.pendingMusic = { name, fade }; return; }
    const ctx = this.ensureContext();
    if (!ctx) return;

    this.stopMusic(fade * 0.6);

    const el = new Audio(src);
    el.loop = true;
    el.crossOrigin = 'anonymous';
    const node = ctx.createMediaElementSource(el);
    const gain = ctx.createGain();
    gain.gain.value = 0;
    node.connect(gain);
    gain.connect(this.buses.music);
    gain.gain.setTargetAtTime(1, ctx.currentTime, fade / 3);

    el.play().catch(() => { /* still blocked; the next gesture will retry */ });
    this.music = { name, el, gain };
  }

  stopMusic(fade = 0.8) {
    const m = this.music;
    if (!m) return;
    this.music = null;
    this.pendingMusic = null;
    m.gain.gain.cancelScheduledValues(this.ctx.currentTime);
    m.gain.gain.setTargetAtTime(0, this.ctx.currentTime, fade / 3);
    window.setTimeout(() => { m.el.pause(); m.el.src = ''; }, fade * 1000 + 120);
  }

  /** Pull the track down under a K.O. so the vocal and the crowd carry it. */
  duckMusic(amount = 0.25, hold = 1.6) {
    if (!this.ctx) return;
    const musicVol = (typeof this.getMusicVolume === 'function') ? Number(this.getMusicVolume()) : 1;
    const t = this.ctx.currentTime;
    const g = this.buses.music.gain;
    g.cancelScheduledValues(t);
    if (this.muted || musicVol <= 0) {
      g.setTargetAtTime(0, t, 0.03);
      return;
    }
    const base = Math.min(1, MIX.music * musicVol);
    g.setTargetAtTime(base * amount, t, 0.06);
    g.setTargetAtTime(base, t + hold, 0.6);
  }
}

export const audio = new AudioEngine();

/* ------------------------------------------------------------ game cues --- */

/**
 * Which impact a move makes, and how hard it swings.
 *
 * `yell` names that move's own vocalization - `yell:hkick` resolves to this
 * fighter's heavy-kick roar, and only falls back to the shared yell if hers is
 * missing (see ATTACK_ANIMS and `play`).
 */
const MOVE_SOUND = {
  syllables80: { impact: 'punchHeavy', whoosh: 'whooshHeavy', yell: 'yell:syllables80', yellChance: 0.9 },
  /*
   * These chances all went up when the shouts stopped being shared.
   *
   * The old numbers were holding back one repeated yell-light, and the thing that
   * grates about a voice in a fighting game is repetition, not frequency. With
   * every move carrying its own take - and the jab's now a clipped snap of breath
   * rather than a full shout - the cast can afford to be much louder about it.
   * The 0.3s throttle they all share still stops a chain turning into a monologue.
   */
  jab:       { impact: 'punchLight', whoosh: 'whooshLight', yell: 'yell:jab',       yellChance: 0.3 },
  hpunch:    { impact: 'punchLight', whoosh: 'whooshLight', yell: 'yell:hpunch',    yellChance: 0.5 },
  kick:      { impact: 'kickLight',  whoosh: 'whooshLight', yell: 'yell:kick',      yellChance: 0.5 },
  hkick:     { impact: 'kickHeavy',  whoosh: 'whooshHeavy', yell: 'yell:hkick',     yellChance: 0.85 },
  jumppunch: { impact: 'punchHeavy', whoosh: 'whooshLight', yell: 'yell:jumppunch', yellChance: 0.6 },
  jumpkick:  { impact: 'kickHeavy',  whoosh: 'whooshHeavy', yell: 'yell:jumpkick',  yellChance: 0.7 },
  cpunch:    { impact: 'punchLight', whoosh: 'whooshLight', yell: 'yell:cpunch',    yellChance: 0.45 },
  // A committed, long-reach strike, so it sounds like the heavy it is.
  chpunch:   { impact: 'punchHeavy', whoosh: 'whooshHeavy', yell: 'yell:chpunch',   yellChance: 0.65 },
  ckick:     { impact: 'kickHeavy',  whoosh: 'whooshHeavy', yell: 'yell:ckick',     yellChance: 0.6 },
  // The sweep is the most committed thing in the set, so it shouts nearly every
  // time. No clip audio of its own - there is no baked mp3 for it (see CLIP_ANIMS).
  csweep:    { impact: 'kickHeavy',  whoosh: 'whooshHeavy', yell: 'yell:csweep',    yellChance: 0.85 },
};

/** The swing itself: air, plus a shout on the committed moves. */
export function playSwing(anim, fighter) {
  const s = MOVE_SOUND[anim];
  if (!s) return;
  audio.play(s.whoosh, { x: fighter.x });
  if (Math.random() < s.yellChance) {
    audio.play(s.yell, { x: fighter.x, voice: fighter.id, delay: 0.02 });
  }
}

/**
 * A connected hit: the impact, then the victim's voice a frame or two later so
 * you hear the strike land before she reacts to it.
 */
export function playHit(anim, damage, guarded, attacker, defender) {
  const x = (attacker.x + defender.x) / 2;
  if (guarded) {
    audio.play('block', { x });
    audio.play('grunt', { x: defender.x, voice: defender.id, gain: 0.4, delay: 0.05 });
    return;
  }

  // A finishing blow lands harder, and playKO already owns her voice.
  const ko = defender.defeated;
  const s = MOVE_SOUND[anim];
  audio.play(s?.impact || 'punchLight', { x, gain: (0.85 + damage / 90) * (ko ? 1.15 : 1) });
  // The big ones get a second layer underneath for weight.
  if (damage >= 14 || ko) audio.play('punchHeavy', { x, gain: 0.5, rate: 0.85, delay: 0.01 });
  if (ko) return;

  // Her reaction is the hit clip's own audio; the generated groan is kept for the
  // heavy blows, where it adds weight the clip alone doesn't carry.
  const delay = 0.04 + Math.random() * 0.03;
  playClip(defender.id, 'hit', defender.x, { delay, gain: 0.9 });
  if (damage >= 14 && Math.random() < 0.5) {
    audio.play('groan', { x: defender.x, voice: defender.id, delay: delay + 0.05, gain: 0.7 });
  }
}

/**
 * The animation's own soundtrack, for this character. Falls back silently when a
 * clip has none, so a missing file never breaks the moment.
 */
export function playClip(charId, anim, x, opts = {}) {
  return audio.play(`clip:${charId}:${anim}`, { x, ...opts });
}

/** Someone just lost the round: cry, collapse, and the crowd goes up. */
export function playKO(fighter) {
  // A beat behind the punch that did it.
  audio.play('koCry', { x: fighter.x, voice: fighter.id, delay: 0.07 });
  // The fall clip's own audio carries the collapse; the generic thud backs it up.
  playClip(fighter.id, 'fall', fighter.x, { delay: 0.12, gain: 1 });
  audio.play('bodyFall', { x: fighter.x, gain: 0.7, delay: 0.3 });
  audio.play('crowdKo', { delay: 0.35 });
  audio.swellCrowd();
  audio.duckMusic();
}

export function playLanding(fighter) {
  audio.play('land', { x: fighter.x });
}

/**
 * Where the word "FIGHT!" lands inside the announcer clips, measured off the
 * audio itself (the shout starts at 2.2-2.4s in all three).
 */
const ANNOUNCE_FIGHT_AT = 2.3;

/**
 * The announcer calls the round. The clip is delayed so its "FIGHT!" lands on
 * the FIGHT banner rather than near it - and it stays lined up if the intro
 * pause is retuned, as long as the pause is at least as long as the run-up.
 */
export function playRoundCall(number, isFinal) {
  const cue = isFinal ? 'roundFinal' : (number >= 2 ? 'round2' : 'round1');
  audio.play(cue, { delay: Math.max(0, ROUND.startDelay - ANNOUNCE_FIGHT_AT) });
}

const SFB_VOL_KEY = 'sfb_volumes_v1';
const sfbFallbackGain = { master: 0.95, sfx: 0.95, music: 0.15 };

function sfbGainObj() {
  return (typeof BUS_GAIN === 'object' && BUS_GAIN) ? BUS_GAIN : sfbFallbackGain;
}

function sfbLoadVolumes() {
  try {
    const saved = JSON.parse(localStorage.getItem(SFB_VOL_KEY) || 'null');
    const g = sfbGainObj();
    if (saved && typeof saved === 'object') {
      if (typeof saved.music === 'number') g.music = Math.max(0, Math.min(1, saved.music));
      if (typeof saved.sfx === 'number') g.sfx = Math.max(0, Math.min(1, saved.sfx));
    }
  } catch (_) {}
}
sfbLoadVolumes();

if (typeof audio === 'object' && audio) {
  audio.getMusicVolume = () => sfbGainObj().music ?? 0.15;
  audio.getSfxVolume = () => sfbGainObj().sfx ?? 0.95;
  audio.setMusicVolume = (v) => {
    const val = Math.max(0, Math.min(1, Number(v) || 0));
    const gObj = sfbGainObj();
    gObj.music = val;
    try {
      const el = audio.musicEl || audio.musicAudio || audio.bgm;
      if (el && 'volume' in el) el.volume = val * (gObj.master ?? 1);
      const g = audio.buses?.music || audio.gains?.music || audio.musicGain;
      if (g?.gain) { const t = audio.ctx?.currentTime ?? 0; g.gain.cancelScheduledValues?.(t); g.gain.value = val; }
    } catch (_) {}
    try {
      const cur = JSON.parse(localStorage.getItem(SFB_VOL_KEY) || '{}');
      localStorage.setItem(SFB_VOL_KEY, JSON.stringify({ ...cur, music: val }));
    } catch (_) {}
  };
  audio.setSfxVolume = (v) => {
    const val = Math.max(0, Math.min(1, Number(v) || 0));
    const gObj = sfbGainObj();
    gObj.sfx = val;
    try {
      for (const name of ['sfx', 'crowd']) {
        const g = audio.buses?.[name] || audio.gains?.[name];
        if (g?.gain) { const t = audio.ctx?.currentTime ?? 0; g.gain.cancelScheduledValues?.(t); g.gain.value = name === 'sfx' ? val : Math.min(1, val * 0.9); }
      }
    } catch (_) {}
    try {
      const cur = JSON.parse(localStorage.getItem(SFB_VOL_KEY) || '{}');
      localStorage.setItem(SFB_VOL_KEY, JSON.stringify({ ...cur, sfx: val }));
    } catch (_) {}
  };
}

/* === SFB_MUTE_JOLO_NVCK_VOICES === */
if (typeof audio !== 'undefined' && audio && typeof audio.play === 'function' && !audio.__sfbMuteJoloNvck) {
  const __origPlay = audio.play.bind(audio);
  audio.__sfbMuteJoloNvck = true;
  audio.play = function (name, opts = {}) {
    if (typeof name === 'string') {
      const isTargetVoice = name.startsWith('voice:jolo-reeves:') || name.startsWith('voice:nvck:');
      const isEightySyllables = name.includes('syllables80');
      if (isTargetVoice && !isEightySyllables) return;
    }
    if (opts && (opts.voice === 'jolo-reeves' || opts.voice === 'nvck')) {
      return;
    }
    return __origPlay(name, opts);
  };
}
/* === END_SFB_MUTE_JOLO_NVCK_VOICES === */





/* === SFB_HARD_MUTE_VOICE_GUARD === */
if (typeof audio !== 'undefined' && audio && !audio.__sfbHardMuteGuard) {
  audio.__sfbHardMuteGuard = true;
  const __origSetMuted = audio.setMuted ? audio.setMuted.bind(audio) : null;
  audio.setMuted = function (m) {
    const res = __origSetMuted ? __origSetMuted(m) : (audio.muted = Boolean(m));
    if (audio.muted && audio.buses && audio.buses.voice && audio.buses.voice.gain) {
      const t = audio.ctx ? audio.ctx.currentTime : 0;
      audio.buses.voice.gain.cancelScheduledValues?.(t);
      audio.buses.voice.gain.setValueAtTime(0, t);
    }
    return res;
  };
}
/* === END_SFB_HARD_MUTE_VOICE_GUARD === */

/* === SFB_VOICE_VOLUME_API === */
if (typeof audio === 'object' && audio) {
  const __sfbVoiceObj = () => (typeof sfbGainObj === 'function' ? sfbGainObj() : MIX);
  try {
    const __savedVol = JSON.parse(localStorage.getItem(SFB_VOL_KEY) || 'null');
    if (__savedVol && typeof __savedVol.voice === 'number') {
      const v = Math.max(0, Math.min(1.5, __savedVol.voice));
      MIX.voice = v;
      __sfbVoiceObj().voice = v;
    }
  } catch (_) {}

  audio.getVoiceVolume = () => {
    const g = __sfbVoiceObj();
    const v = (typeof g.voice === 'number') ? g.voice : (MIX.voice ?? 0.9);
    return Math.max(0, Math.min(1.5, v));
  };

  audio.setVoiceVolume = (v) => {
    const val = Math.max(0, Math.min(1.5, Number(v)));
    const safeVal = Number.isFinite(val) ? val : 0;
    MIX.voice = safeVal;
    __sfbVoiceObj().voice = safeVal;
    try {
      const bus = audio.buses?.voice || audio.gains?.voice;
      if (bus?.gain) {
        const t = audio.ctx?.currentTime ?? 0;
        bus.gain.cancelScheduledValues?.(t);
        bus.gain.setValueAtTime(audio.muted ? 0 : safeVal, t);
      }
    } catch (_) {}
    try {
      const cur = JSON.parse(localStorage.getItem(SFB_VOL_KEY) || '{}');
      localStorage.setItem(SFB_VOL_KEY, JSON.stringify({ ...cur, voice: safeVal }));
    } catch (_) {}
    return safeVal;
  };
}
/* === END_SFB_VOICE_VOLUME_API === */




