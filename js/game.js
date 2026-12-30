import {
  VIEW, GROUND_Y, ROUND, PHYSICS, COMBAT, MOVES, CHARACTERS, BOUNDS, ACTIONS, STAGES,
} from './config.js';
import { loadAll } from './loader.js';
import { Fighter, overlaps, clamp, separate } from './fighter.js';
import { Input, resolveStance, EMPTY_INTENT, isTyping } from './input.js';
import { CPU } from './ai.js';
import { Stage } from './stage.js';
import { HUD } from './hud.js';
import { ActionBar } from './actionbar.js';
import { audio, playHit, playRoundCall } from './audio.js';
import { tuning } from './tuning.js';
// Recording rig, not game code - see the strip-out note at the top of demo.js.
import { Demo, swapCharacter } from './demo.js';
import { PortraitPlayer } from './portrait.js';

const syllables80Waves = [];
const syllables80Queues = new Map();
const syllables80Bursts = [];
const syllables80Blood = [];

let joloSyllables80Audio = null;
let joloSyllables80Ctx = null;
let joloSyllables80Buf = null;
const JOLO_SYLLABLES80_GAIN = 1.5;

const JOLO_SYLLABLES80_URLS = [
  'assets/audio/voice/jolo-reeves-80syllables.MP3',
  'assets/audio/voice/jolo-reeves-80syllables-2.MP3',
];
const joloSyllables80Bufs = [];
const joloSyllables80Audios = [];
let joloSyllables80LastIdx = -1;

const NVCK_HOPIN_URLS = [
  'assets/audio/voice/nvck-hopin-1.MP3',
  'assets/audio/voice/nvck-hopin-2.MP3',
];
const nvckHopinBufs = [null, null];
let nvckHopinCycleIdx = 0;
const NVCK_HOPIN_GAIN = 1.5;
let nvckHopinCtx = null;
// using nvckHopinBufs array
let nvckHopinAudio = null;
let nvckHopinSource = null;
let nvckHopinActive = false;
let nvckHopinToken = 0;

function stopNvckHopinVoice() {
  window.stopNvckHopinVoice = stopNvckHopinVoice;
  nvckHopinToken++;
  nvckHopinActive = false;
  try {
    if (nvckHopinSource) {
      nvckHopinSource.onended = null;
      nvckHopinSource.stop(0);
      nvckHopinSource.disconnect();
    }
  } catch (_) {}
  nvckHopinSource = null;
  try {
    if (nvckHopinAudio) {
      nvckHopinAudio.pause();
      nvckHopinAudio.currentTime = 0;
    }
  } catch (_) {}
}

function playNvckHopinVoice() {
  const token = ++nvckHopinToken;
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (AudioCtx) {
      if (!nvckHopinCtx) nvckHopinCtx = new AudioCtx();
      if (nvckHopinCtx.state === 'suspended') { nvckHopinCtx.resume().then(() => { if (nvckHopinBuf) playBuf(nvckHopinBuf); }).catch(() => {}); }
      const playBuf = (buf) => {
        if (!buf) return false;
        stopNvckHopinVoice();
        const src = nvckHopinCtx.createBufferSource();
        src.buffer = buf;
        const gain = nvckHopinCtx.createGain();
        gain.gain.value = NVCK_HOPIN_GAIN;
        src.connect(gain);
        gain.connect(nvckHopinCtx.destination);
        nvckHopinSource = src;
        nvckHopinActive = true;
        src.onended = () => {
          if (nvckHopinSource === src) nvckHopinSource = null;
          nvckHopinActive = false;
        };
        src.start(0);
        return true;
      };
      const idx = nvckHopinCycleIdx++ % NVCK_HOPIN_URLS.length; const url = NVCK_HOPIN_URLS[idx]; if (nvckHopinBufs[idx] && playBuf(nvckHopinBufs[idx])) return;
      fetch(url)
        .then((r) => (r.ok ? r.arrayBuffer() : null))
        .then((ab) => (ab ? nvckHopinCtx.decodeAudioData(ab) : null))
        .then((buf) => {
          nvckHopinBufs[idx] = buf;
          if (token !== nvckHopinToken) return;
          playBuf(buf);
        })
        .catch(() => {});
      return;
    }
  } catch (_) {}

  try {
    if (!nvckHopinAudio) {
      nvckHopinAudio = new Audio(url);
      nvckHopinAudio.preload = 'auto';
    }
    nvckHopinAudio.volume = Math.min(1, NVCK_HOPIN_GAIN * 0.6);
    nvckHopinAudio.currentTime = 0;
    nvckHopinAudio.play().catch(() => {});
  } catch (_) {}
}

async function playJoloSyllables80Voice() {
  try {
    const sfxVol = (typeof audio?.getSfxVolume === 'function') ? audio.getSfxVolume() : 0.95;
    const voiceVol = (typeof audio?.getVoiceVolume === 'function') ? audio.getVoiceVolume() : 1;
    const muted = (typeof audio?.isMuted === 'function') ? audio.isMuted() : false;
    if (muted) return;

    const nextIdx = (joloSyllables80LastIdx + 1) % JOLO_SYLLABLES80_URLS.length;
    joloSyllables80LastIdx = nextIdx;
    const url = JOLO_SYLLABLES80_URLS[nextIdx];

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (AudioCtx) {
      if (!joloSyllables80Ctx) joloSyllables80Ctx = new AudioCtx();
      if (joloSyllables80Ctx.state === 'suspended') await joloSyllables80Ctx.resume();
      if (!joloSyllables80Bufs[nextIdx]) {
        const res = await fetch(url);
        const arr = await res.arrayBuffer();
        joloSyllables80Bufs[nextIdx] = await joloSyllables80Ctx.decodeAudioData(arr);
      }
      const buf = joloSyllables80Bufs[nextIdx];
      if (!buf) return;

      const src = joloSyllables80Ctx.createBufferSource();
      src.buffer = buf;

      const comp = joloSyllables80Ctx.createDynamicsCompressor();
      comp.threshold.value = -8;
      comp.knee.value = 12;
      comp.ratio.value = 6;

      const gain = joloSyllables80Ctx.createGain();
      gain.gain.value = Math.max(0, sfxVol * voiceVol * JOLO_SYLLABLES80_GAIN);

      src.connect(gain);
      gain.connect(comp);
      comp.connect(joloSyllables80Ctx.destination);

      src.start();
      return;
    }

    if (!joloSyllables80Audios[nextIdx]) {
      const el = new Audio(url);
      el.preload = 'auto';
      joloSyllables80Audios[nextIdx] = el;
    }
    const clip = joloSyllables80Audios[nextIdx].cloneNode();
    clip.volume = Math.max(0, Math.min(1, sfxVol * voiceVol));
    clip.play().catch(() => {});
  } catch (_) {}
}
function queueSyllables80(fighter) {
  if (!fighter || fighter.id !== 'jolo-reeves') return;
  const move = MOVES.eightySyllables;
  if (!move) return;
  if (!fighter.startAttack('eightySyllables')) return;
  playJoloSyllables80Voice();
  // audio.play('voice:jolo-reeves:yell:syllables80'); // handled by playJoloSyllables80Voice()
  const cfg = move.projectile || { speed: 540, count: 3, spacing: 0.08, w: 54, h: 38, offsetY: -96 };
  const dir = fighter.facing || 1;
  const list = syllables80Queues.get(fighter) || [];
  const startDelay = cfg.startDelay ?? 0.22;
  for (let i = 0; i < cfg.count; i++) {
    const total = Math.max(1, cfg.count || 1);
    const t = total > 1 ? i / (total - 1) : 0;
    const waveScale = 1.45 - t * 0.8; // starts big (1.45), tapers down (0.65)
    list.push({ delay: startDelay + (i * cfg.spacing), dir, cfg, waveScale, waveIdx: i });
  }
  syllables80Queues.set(fighter, list);
}

let syllables80NoiseBuf = null;
function playSyllables80WindSlice(waveScale = 1) {
  try {
    const muted = (typeof audio?.isMuted === 'function') ? audio.isMuted() : false;
    if (muted) return;
    const sfxVol = (typeof audio?.getSfxVolume === 'function') ? audio.getSfxVolume() : 0.95;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    if (!joloSyllables80Ctx) joloSyllables80Ctx = new AudioCtx();
    const ctx = joloSyllables80Ctx;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});

    if (!syllables80NoiseBuf) {
      const len = Math.floor(ctx.sampleRate * 0.22);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1);
      syllables80NoiseBuf = buf;
    }

    const src = ctx.createBufferSource();
    src.buffer = syllables80NoiseBuf;
    src.playbackRate.value = 0.95 + Math.random() * 0.25;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    const baseFreq = 1200 + waveScale * 550 + Math.random() * 300;
    filter.Q.value = 1.1;
    const now = ctx.currentTime;
    filter.frequency.setValueAtTime(baseFreq * 0.7, now);
    filter.frequency.exponentialRampToValueAtTime(baseFreq * 1.9, now + 0.04);
    filter.frequency.exponentialRampToValueAtTime(baseFreq * 0.6, now + 0.16);

    const gain = ctx.createGain();
    const peak = Math.max(0.01, Math.min(0.45, sfxVol * 0.35 * (0.75 + waveScale * 0.25)));
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peak, now + 0.018);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.17);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
    src.stop(now + 0.18);
  } catch (_) {}
}


function __play80JumpKickSound(attacker, defender, guarded = false, waveScale = 1) {
  const s = Math.max(0.18, Math.min(1.0, Number.isFinite(waveScale) ? waveScale : 1));
  const volMult = Math.pow(s, 1.35);
  const audioObj = (typeof audio !== 'undefined' && audio) ? audio : (window.audio || null);
  const busGain = (typeof BUS_GAIN === 'object' && BUS_GAIN) ? BUS_GAIN : null;
  const prevSfx = busGain && typeof busGain.sfx === 'number' ? busGain.sfx : null;
  const prevMaster = busGain && typeof busGain.master === 'number' ? busGain.master : null;
  const prevAudioSfx = audioObj && typeof audioObj.sfxVolume === 'number' ? audioObj.sfxVolume : null;

  try {
    if (busGain && prevSfx !== null) busGain.sfx = prevSfx * volMult;
    if (audioObj && prevAudioSfx !== null) audioObj.sfxVolume = prevAudioSfx * volMult;

    const baseDamage = (typeof MOVES !== 'undefined' && MOVES.eightySyllables?.damage) ? MOVES.eightySyllables.damage : 14;
    const damage = Math.max(1, Math.round(baseDamage * volMult));
    if (typeof playHit === 'function') {
      playHit('jumpkick', damage, !!guarded, attacker, defender);
      return true;
    }
    const x = (defender && Number.isFinite(defender.x)) ? defender.x : 0;
    if (audioObj && typeof audioObj.play === 'function') {
      audioObj.play('kickHeavy', { x, guarded: !!guarded });
      return true;
    }
  } catch (_) {}
  finally {
    if (busGain && prevSfx !== null) busGain.sfx = prevSfx;
    if (busGain && prevMaster !== null) busGain.master = prevMaster;
    if (audioObj && prevAudioSfx !== null) audioObj.sfxVolume = prevAudioSfx;
  }
  return false;
}
function spawnSyllables80Blood(x, y, dir = 1, waveScale = 1) {
  const scale = Math.min(1.4, Math.max(0.7, waveScale));
  const count = Math.max(10, Math.round(14 * scale));
  const sign = dir >= 0 ? 1 : -1;
  for (let i = 0; i < count; i++) {
    const isMist = i % 3 === 0;
    const angle = (Math.random() - 0.5) * 2.35 + (sign < 0 ? Math.PI : 0);
    const speed = (isMist ? 75 : 155) + Math.random() * (isMist ? 130 : 250) * (0.75 + scale * 0.25);
    syllables80Blood.push({
      x: x + (Math.random() - 0.5) * 14,
      y: y + (Math.random() - 0.5) * 18,
      vx: Math.cos(angle) * speed + sign * (45 + Math.random() * 80),
      vy: Math.sin(angle) * speed - (95 + Math.random() * 90),
      r: (isMist ? 1.5 + Math.random() * 1.8 : 2.8 + Math.random() * 3.6) * Math.min(1.35, Math.max(0.8, scale)),
      mist: isMist,
      age: 0,
      life: 0.24 + Math.random() * 0.12,
      __born: performance.now(),
    });
  }
}
function spawnHitBloodSplatter(x, y, dir = 1, scale = 0.55) {
  if (!Array.isArray(syllables80Blood)) return;
  const s = Math.max(0.35, Math.min(0.85, scale));
  const count = Math.max(3, Math.round(5 * s));
  const sign = dir >= 0 ? 1 : -1;
  const now = performance.now();
  for (let i = 0; i < count; i++) {
    const angle = (Math.random() - 0.5) * 1.9 + (sign < 0 ? Math.PI : 0);
    const speed = (65 + Math.random() * 110) * (0.7 + s * 0.4);
    syllables80Blood.push({
      x: x + (Math.random() - 0.5) * 8,
      y: y + (Math.random() - 0.5) * 10,
      vx: Math.cos(angle) * speed + sign * (20 + Math.random() * 35),
      vy: Math.sin(angle) * speed - (35 + Math.random() * 45),
      r: (1.2 + Math.random() * 1.4) * s,
      mist: i % 2 === 1,
      age: 0,
      life: 0.16 + Math.random() * 0.08,
      __born: now,
    });
  }
}
window.spawnHitBloodSplatter = spawnHitBloodSplatter;



function __syllables80MouthX(fighter) {
  const baseX = (fighter && Number.isFinite(fighter.x)) ? fighter.x : 0;
  const dir = (fighter && (fighter.facing === -1 || fighter.dir === -1)) ? -1 : 1;
  return baseX + dir * 36; // __mouthXOffset
}
function __syllables80MouthY(fighter) {
  const baseY = (fighter && Number.isFinite(fighter.y)) ? fighter.y : 0;
  const h = (fighter && Number.isFinite(fighter.h)) ? fighter.h : ((fighter && Number.isFinite(fighter.height)) ? fighter.height : 140);
  const crouchMult = (fighter && (fighter.crouching || fighter.state === 'crouch')) ? 0.78 : 1.0;
  return baseY - h * 0.98 * crouchMult; // __mouthYOffset
}
function updateSyllables80(dt, fighters) {
  const safeDt = Number.isFinite(dt) ? Math.min(dt, 0.05) : 0;
  if (window.__syllables80Pressed) {
    window.__syllables80Pressed = false;
    const p1 = fighters?.[0];
    const p2 = fighters?.[1];
    const roundActive = (typeof state === 'undefined')
      ? true
      : (state.phase === 'fight' || state.phase === 'active' || (!state.phase && !state.intro && !state.roundOver));
    console.log('[syllables80-p1]', p1?.id, p1?.state, p1?.anim, { roundActive, phase: state?.phase });
    if (!p1 || !roundActive || p1.defeated || p2?.defeated) {
      // Ignore special inputs before the match officially starts.
    }
    else if (p1.id === 'jolo-reeves') queueSyllables80(p1);
    else if (p1.id === 'nvck') {
      const hopinBusy =
        p1.anim === 'hopin' ||
        p1.currentMove === 'hopIn' ||
        (p1.state === 'attack' && p1.anim === 'hopin');
      if (hopinBusy) return;
      let ok = p1.startAttack('hopIn');
      playNvckHopinVoice();
      if (!ok && p1.data?.anims?.hopin) {
        p1.move = MOVES.hopIn;
        p1.hasHit = false;
        p1.attackStarted = true;
        p1.setState('attack', 'hopin');
        p1.vx = 0;
        ok = true;
      }
      console.log('[hopIn] forced:', ok, { state: p1.state, anim: p1.anim, hasHopin: Boolean(p1.data?.anims?.hopin) });
    }
  }

  for (const fighter of (fighters || [])) {
    const queue = syllables80Queues.get(fighter);
    if (!queue || !queue.length) continue;
    for (let i = queue.length - 1; i >= 0; i--) {
      const item = queue[i];
      item.delay -= safeDt;
      if (item.delay <= 0) {
        const cfg = item.cfg;
        syllables80Waves.push({
          owner: fighter,
          dir: item.dir,
          x: __syllables80MouthX(fighter),
          y: __syllables80MouthY(fighter),
          vx: item.dir * cfg.speed,
          w: cfg.w,
          h: cfg.h,
          scale: item.waveScale ?? 1,
          age: 0,
          life: 1.4,
          hit: false,
          damage: MOVES.eightySyllables?.damage ?? 8,
          hitstun: MOVES.eightySyllables?.hitstun ?? 0.22,
        });
        queue.splice(i, 1);
      }
    }
  }

  for (let i = syllables80Waves.length - 1; i >= 0; i--) {
    const w = syllables80Waves[i];
    w.age = (w.age || 0) + safeDt;
    w.x += w.vx * safeDt;

    const foe = (fighters || []).find((f) => f && f !== w.owner);
    if (foe && !w.hit && (foe.graceTimer ?? 0) <= 0) {
      const dir = w.dir || (w.vx >= 0 ? 1 : -1);
      const halfW = (w.w || 54) * 0.75;
      const left = Math.min(w.x - halfW, w.x + dir * (w.w || 54));
      const right = Math.max(w.x + halfW, w.x + dir * (w.w || 54));
      const withinX = foe.x + 56 >= left && foe.x - 56 <= right;
      const withinY = w.y >= foe.y - 170 && w.y <= foe.y + 30;
      if (withinX && withinY) {
        w.hit = true;
      playSyllables80WindSlice(w.scale ?? 1);
        try {
          const guarded = Boolean(foe.blocking && !foe.airborne &&
            Math.sign((w.owner?.x ?? (foe.x - dir * 40)) - foe.x) === foe.facing);
          const fromDir = Math.sign(foe.x - (w.owner?.x ?? (foe.x - dir * 40))) || dir;
          const waveDmg = (w.damage ?? 0) * (COMBAT.specialDamageScale ?? 1);
          if (typeof foe.hurt === 'function') {
            foe.hurt(waveDmg, w.hitstun, fromDir, guarded, false);
            __play80JumpKickSound((typeof w !== 'undefined' && w && w.attacker) ? w.attacker : (w && w.owner ? w.owner : null), foe, guarded, (typeof w?.scale === 'number') ? w.scale : Math.max(0.2, 1 - (w?.index ?? 0) * 0.08));
          } else if (typeof foe.health === 'number') {
            foe.health = Math.max(0, foe.health - waveDmg);
          } else {
            foe.hp = Math.max(0, (foe.hp ?? 100) - w.damage);
          }
          if (typeof spawnImpact === 'function') {
            spawnImpact(foe.x - fromDir * 24, w.y, guarded);
          } else if (audio && typeof audio.play === 'function') {
            audio.play(guarded ? 'block' : 'heavy');
          }
        } catch (_) {}
        spawnSyllables80Blood(foe.x - dir * 28, w.y, dir, w.scale ?? 1);
        syllables80Bursts.push({ x: foe.x - dir * 28, y: w.y, dir, age: 0, life: 0.14 });
        syllables80Waves.splice(i, 1);
        continue;
      }
    }

    if (w.hit || w.age >= w.life || w.x < -120 || w.x > (VIEW?.w ?? 1280) + 120) {
      syllables80Waves.splice(i, 1);
    }
  }

  for (let i = syllables80Bursts.length - 1; i >= 0; i--) {
    syllables80Bursts[i].age += safeDt;
    if (syllables80Bursts[i].age >= syllables80Bursts[i].life) syllables80Bursts.splice(i, 1);
  }
}

  if (syllables80Blood.length > 120) syllables80Blood.splice(0, syllables80Blood.length - 120);
  for (let i = syllables80Blood.length - 1; i >= 0; i--) {
    const p = syllables80Blood[i];
    p.age = (Number.isFinite(p.age) ? p.age : 0) + safeDt;
    if (p.age >= (Math.min(p.life || 0.28, 0.28))) {
      syllables80Blood.splice(i, 1);
      continue;
    }
    p.vy = (p.vy || 0) + 520 * safeDt;
    p.x = (p.x || 0) + (p.vx || 0) * safeDt;
    p.y = (p.y || 0) + p.vy * safeDt;
  }



function __syllables80FunnelFactor(w) {
  const age = (w && Number.isFinite(w.age)) ? Math.max(0, w.age) : 0;
  const life = (w && Number.isFinite(w.life) && w.life > 0) ? w.life : 1.4;
  const t = Math.max(0, Math.min(1, age / life));
  const scaleY = Math.max(0.24, Math.min(1, 0.24 + 0.76 * Math.pow(t, 0.65)));
  const shearY = Math.max(-0.2, Math.min(0.2, (1 - scaleY) * 0.12));
  return { scaleY, shearY };
}
function drawSyllables80(c) {
  const __prevComp = c.globalCompositeOperation; const __prevAlpha = c.globalAlpha;
  if (!c) return;
  const glyphs = ['\u266A', '\u266B', '\u266C', '\u2669'];
  for (let wi = 0; wi < syllables80Waves.length; wi++) {
    
    const w = syllables80Waves[wi];
    const __funnel = __syllables80FunnelFactor(w); const __funnelDir = (w && w.dir < 0) ? -1 : 1;
    if (w.hit) continue;
    try {
      c.save();
      const age = Number.isFinite(w.age) ? w.age : 0;
      const life = w.life || 1.4;
      const alpha = Math.max(0, Math.min(1, 1 - age / life));
      const dir = w.dir >= 0 ? 1 : -1;
      const baseAngle = dir >= 0 ? 0 : Math.PI;
      const h = w.h || 38;
      const waveScale = Number.isFinite(w.scale) ? w.scale : 1;

      c.translate(w.x, w.y);
      c.scale(waveScale, waveScale);
      // c.scale(1, __funnel.scaleY); c.transform(1, __funnel.shearY * __funnelDir, 0, 1, 0, 0);

      c.lineCap = 'round';
      c.lineJoin = 'round';

      // Outer tapered wind arcs (crescent wavefronts)
      for (let r = 0; r < 3; r++) {
        const radius = 14 + r * 11 + age * 28;
        const span = 0.72 - r * 0.1;
        const flutter = Math.sin(age * 24 + r * 1.9) * 0.08;
        const grad = c.createLinearGradient(-dir * radius * 0.8, 0, dir * radius, 0);
        grad.addColorStop(0, 'rgba(220, 252, 255, 0)');
        grad.addColorStop(0.65, `rgba(155, 245, 255, ${(alpha * (0.55 - r * 0.12)).toFixed(3)})`);
        grad.addColorStop(1, `rgba(245, 255, 255, ${(alpha * (0.92 - r * 0.18)).toFixed(3)})`);

        c.strokeStyle = grad;
        c.lineWidth = Math.max(1.5, (5.5 - r * 1.3) * alpha + 0.8);
        c.beginPath();
        c.arc(0, 0, radius, baseAngle - span + flutter, baseAngle + span + flutter);
        c.stroke();
      }

      // Slipstream ribbons trailing behind each gust
      for (let s = 0; s < 4; s++) {
        const lane = ((s / 3) - 0.5) * h * 1.15;
        const waveY = lane + Math.sin(age * 28 + s * 2.1) * 4.5;
        const tailLen = (34 + (s % 2) * 18) * (0.65 + 0.35 * alpha);
        const headX = dir * (10 + (s % 2) * 8);
        const tailX = headX - dir * tailLen;
        const ctrlX = (headX + tailX) * 0.5;
        const ctrlY = waveY + Math.cos(age * 22 + s * 1.7) * 7;

        c.strokeStyle = `rgba(205, 250, 255, ${(alpha * (s === 1 ? 0.65 : 0.38)).toFixed(3)})`;
        c.lineWidth = s === 1 ? 2.4 : 1.5;
        c.beginPath();
        c.moveTo(tailX, waveY);
        c.quadraticCurveTo(ctrlX, ctrlY, headX, waveY + Math.sin(age * 20 + s) * 2.5);
        c.stroke();
      }

      // Soft pale-cyan core puff so the gust reads against bright or dark stages
      const coreGrad = c.createRadialGradient(dir * 8, 0, 2, 0, 0, 26 + age * 14);
      coreGrad.addColorStop(0, `rgba(255, 255, 255, ${(alpha * 0.32).toFixed(3)})`);
      coreGrad.addColorStop(0.55, `rgba(130, 238, 255, ${(alpha * 0.14).toFixed(3)})`);
      coreGrad.addColorStop(1, 'rgba(130, 238, 255, 0)');
      c.fillStyle = coreGrad;
      c.beginPath();
      c.ellipse(0, 0, 26 + age * 14, h * 0.55, 0, 0, Math.PI * 2);
      c.fill();

      // Larger cycling music notes riding along each wind wave
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      for (let n = 0; n < 3; n++) {
        const phase = age * 9.5 + wi * 1.7 + n * 1.35;
        const glyph = glyphs[Math.floor(phase) % glyphs.length];
        const noteX = -dir * (10 + n * 14 + ((age * 42 + n * 9) % 18));
        const noteY = ((n - 1) * 12) + Math.sin(age * 18 + n * 2.2 + wi) * 6;
        const tilt = Math.sin(age * 14 + n) * 0.28;
        const size = 19 + (n === 1 ? 4 : 0);

        c.save();
        c.translate(noteX, noteY);
        c.rotate(tilt);
        c.font = `800 ${size}px "Segoe UI Symbol", "Apple Symbols", sans-serif`;
        c.fillStyle = `rgba(240, 255, 255, ${(alpha * 0.95).toFixed(3)})`;
        c.strokeStyle = `rgba(25, 115, 155, ${(alpha * 0.55).toFixed(3)})`;
        c.lineWidth = 2.2;
        c.shadowColor = 'rgba(110, 235, 255, 0.85)';
c.strokeText(glyph, 0, 0);
        c.fillText(glyph, 0, 0);
        c.restore();
      }

      c.restore();
    } catch (_) {}
  }

  for (const b of syllables80Bursts) {
    const t = Math.max(0, 1 - b.age / b.life);
    c.save();
    c.lineCap = 'round';
    for (let k = 0; k < 2; k++) {
      const rad = 16 + (1 - t) * (20 + k * 10);
      c.strokeStyle = `rgba(220, 252, 255, ${(t * (0.85 - k * 0.35)).toFixed(3)})`;
      c.lineWidth = 4.5 - k * 1.8;
      c.beginPath();
      c.arc(b.x, b.y, rad, -0.85, 0.85);
      c.stroke();
    }
    c.restore();
  }
  const __nowMs = performance.now();
  const __fighters = (typeof state !== 'undefined' && Array.isArray(state.fighters)) ? state.fighters : [];
  const __canvasH = (c && c.canvas) ? c.canvas.height : 540;
  const __fighterFloor = __fighters.length
    ? Math.max(...__fighters.map(f => (f && Number.isFinite(f.y)) ? f.y : 0))
    : 0;
  const __groundY = Math.max(__fighterFloor + 28, __canvasH * 0.82);

  for (let i = syllables80Blood.length - 1; i >= 0; i--) {
    const p = syllables80Blood[i];
    if (!p) { syllables80Blood.splice(i, 1); continue; }

    if (!Number.isFinite(p.__lastMs)) p.__lastMs = __nowMs;
    const dt = Math.max(0, Math.min(0.05, (__nowMs - p.__lastMs) / 1000));
    p.__lastMs = __nowMs;

    if (!Number.isFinite(p.__originX)) p.__originX = p.x;
    if (!Number.isFinite(p.__originY)) p.__originY = p.y;
    if (!Number.isFinite(p.__vx)) p.__vx = (p.vx || 0) * 0.5;
    if (!Number.isFinite(p.__vy)) p.__vy = Math.max(20, Math.min(90, Math.abs(p.vy || 0) * 0.25));
    if (!Number.isFinite(p.__floorY)) {
      p.__floorY = __groundY + ((i % 5) - 2) * 3.0;
    }

    const gravity = 1280;
    if (!p.__landed) {
      p.__vy += gravity * dt;
      p.__originX += p.__vx * dt;
      p.__originY += p.__vy * dt;
      p.__vx *= Math.pow(0.28, dt);

      if (p.__originY >= p.__floorY) {
        p.__originY = p.__floorY;
        p.__landed = true;
        p.__landedMs = __nowMs;
        p.__splatDir = (p.__vx >= 0 ? 1 : -1);
      }
    }

    const postLandSec = p.__landed ? (__nowMs - p.__landedMs) / 1000 : 0;
    const lingerSec = 0.24;
    if (p.__landed && postLandSec >= lingerSec) {
      syllables80Blood.splice(i, 1);
      continue;
    }

    c.save();
    try {
    if (!p.__landed) {
      const speed = Math.hypot(p.__vx, p.__vy);
      const angle = speed > 1 ? Math.atan2(p.__vy, p.__vx) : Math.PI * 0.5;
      const r = Math.max(1.3, Math.min(3.1, (p.r || 2.5) * 0.6));
      const stretch = Math.min(2.8, 1 + speed * 0.0035);
      c.translate(p.__originX, p.__originY);
      c.rotate(angle);
      c.fillStyle = 'rgba(155, 16, 26, 0.88)';
      c.beginPath();
      c.ellipse(0, 0, r * stretch, r * 0.72, 0, 0, Math.PI * 2);
      c.fill();
    } else {
      const t = Math.max(0, Math.min(1, postLandSec / lingerSec));
      const fade = Math.pow(1 - t, 1.45);
      const spread = 1 + t * 1.05;
      const baseR = Math.max(2.0, Math.min(4.8, p.r || 3));
      const dir = p.__splatDir || 1;
      c.translate(p.__originX, p.__floorY);
      c.fillStyle = `rgba(130, 12, 20, ${(fade * 0.84).toFixed(3)})`;
      c.beginPath();
      c.ellipse(dir * t * 5, 0, baseR * 1.35 * spread, Math.max(1.0, baseR * 0.34 * fade), 0, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = `rgba(170, 18, 28, ${(fade * 0.72).toFixed(3)})`;
      c.beginPath();
      c.arc(-baseR * 1.05 * spread, -0.4, Math.max(0.7, baseR * 0.28 * fade), 0, Math.PI * 2);
      c.arc(baseR * 1.2 * spread, -0.3, Math.max(0.7, baseR * 0.25 * fade), 0, Math.PI * 2);
      c.fill();
    }
    } finally { c.restore(); }
  }
  c.globalCompositeOperation = __prevComp; c.globalAlpha = __prevAlpha;
}

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

/**
 * The canvas is the whole window; the game is not.
 *
 * Everything in the code - the crowd ledges, the prop lanes, BOUNDS, every
 * fighter position - lives in a fixed VIEW.w x VIEW.h world, and that shape is
 * 21:9. So the arena is drawn as the largest 21:9 box that fits the window and
 * `view` carries the scale and centring offset that gets it there. Nothing else
 * in the game has to know the window exists.
 *
 * Two reasons the canvas covers the window rather than being sized to the arena
 * and letting CSS letterbox it:
 *
 *  - it renders at the display's own resolution instead of at 1344x576 blown up,
 *    and `assets/bg/stage.png` ships at 2688x1152, so up to 2x the backdrop is
 *    downsampled from real detail rather than invented from a small render;
 *  - the leftover bands are ours to fill (see drawLetterbox) instead of being
 *    dead page background.
 */
const view = { scale: 1, ox: 0, oy: 0, h: 1 };

/**
 * Height of the admin strip, in CSS pixels. Keep in step with `#adminbar` in
 * css/style.css.
 *
 * It is reserved out of the window before the 21:9 box is worked out, rather
 * than floated over the arena like the move bar - so the strip can never cover
 * a fighter's feet, and the band it occupies is the one the backdrop's last row
 * of pixels used to be stretched into.
 */
const ADMIN_H = 96;

/**
 * Whether the strip is currently taking its cut. It is a fight-time tool, so on
 * the select screen it gives the height back and everything is laid out exactly
 * as it was before the strip existed - rather than leaving a band of dead
 * buttons under a screen that has its own arena picker.
 */
let adminOpen = false;

/** Window height the game gets, once the admin strip has taken its cut. */
function arenaHeight(h, dpr) {
  return Math.max(1, h - Math.round((adminOpen ? ADMIN_H : 0) * dpr));
}

/**
 * Show or hide the strip. The CSS variable is the one the overlays and the move
 * bar measure against, so it has to move with the canvas or the select screen
 * ends up centred on a band the arena no longer occupies.
 */
function setAdminOpen(open) {
  if (adminOpen === open) return;
  adminOpen = open;
  document.documentElement.style.setProperty('--admin-h', `${open ? ADMIN_H : 0}px`);
  ui.adminbar.classList.toggle('hidden', !open);
  resizeCanvas();
}

/**
 * Assigning to canvas.width resets the whole context - transform, smoothing and
 * all - so this is the only place either is set, and it re-applies both.
 */
function resizeCanvas() {
  const dpr = window.devicePixelRatio || 1;
  const w = Math.max(1, Math.round(window.innerWidth * dpr));
  const h = Math.max(1, Math.round(window.innerHeight * dpr));
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  // The sprite atlases are baked at half their source size, so anything past 1x
  // is an upscale. Smoothing it is kinder than nearest-neighbour, which at the
  // fractional scales a window lands on doubles some rows of pixels and not
  // others - the fighters shimmer as they walk.
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  // Everything below this is the admin strip's, so the letterbox stops here.
  const usable = arenaHeight(h, dpr);
  view.h = usable;
  view.scale = Math.min(w / VIEW.w, usable / VIEW.h);
  view.ox = Math.round((w - VIEW.w * view.scale) / 2);
  view.oy = Math.round((usable - VIEW.h * view.scale) / 2);
}

resizeCanvas();
window.addEventListener('resize', resizeCanvas);
document.addEventListener('fullscreenchange', resizeCanvas);

/**
 * Double-click the arena for real full screen, the way a video player does it -
 * no button to put back on top of the game.
 */
canvas.addEventListener('dblclick', () => {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen?.().catch(() => {});
});

const ui = {
  boot: document.getElementById('boot'),
  bootBar: document.getElementById('boot-bar'),
  select: document.getElementById('select'),
  cards: document.getElementById('cards'),
  modes: document.querySelectorAll('#modes button'),
  stages: document.getElementById('stages'),
  actionbar: document.getElementById('actionbar'),
  pickArt: document.getElementById('pick-art-p1'),
  pickName: document.getElementById('pick-name-p1'),
  pickTag: document.getElementById('pick-tag-p1'),
  pickLabelP2: document.getElementById('pick-label-p2'),
  pickArtP2: document.getElementById('pick-art-p2'),
  pickArtWrapP2: document.getElementById('pick-art-wrap-p2'),
  pickNameP2: document.getElementById('pick-name-p2'),
  pickTagP2: document.getElementById('pick-tag-p2'),
  selectHint: document.getElementById('select-hint'),
  pickBack: document.getElementById('pick-back'),
  startDamaged: document.getElementById('start-damaged'),
  adminbar: document.getElementById('adminbar'),
  adminStages: document.getElementById('admin-stages'),
  adminP1: document.getElementById('admin-p1'),
  adminP2: document.getElementById('admin-p2'),
  adminLabelP1: document.getElementById('admin-label-p1'),
  adminLabelP2: document.getElementById('admin-label-p2'),
  adminDemo: document.getElementById('admin-demo'),
};

const input = new Input();
const bar = new ActionBar(ui.actionbar, requestAction);
const demo = new Demo();
// The animated select-screen busts, one per plate.
const portraitP1 = new PortraitPlayer(ui.pickArt);
const portraitP2 = new PortraitPlayer(ui.pickArtP2);
/**
 * The move tester is dev chrome, so the arena starts clean and `B` brings the
 * bar in over the bottom of it. Everything on it is reachable from the keyboard
 * anyway now that the attacks resolve by stance - the bar's job is watching a
 * clip on its own.
 */
let barVisible = false;

// Nothing may make a sound until the player touches something, so the very first
// click or key press starts the audio engine (and whatever it queued up).
for (const evt of ['pointerdown', 'keydown']) {
  window.addEventListener(evt, () => audio.unlock(), { passive: true });
}
tuning.mount();

window.addEventListener('keydown', (e) => {
  if (e.repeat || isTyping(e)) return;
  if (e.code === 'KeyM') audio.toggleMute();
  if (e.code === 'KeyT') tuning.toggle();
  if (e.code === 'KeyB') {
    barVisible = !barVisible;
    bar.show(barVisible && state.screen === 'fight');
  }
});

const state = {
  screen: 'boot',       // boot | select | fight
  assets: null,
  stage: null,
  stageId: Object.keys(STAGES)[0],
  hud: new HUD(),
  fighters: [],
  cpu: null,
  twoPlayer: false,
  /*
   * The select screen runs in two stages: pick yourself, then pick who you're
   * fighting. `p1` is null until the first is locked in, which is also what tells
   * the roster which of the two picks a click is answering.
   */
  select: { p1: null },
  /*
   * Test switch: open every round already below COMBAT.damagedAt, so a fighter
   * with an alternate set is in it from the first frame instead of having to be
   * beaten down to it. Applies to both sides, since either can be the one with
   * the art worth looking at.
   */
  startDamaged: false,
  hitstop: 0,
  match: { timer: ROUND.time, banner: '', bannerScale: 1, phase: 'intro', phaseTimer: 0 },
  particles: [],
};

/* --------------------------------------------------------------- actions --- */

/**
 * The action bar and the hotkeys funnel through the same queue, so a button and
 * its key are guaranteed to do exactly the same thing.
 */
let queuedAction = null;
let pendingAir = null;      // aerial waiting for the fighter to leave the ground
let pendingAirTimer = 0;
let pendingCrouch = null;   // crouching normal waiting for her to get down there
let pendingCrouchTimer = 0;
/*
 * Keeps `down` fed while a bar-fired low plays out.
 *
 * The fighter recomputes `crouching` from the intent every frame, so releasing
 * down the instant the move fires drops her out of the stance mid-swing - a
 * player holding the key never does that. Without this the bar's lows are only
 * crouching on their opening frame.
 */
let crouchHold = 0;
let buffered = null;        // attack key held over until she can act on it
let bufferTimer = 0;
// The same, for the jump - see the note in playerIntent.
let jumpBuffered = false;
let jumpTimer = 0;

function requestAction(id) {
  queuedAction = id;
  bar.flash(id);
}

/** This frame's player intent: keyboard, plus anything the bar asked for. */
/* === SFB_MATCH_PAD_INTENT === */
function readMatchPadIntent(prevState) {
  const rawPads = typeof origGetGamepads === 'function'
    ? origGetGamepads
    : (navigator.getGamepads ? navigator.getGamepads.bind(navigator) : null);
  if (!rawPads) return null;

  const pad = [...rawPads()].find(Boolean);
  if (!pad) return null;

  const axX = pad.axes?.[0] ?? 0;
  const axY = pad.axes?.[1] ?? 0;
  const b = (i) => Boolean(pad.buttons?.[i]?.pressed);

  const left = axX < -0.45 || b(14);
  const right = axX > 0.45 || b(15);
  const down = axY > 0.45 || b(13);
  const upHeld = axY < -0.45 || b(12);
  const block = b(4) || b(6); // LB / LT

  const edge = (key, nowVal) => {
    const prev = Boolean(prevState[key]);
    prevState[key] = nowVal;
    return nowVal && !prev;
  };

  const up = edge('up', upHeld);
  let attack = null;
  if (edge('jab', b(2))) attack = 'jab';          // X / Square
  else if (edge('punch', b(3))) attack = 'punch'; // Y / Triangle
  else if (edge('kick', b(0))) attack = 'kick';   // A / Cross
  else if (edge('heavyKick', b(1))) attack = 'heavyKick'; // B / Circle

  const moveX = (right ? 1 : 0) - (left ? 1 : 0);
  const rbDown = b(5);
  const wasRbDown = Boolean(prevState.rbDown);
  prevState.rbDown = rbDown;
  if (rbDown && !wasRbDown) {
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyQ', key: 'q', bubbles: true }));
  } else if (!rbDown && wasRbDown) {
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyQ', key: 'q', bubbles: true }));
  }
  const nowMs = performance.now();
  const tapWindow = 280;
  const dirEdge = (key, active) => {
    const prev = Boolean(prevState[key]);
    prevState[key] = active;
    return active && !prev;
  };
  let dash = 0;
  if (dirEdge('dashLeftEdge', left)) {
    if (prevState.lastLeftTap && (nowMs - prevState.lastLeftTap) <= tapWindow) {
      dash = -1;
      prevState.lastLeftTap = 0;
    } else {
      prevState.lastLeftTap = nowMs;
    }
  }
  if (dirEdge('dashRightEdge', right)) {
    if (prevState.lastRightTap && (nowMs - prevState.lastRightTap) <= tapWindow) {
      dash = 1;
      prevState.lastRightTap = 0;
    } else {
      prevState.lastRightTap = nowMs;
    }
  }

  return { moveX, up, down, block, attack, dash };
}

function playerIntent(p1, dt) {
  // Whatever the source, an attack is resolved against the stance she's in -
  // pressing kick in the air is the jump kick, and ducking is the low.
  const stance = (i) => resolveStance(i, p1.airborne);
  const raw = (() => {
    const k = input.intentFor(1);
    if (state.screen !== 'fight' || matchPaused || demo?.active) return k;
    const padState = window.__sfbMatchPadState || (window.__sfbMatchPadState = {});
    const g = readMatchPadIntent(padState);
    if (!g) return k;
    return {
      moveX: g.moveX !== 0 ? g.moveX : k.moveX,
      up: k.up || g.up,
      down: k.down || g.down,
      block: k.block || g.block,
      attack: k.attack || g.attack,
      dash: g.dash !== 0 ? g.dash : k.dash,
    };
  })();

  /*
   * An attack pressed while she is busy is held for a moment rather than thrown
   * away, and comes out the frame she can act. Nothing else in this pass did as
   * much for how responsive the game feels: a press landing during hitstun or
   * the tail of another move used to be silently dropped, so at speed the game
   * answered maybe two thirds of what you asked it for.
   *
   * The raw key is buffered, not the stance-resolved move: a jab buffered in the
   * air should come out as the grounded jab if she has landed by the time it
   * fires, rather than being rejected for being an aerial on the floor.
   */
  if (p1.attackStarted) { buffered = null; bufferTimer = 0; }
  if (raw.attack) {
    buffered = raw.attack;
    bufferTimer = COMBAT.inputBuffer;
  } else if (buffered) {
    bufferTimer -= dt;
    if (bufferTimer <= 0) buffered = null;
  }

  /*
   * The jump gets the same treatment, for the same reason.
   *
   * `up` is a one-frame edge, and there are whole stretches where the frame it
   * lands on never reads it: `update` returns early for the duration of every
   * hitstop, and the input is cleared at the end of the frame regardless. That
   * is five to twelve frames swallowed on every hit landed or taken - which is
   * exactly when you are holding a direction and trying to jump out. Attacks
   * survived that because they were buffered; jumping was simply dropped.
   */
  if (p1.airborne) { jumpBuffered = false; jumpTimer = 0; }
  if (raw.up) {
    jumpBuffered = true;
    jumpTimer = COMBAT.inputBuffer;
  } else if (jumpBuffered) {
    jumpTimer -= dt;
    if (jumpTimer <= 0) jumpBuffered = false;
  }

  let intent = stance({ ...raw, attack: raw.attack || buffered, up: raw.up || jumpBuffered });

  for (const action of ACTIONS) {
    if (!action.key || !input.wasPressed(action.key)) continue;
    // The non-attack clips have no other trigger; the rest just light up.
    if (action.kind === 'preview') requestAction(action.id);
    else bar.flash(action.id);
  }

  if (queuedAction) {
    const action = ACTIONS.find((a) => a.id === queuedAction);
    queuedAction = null;
    if (action?.kind === 'attack') intent = stance({ ...intent, attack: action.move });
    else if (action?.kind === 'jump') intent = { ...intent, up: true };
    else if (action?.kind === 'preview') p1.playPreview(action.anim);
  }

  // A stance move asked for from neutral gets into that stance first and fires
  // once she's there, so every clip is testable from a standing start.
  if (pendingAir) {
    pendingAirTimer -= dt;
    if (pendingAirTimer <= 0) pendingAir = null;
  }
  if (pendingCrouch) {
    pendingCrouchTimer -= dt;
    if (pendingCrouchTimer <= 0) pendingCrouch = null;
  }
  if (crouchHold > 0) crouchHold -= dt;

  const move = intent.attack ? MOVES[intent.attack] : null;
  if (move?.air && !p1.airborne) {
    pendingAir = intent.attack;
    pendingAirTimer = 0.5;
    return { ...intent, attack: null, up: true };
  }
  if (move?.crouch && !p1.crouching) {
    pendingCrouch = intent.attack;
    pendingCrouchTimer = 0.5;
    return { ...intent, attack: null, down: true };
  }
  if (pendingAir && p1.airborne && !intent.attack) {
    const queued = pendingAir;
    pendingAir = null;
    return { ...intent, attack: queued };
  }
  // `down` has to be held on the firing frame too - the fighter reads its crouch
  // stance off this intent, and letting go of it would reject the move.
  if (pendingCrouch && p1.crouching && !intent.attack) {
    const queued = pendingCrouch;
    pendingCrouch = null;
    crouchHold = 0.6;
    return { ...intent, attack: queued, down: true };
  }
  // Still holding it down for her, the way a player would through the swing.
  if (crouchHold > 0) return { ...intent, down: true };

  return intent;
}

/* ------------------------------------------------------------------ boot --- */

async function boot() {
  // Sprites and audio load together; the bar shows the weighted total.
  let art = 0;
  let sound = 0;
  const showProgress = () => {
    ui.bootBar.style.width = `${Math.round((art * 0.75 + sound * 0.25) * 100)}%`;
  };

  const [assets] = await Promise.all([
    loadAll((p) => { art = p; showProgress(); }),
    audio.load((p) => { sound = p; showProgress(); }),
  ]);
  state.assets = assets;
  buildStage();
  buildAdminBar();
  ui.boot.classList.add('hidden');
  showSelect();
  requestAnimationFrame(loop);
}

/* ----------------------------------------------------------------- stage --- */

/**
 * (Re)builds the arena from `state.stageId`. Cheap enough to run on every change,
 * because the backdrops are all loaded at boot - so picking one on the select
 * screen swaps the backdrop behind the select screen too, and you see the arena
 * you're choosing rather than a name for it.
 */
function buildStage() {
  const arena = STAGES[state.stageId] ?? Object.values(STAGES)[0];
  state.stage = new Stage(
    { ...arena, image: state.assets.stages[state.stageId] },
    state.assets.crowd,
    state.assets.props
  );
}

/* ---------------------------------------------------------------- select --- */

function syncAudioSliders() {
  const mVal = Math.round(((typeof audio?.getMusicVolume === 'function' ? audio.getMusicVolume() : 0.15) ?? 0.15) * 100);
  const sVal = Math.round(((typeof audio?.getSfxVolume === 'function' ? audio.getSfxVolume() : 0.95) ?? 0.95) * 100);
  for (const id of ['menu-vol-music', 'admin-vol-music', 'pause-vol-music']) {
    const el = document.getElementById(id);
    if (el) el.value = String(mVal);
  }
  for (const id of ['menu-vol-sfx', 'admin-vol-sfx', 'pause-vol-sfx']) {
    const el = document.getElementById(id);
    if (el) el.value = String(sVal);
  }
  const mLbl = document.getElementById('pause-vol-music-val') || document.getElementById('menu-vol-music-val');
  const sLbl = document.getElementById('pause-vol-sfx-val') || document.getElementById('menu-vol-sfx-val');
  const vVal = Math.round(((typeof audio?.getVoiceVolume === 'function' ? audio.getVoiceVolume() : 0.9) ?? 0.9) * 100);
  for (const id of ['pause-vol-voice']) {
    const el = document.getElementById(id);
    if (el && document.activeElement !== el) el.value = String(vVal);
  }
  const vLbl = document.getElementById('pause-vol-voice-val');
  if (vLbl) vLbl.textContent = vVal + '%';
  if (mLbl) mLbl.textContent = mVal + '%';
  if (sLbl) sLbl.textContent = sVal + '%';
}

let matchPaused = false;
function setMatchPaused(next) {
  const overlay = document.getElementById('pause-overlay');
  if (state.screen !== 'fight' && next) return;
  matchPaused = Boolean(next);
  if (overlay) { overlay.classList.toggle('hidden', !matchPaused); overlay.style.display = matchPaused ? 'flex' : 'none'; }
  if (matchPaused) syncAudioSliders();
}
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => bindPauseUi(), { once: true });
} else {
  bindPauseUi();
} // pause-init-guard
function bindPauseUi() {
  const btnPause = document.getElementById('btn-pause');
  const btnResume = document.getElementById('pause-resume');
  const btnRematch = document.getElementById('pause-rematch');
  const btnSelect = document.getElementById('pause-select');
  if (btnPause && !btnPause.dataset.bound) {
    btnPause.dataset.bound = '1';
    btnPause.addEventListener('click', () => setMatchPaused(!matchPaused));
  }
  if (btnResume && !btnResume.dataset.bound) {
    btnResume.dataset.bound = '1';
    btnResume.addEventListener('click', () => setMatchPaused(false));
  }
  if (btnRematch && !btnRematch.dataset.bound) {
    btnRematch.dataset.bound = '1';
    btnRematch.addEventListener('click', () => {
      setMatchPaused(false);
      if (state.fighters?.length >= 2) startMatch(state.fighters[0].id, state.fighters[1].id, { instant: true });
    });
  }
  if (btnSelect && !btnSelect.dataset.bound) {
    btnSelect.dataset.bound = '1';
    btnSelect.addEventListener('click', () => {
      setMatchPaused(false);
      state.screen = 'select';
      showSelect();
    });
  }
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' || e.code === 'Escape' || e.code === 'KeyP') {
      if (state.screen === 'fight') setMatchPaused(!matchPaused);
    }
  });
}
  window.addEventListener('DOMContentLoaded', () => {
    const savedM = localStorage.getItem('sfb_vol_music');
    const savedS = localStorage.getItem('sfb_vol_sfx');
    if (savedM !== null) {
      for (const id of ['menu-vol-music', 'admin-vol-music', 'pause-vol-music']) {
        const el = document.getElementById(id);
        if (el) el.value = savedM;
      }
      if (typeof audio?.setMusicVolume === 'function') audio.setMusicVolume(Number(savedM) / 100);
    }
    if (savedS !== null) {
      for (const id of ['menu-vol-sfx', 'admin-vol-sfx', 'pause-vol-sfx']) {
        const el = document.getElementById(id);
        if (el) el.value = savedS;
      }
      if (typeof audio?.setSfxVolume === 'function') audio.setSfxVolume(Number(savedS) / 100);
    }
    syncAudioSliders();
  }, { once: true });
function applyAudioSlidersFromDom() {
  const mEl = document.getElementById('menu-vol-music') || document.getElementById('pause-vol-music') || document.getElementById('admin-vol-music');
  const sEl = document.getElementById('menu-vol-sfx') || document.getElementById('pause-vol-sfx') || document.getElementById('admin-vol-sfx');
  if (mEl && typeof audio?.setMusicVolume === 'function') audio.setMusicVolume(Number(mEl.value) / 100);
  if (sEl && typeof audio?.setSfxVolume === 'function') audio.setSfxVolume(Number(sEl.value) / 100);
}
function bindAudioSliders() {
  const mIds = ['menu-vol-music', 'admin-vol-music', 'pause-vol-music'];
  const sIds = ['menu-vol-sfx', 'admin-vol-sfx', 'pause-vol-sfx'];
  const setAllMusicSliders = (pct) => {
    const clamped = Math.max(0, Math.min(100, Number(pct) || 0));
    localStorage.setItem('sfb_vol_music', String(clamped));
    if (typeof audio?.setMusicVolume === 'function') audio.setMusicVolume(clamped / 100);
    for (const id of mIds) {
      const el = document.getElementById(id);
      if (el) el.value = String(clamped);
    }
    for (const id of ['menu-vol-music-val', 'pause-vol-music-val', 'admin-vol-music-val']) {
      const lbl = document.getElementById(id);
      if (lbl) lbl.textContent = clamped + '%';
    }
  };
  const setAllSfxSliders = (pct) => {
    const clamped = Math.max(0, Math.min(100, Number(pct) || 0));
    localStorage.setItem('sfb_vol_sfx', String(clamped));
    if (typeof audio?.setSfxVolume === 'function') audio.setSfxVolume(clamped / 100);
    for (const id of sIds) {
      const el = document.getElementById(id);
      if (el) el.value = String(clamped);
    }
    for (const id of ['menu-vol-sfx-val', 'pause-vol-sfx-val', 'admin-vol-sfx-val']) {
      const lbl = document.getElementById(id);
      if (lbl) lbl.textContent = clamped + '%';
    }
  };
  for (const id of mIds) {
    const el = document.getElementById(id);
    if (!el || el.dataset.bound) continue;
    el.dataset.bound = '1';
    el.addEventListener('input', () => setAllMusicSliders(el.value));
  }
  for (const id of sIds) {
    const el = document.getElementById(id);
    if (!el || el.dataset.bound) continue;
    el.dataset.bound = '1';
    el.addEventListener('input', () => setAllSfxSliders(el.value));
  }
  syncAudioSliders();
}
function showSelect() {
  bindAudioSliders();
  state.screen = 'select';
  ui.select.classList.remove('hidden');
  // demo: off on the way out. Picking fighters here is a request to play them,
  // not to watch them.
  demo.setActive(false, state.fighters);
  setAdminOpen(false);
  bar.show(false);
  ui.cards.innerHTML = '';
  audio.stopCrowd();
  audio.playMusic('menu');

  // The strip sizes its cards off the roster count so they stay on one row.
  ui.cards.style.setProperty('--roster', String(Object.keys(CHARACTERS).length));

  state.select.p1 = null;
  renderRoster();

  ui.pickBack.onclick = () => {
    audio.play('uiSelect', { gain: 0.7 });
    state.select.p1 = null;
    renderRoster();
  };

  ui.startDamaged.classList.toggle('active', state.startDamaged);
  ui.startDamaged.onclick = () => {
    audio.play('uiSelect', { gain: 0.7 });
    state.startDamaged = !state.startDamaged;
    ui.startDamaged.classList.toggle('active', state.startDamaged);
  };

  ui.modes.forEach((btn) => {
    btn.classList.toggle('active', (btn.dataset.mode === '2p') === state.twoPlayer);
    btn.onclick = () => {
      audio.play('uiSelect', { gain: 0.7 });
      state.twoPlayer = btn.dataset.mode === '2p';
      ui.modes.forEach((b) => b.classList.toggle('active', b === btn));
      showOpponentLabel();
    };
  });
  showOpponentLabel();

  // One button per arena, built from STAGES so a new backdrop needs no markup.
  ui.stages.innerHTML = '';
  for (const [id, arena] of Object.entries(STAGES)) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = arena.name;
    btn.classList.toggle('active', id === state.stageId);
    btn.addEventListener('click', () => {
      audio.play('uiSelect', { gain: 0.7 });
      state.stageId = id;
      // Rebuilt straight away: the arena is drawn behind this screen, so picking
      // one previews it rather than just ticking a box.
      buildStage();
      [...ui.stages.children].forEach((b) => b.classList.toggle('active', b === btn));
    });
    ui.stages.appendChild(btn);
  }
}

/**
 * Draws the roster for whichever stage we're on.
 *
 * Stage one is the whole cast and picks you. Stage two is everyone else plus a
 * Random card, and picks who you fight - the draw that used to happen silently
 * is still there, but now it's a choice you make rather than one made for you.
 */
function renderRoster() {
  const choosingFoe = state.select.p1 !== null;
  ui.cards.innerHTML = '';

  const ALLOWED_ROSTER = new Set(['jolo-reeves', 'nvck']);

  const entries = Object.entries(CHARACTERS)

    .filter(([id]) => ALLOWED_ROSTER.has(id) && (!choosingFoe || id !== state.select.p1));
  // The count drives the CSS card width, and the Random card takes a slot too.
  ui.cards.style.setProperty('--roster', String(entries.length + (choosingFoe ? 1 : 0)));

  for (const [id, meta] of entries) {
    const card = document.createElement('button');
    card.className = 'card';
    card.style.setProperty('--accent', meta.color);
    card.innerHTML = `
      <div class="card-art"><img src="${meta.portrait}" alt="${meta.name}"></div>
      <div class="card-name">${meta.name}</div>
      <div class="card-tag">${meta.tagline}</div>`;
    // The big plate follows the cursor, so the roster strip can stay small: the
    // thumbnail is the target, the plate is where you actually look.
    const hover = () => (choosingFoe ? showPickP2(id) : showPick(id));
    card.addEventListener('pointerenter', hover);
    card.addEventListener('focus', hover);
    card.addEventListener('click', () => {
      audio.play('uiSelect');
      if (choosingFoe) startMatch(state.select.p1, id);
      else { state.select.p1 = id; renderRoster(); }
    });
    ui.cards.appendChild(card);
  }

  if (choosingFoe) {
    const card = document.createElement('button');
    card.className = 'card card-random';
    card.style.setProperty('--accent', '#f6e4a8');
    card.innerHTML = `
      <div class="card-art card-art-random"><span>?</span></div>
      <div class="card-name">RANDOM</div>
      <div class="card-tag">Let the game pick</div>`;
    const hover = () => showPickP2(null);
    card.addEventListener('pointerenter', hover);
    card.addEventListener('focus', hover);
    card.addEventListener('click', () => {
      audio.play('uiSelect');
      startMatch(state.select.p1, null);
    });
    ui.cards.appendChild(card);
  }

  // Stage furniture: the heading, the way back, and both plates.
  ui.pickBack.classList.toggle('hidden', !choosingFoe);
  if (choosingFoe) {
    showPick(state.select.p1);
    showPickP2(null);
  } else {
    showPick(CHARACTERS['jolo-reeves'] ? 'jolo-reeves' : Object.keys(CHARACTERS)[0]);
    resetPickP2();
  }
  showOpponentLabel();
}

/** Fills the player-one plate from whichever fighter is under the cursor. */
/**
 * Takes a roster id rather than the metadata, because the animated bust is
 * looked up by id too - passing the id keeps one source of truth for "who is
 * this plate showing".
 */
function showPick(id) {
  const meta = CHARACTERS[id];
  if (!meta) return;
  portraitP1.show(state.assets?.portraits?.[id] || null);
  ui.pickName.textContent = meta.name;
  ui.pickName.style.color = meta.color;
  ui.pickTag.textContent = meta.tagline;
}

/** Fills the opponent plate. `null` means the Random card, or nothing hovered. */
function showPickP2(id) {
  const meta = id ? CHARACTERS[id] : null;
  if (!meta) {
    ui.pickArtWrapP2.classList.add('unknown');
    portraitP2.show(null);
    ui.pickNameP2.textContent = '? ? ?';
    ui.pickNameP2.style.color = '';
    ui.pickTagP2.textContent = 'Drawn at random';
    return;
  }
  ui.pickArtWrapP2.classList.remove('unknown');
  portraitP2.show(state.assets?.portraits?.[id] || null);
  ui.pickNameP2.textContent = meta.name;
  ui.pickNameP2.style.color = meta.color;
  ui.pickTagP2.textContent = meta.tagline;
}

/** Back to "nobody chosen yet", for stage one. */
function resetPickP2() {
  ui.pickArtWrapP2.classList.add('unknown');
  ui.pickNameP2.textContent = '? ? ?';
  ui.pickNameP2.style.color = '';
  ui.pickTagP2.textContent = 'Choose your fighter first';
}

function showOpponentLabel() {
  const choosingFoe = state.select.p1 !== null;
  ui.pickLabelP2.textContent = state.twoPlayer ? 'Player 2' : 'Opponent';
  ui.selectHint.textContent = choosingFoe
    ? (state.twoPlayer ? 'Choose player two' : 'Choose your opponent')
    : 'Choose your fighter';
}

/* ----------------------------------------------------------------- match --- */

/**
 * `opponentId` is whoever was picked on the second stage; `null` is the Random
 * card, which draws from everyone else - the behaviour this screen used to have
 * for every match, now kept as one option among the rest.
 */
function startMatch(playerId, opponentId = null, { instant = false } = {}) {
  const ids = ['jolo-reeves', 'nvck'].filter((id) => CHARACTERS[id]);
  const others = ids.filter((id) => id !== playerId);
  const foeId = opponentId
    ?? others[Math.floor(Math.random() * others.length)]
    ?? ids[0];

  state.fighters = [
    new Fighter(playerId, state.assets.sprites.chars[playerId], {
      side: 1, facing: 1, x: VIEW.w * 0.34,
    }),
    new Fighter(foeId, state.assets.sprites.chars[foeId], {
      side: 2, facing: -1, x: VIEW.w * 0.66,
    }),
  ];
  state.cpu = state.twoPlayer ? null : new CPU();
  state.hud.reset();
  state.particles = [];
  queuedAction = null;
  pendingAir = null;
  pendingCrouch = null;
  buffered = null;

  // The bar mirrors whichever character the player picked. Built either way so
  // B can bring it straight in, but only shown if it was already asked for.
  bar.build(state.assets.sprites.chars[playerId]);
  bar.show(barVisible);

  ui.select.classList.add('hidden');
  state.screen = 'fight';
  setAdminOpen(true);
  // A no-op when the track is already the one playing, so swapping fighters
  // doesn't restart the music - only swapping to an arena with a different one.
  audio.playMusic(STAGES[state.stageId]?.music ?? 'fight');
  audio.startCrowd();
  markAdmin();
  beginRound(1, { instant });
}

/* ----------------------------------------------------------- admin strip --- */

/**
 * Dev chrome in the band under the arena: pick an arena, pick either fighter,
 * and the round restarts straight into the fight.
 *
 * Everything routes through `startMatch` so a hot swap and a real match start
 * are the same code path - there is no second, subtly different way to set a
 * fight up. Built from STAGES and CHARACTERS, so new content needs nothing here.
 */
function buildAdminBar() {
  bindAudioSliders();
  const volMusic = document.getElementById('admin-vol-music');
  const volSfx = document.getElementById('admin-vol-sfx');
  if (volMusic && typeof audio?.setMusicVolume === 'function') {
    volMusic.value = String(Math.round((audio.getMusicVolume?.() ?? 0.15) * 100));
    volMusic.addEventListener('input', () => audio.setMusicVolume(Number(volMusic.value) / 100));
  }
  if (volSfx && typeof audio?.setSfxVolume === 'function') {
    volSfx.value = String(Math.round((audio.getSfxVolume?.() ?? 0.95) * 100));
    volSfx.addEventListener('input', () => audio.setSfxVolume(Number(volSfx.value) / 100));
  }
  ui.adminStages.innerHTML = '';
  for (const [id, arena] of Object.entries(STAGES)) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'admin-stage';
    btn.dataset.stage = id;
    btn.textContent = arena.name;
    btn.addEventListener('click', () => {
      btn.blur();               // keep the keyboard on the game
      if (id === state.stageId) return;
      state.stageId = id;
      buildStage();
      audio.playMusic(STAGES[id]?.music ?? 'fight');
      /*
       * demo: the arena is rebuilt from scratch either way, but the fighters
       * live entirely apart from it and every backdrop is drawn to the same
       * floor line - so mid-take there is nothing to restart. They keep
       * fighting, in a different place, mid-swing.
       */
      if (demo.active) markAdmin();
      else hotRestart();
    });
    ui.adminStages.appendChild(btn);
  }

  for (const [slot, el] of [[0, ui.adminP1], [1, ui.adminP2]]) {
    el.innerHTML = '';
    for (const [id, meta] of Object.entries(CHARACTERS).filter(([id]) => id === 'jolo-reeves' || id === 'nvck')) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'admin-face';
      btn.dataset.char = id;
      btn.style.setProperty('--accent', meta.color);
      btn.title = `${meta.name} - ${meta.tagline}`;
      btn.innerHTML = `<img src="${meta.portrait}" alt="${meta.name}">`;
      btn.addEventListener('click', () => {
        btn.blur();
        if (state.screen !== 'fight' || state.fighters.length < 2) return;
        const fighter = state.fighters[slot];
        if (fighter.id === id) return;

        /*
         * demo: change who is performing, keep the performance. Position, state,
         * velocity, the swing in progress and how far through it she is all
         * carry over - so a jump kick started by one fighter is finished by
         * another. Mirror matches are allowed here; there is nothing to clash.
         */
        if (demo.active) {
          if (swapCharacter(fighter, id, state.assets.sprites.chars)) {
            if (slot === 0) bar.build(fighter.baseData);
            markAdmin();
          }
          return;
        }

        const current = state.fighters.map((f) => f.id);
        current[slot] = id;
        // Outside the demo each side gets its own fighter: the loser of the
        // clash moves to whoever the other side just stopped being.
        const other = slot === 0 ? 1 : 0;
        if (current[other] === id) current[other] = fighter.id;
        hotRestart(current[0], current[1]);
      });
      el.appendChild(btn);
    }
  }

  // demo: the one switch that turns the rig on. Everything else on this strip
  // works either way - it just stops restarting the round once this is lit.
  ui.adminDemo.addEventListener('click', () => {
    ui.adminDemo.blur();
    demo.setActive(!demo.active, state.fighters);
    // Nothing queued by hand should still be pending once the brains take over.
    queuedAction = null;
    pendingAir = null;
    pendingCrouch = null;
    buffered = null;
    markAdmin();
  });
}

/**
 * Restart the fight with whatever is selected now. Defaults to the fighters
 * already in the arena, so an arena swap keeps them.
 */
function hotRestart(p1, p2) {
  if (state.screen !== 'fight' || state.fighters.length < 2) return;
  startMatch(p1 ?? state.fighters[0].id, p2 ?? state.fighters[1].id, { instant: true });
}

/** Lights whichever arena and fighters are actually in the arena right now. */
function markAdmin() {
  for (const btn of ui.adminStages.children) {
    btn.classList.toggle('active', btn.dataset.stage === state.stageId);
  }
  for (const [slot, el] of [[0, ui.adminP1], [1, ui.adminP2]]) {
    const id = state.fighters[slot]?.id;
    for (const btn of el.children) btn.classList.toggle('active', btn.dataset.char === id);
  }
  // Neither side is anybody's player once both are on a brain.
  ui.adminLabelP1.textContent = demo.active ? 'Fighter 1' : 'Player 1';
  ui.adminLabelP2.textContent = demo.active
    ? 'Fighter 2'
    : (state.twoPlayer ? 'Player 2' : 'Opponent');
  ui.adminDemo.classList.toggle('active', demo.active);
}

/**
 * `instant` drops straight into the fight - no announcer, no banner, no
 * ROUND.startDelay. It is what the admin strip restarts with: flicking between
 * arenas and fighters to demo them shouldn't cost two and a half seconds of
 * "ROUND ONE" every time.
 */
function beginRound(number, { instant = false } = {}) {
  const [a, b] = state.fighters;
  a.resetForRound(VIEW.w * 0.34, 1);
  b.resetForRound(VIEW.w * 0.66, -1);
  /*
   * Applied after the reset, which is what restores full health - and to every
   * round, not just the first, or round two would quietly start healthy again
   * and the thing being tested would vanish mid-match.
   */
  if (state.startDamaged) {
    for (const f of [a, b]) {
      f.health = Math.floor(ROUND.health * COMBAT.damagedAt);
      f.updateAnimSet();
    }
  }
  state.hud.reset();
  state.match.timer = ROUND.time;
  state.match.number = number;

  if (instant) {
    state.match.phase = 'fight';
    state.match.phaseTimer = 0;
    state.match.banner = '';
    state.match.bannerTimer = 0;
    state.match.bannerScale = 1;
    return;
  }

  state.match.phase = 'intro';
  state.match.phaseTimer = ROUND.startDelay;
  const final = number > ROUND.wins;
  state.match.banner = final ? 'FINAL ROUND' : `ROUND ${number}`;
  state.match.bannerScale = 1;
  // The announcer calls it over the intro; its "FIGHT!" lands on the phase flip.
  playRoundCall(number, final);
}

function roundNumber() {
  return state.fighters.reduce((n, f) => n + f.wins, 1);
}

function endRound(winner) {
  const m = state.match;
  if (m.phase !== 'fight') return;
  m.phase = 'over';
  m.phaseTimer = ROUND.endDelay;

  audio.play('bell', { gain: 0.8 });

  if (winner === null) {
    m.banner = 'DRAW';
  } else {
    winner.wins += 1;
    const matchOver = winner.wins >= ROUND.wins;
    m.banner = matchOver ? `${CHARACTERS[winner.id].name} WINS` : 'K.O.';
    m.matchOver = matchOver;
    // She gets her breath back before gloating.
    audio.play('victory', { x: winner.x, voice: winner.id, delay: 1.1 });
    if (matchOver) audio.swellCrowd(2.4, 2.2);
  }
  state.stage.flash = 1;
  state.stage.impact(11);
}

/* ------------------------------------------------------------------ loop --- */

let last = performance.now();

function loop(now) {
  let dt = (now - last) / 1000;
  last = now;
  dt = Math.min(dt, 1 / 20); // don't let a stalled tab teleport anyone

  const pauseBtn = document.getElementById('btn-pause');
  if (pauseBtn) pauseBtn.classList.toggle('hidden', state.screen !== 'fight');
  if (state.screen !== 'fight' && matchPaused) setMatchPaused(false);
  if (state.screen === 'fight' && !matchPaused) update(dt);
  // The busts only breathe on the screen you can see them on.
  else if (state.screen === 'select') { portraitP1.tick(dt); portraitP2.tick(dt); }
  render();
  /*
   * A press made during a hitstop freeze has to survive it.
   *
   * `update` returns early for the whole freeze - five to twelve frames on every
   * hit landed or taken - so the intent is never read on those frames. Clearing
   * the edge here anyway threw the press away unread, which is why jumping out
   * of a trade so often did nothing. Holding it costs nothing: `wasPressed` is
   * an edge, so it fires exactly once on the first frame that actually reads it.
   */
  if (!(state.screen === 'fight' && state.hitstop > 0)) input.endFrame();
  requestAnimationFrame(loop);
}

function update(dt) {
  const m = state.match;
  const [p1, p2] = state.fighters;

  state.stage.update(dt);

  // Impact freeze: hold the frame for a beat so hits read as heavy.
  if (state.hitstop > 0) {
    state.hitstop -= dt;
    state.hud.update(dt, state.fighters);
    updateParticles(dt);
  if (Array.isArray(state.fighters) && state.fighters.length) updateSyllables80(dt, state.fighters);
    return;
  }

  // Nothing from the bar carries across a round break.
  if (m.phase !== 'fight') queuedAction = null;
  if (m.phase !== 'fight') { syllables80Blood.length = 0; syllables80Bursts.length = 0; }

  if (m.phase === 'intro') {
    m.phaseTimer -= dt;
    m.bannerScale = 1 + Math.max(0, m.phaseTimer - ROUND.startDelay + 0.25) * 1.5;
    // Both fighters idle through the announcement.
    p1.update(dt, EMPTY_INTENT, p2);
    p2.update(dt, EMPTY_INTENT, p1);
    if (m.phaseTimer <= 0) {
      m.phase = 'fight';
      m.banner = 'FIGHT!';
      m.bannerTimer = 0.75;
      // No bell here - the announcer's "FIGHT!" lands on this frame instead.
      audio.swellCrowd(1.7, 0.9);
    }
  } else if (m.phase === 'fight') {
    if (m.bannerTimer > 0) {
      m.bannerTimer -= dt;
      if (m.bannerTimer <= 0) m.banner = '';
    }

    // demo: holds the clock and tops both fighters up, so a take can run as long
    // as the recording needs.
    if (demo.active) demo.sustain(m, state.fighters);

    m.timer -= dt;
    if (m.timer <= 0) {
      m.timer = 0;
      // Time out: whoever kept more health takes the round.
      if (p1.health === p2.health) endRound(null);
      else endRound(p1.health > p2.health ? p1 : p2);
    }

    // demo: both sides on their own brain, leashed to the middle of their half.
    const i1 = demo.active
      ? resolveStance(demo.intentFor(0, p1, p2, dt), p1.airborne)
      : playerIntent(p1, dt);
    const i2 = demo.active
      ? resolveStance(demo.intentFor(1, p2, p1, dt), p2.airborne)
      : (state.cpu
        ? resolveStance(state.cpu.think(p2, p1, dt), p2.airborne)
        : resolveStance(input.intentFor(2), p2.airborne));

    p1.update(dt, i1, p2);
    p2.update(dt, i2, p1);

    separate(p1, p2);
    resolveHopinLanding(p1, p2);
    resolveHopinLanding(p2, p1);
    updateHopinTailShake(p1);
    updateHopinTailShake(p2);
    for (const f of [p1, p2]) {
      if (f && f.id === 'nvck' && nvckHopinActive && (f.state === 'hit' || f.state === 'airhit' || f.state === 'down' || f.state === 'stunned' || f.state === 'ko' || f.hurtTimer > 0)) {
        stopNvckHopinVoice();
      }
    }
    resolveHits(p1, p2);
    resolveHits(p2, p1);

    if (p1.defeated || p2.defeated) {
      endRound(p1.defeated && p2.defeated ? null : (p1.defeated ? p2 : p1));
    }
  } else if (m.phase === 'over') {
    m.phaseTimer -= dt;
    p1.update(dt, EMPTY_INTENT, p2);
    p2.update(dt, EMPTY_INTENT, p1);
    if (m.phaseTimer <= 0) {
      if (m.matchOver) {
        m.matchOver = false;
        state.screen = 'select';
        state.fighters.forEach((f) => { f.wins = 0; });
        showSelect();
      } else {
        beginRound(roundNumber());
      }
    }
  }

  state.hud.update(dt, state.fighters);
  updateParticles(dt);
  if (Array.isArray(state.fighters) && state.fighters.length) updateSyllables80(dt, state.fighters);
}

function resolveHits(attacker, defender) {
  if (attacker.anim === 'hopin') return;
  const box = attacker.hitbox();
  if (!box) return;
  // Nothing connects with someone on the floor, or just off it.
  if (defender.invulnerable) return;
  if (!overlaps(box, defender.hurtbox())) return;

  attacker.hasHit = true;
  // Hitting back breaks the chain you're on - the knockdown is for standing
  // there eating them, not for being in a long exchange.
  attacker.chain = 0;

  // Landing one on her is what wakes the CPU. Swinging at thin air isn't enough -
  // this used to fire off `p1.state === 'attack'`, so shadow-boxing across the
  // arena set her off before the player had touched her.
  if (state.cpu && attacker === state.fighters[0] && defender === state.fighters[1]) {
    state.cpu.provoke();
  }

  const move = attacker.move;
  const damage = move?.damage ?? 10;
  const hitstun = move?.hitstun ?? 0.4;

  // A guard only counts if they're holding away and on the ground.
  const guarded = defender.blocking && !defender.airborne &&
    Math.sign(attacker.x - defender.x) === defender.facing;

  // The sweep trips them rather than staggering them - but only a clean one, so
  // guarding low is still the answer to it.
  const hitDamage = move?.special ? damage * (COMBAT.specialDamageScale ?? 1) : damage;
  const isHopinTrip = move?.anim === 'hopin' || attacker.anim === 'hopin';
  const attackerGrounded = !attacker.airborne && Math.abs(attacker.y - attacker.floorY) <= 2;
  const defenderGrounded = !defender.airborne && Math.abs(defender.y - defender.floorY) <= 2;
  const shouldKnockdown = isHopinTrip
    ? (attackerGrounded && defenderGrounded)
    : Boolean(move?.knockdown);
  defender.hurt(
    hitDamage, hitstun,
    Math.sign(defender.x - attacker.x) || attacker.facing,
    guarded,
    shouldKnockdown
  );

  const cx = (box.x + box.w / 2 + defender.x) / 2;
  const cy = box.y + box.h / 2;
  spawnImpact(cx, cy, guarded);
  playHit(attacker.anim, damage, guarded, attacker, defender);

  // A heavy has to land heavier than a jab, and the freeze is where that reads.
  const weight = 1 + damage * COMBAT.hitstopPerDamage;
  state.hitstop = COMBAT.hitstopFrames * weight * (guarded ? 0.6 : 1);
  state.stage.impact(guarded ? 3 : COMBAT.shakeOnHit * (damage / 12));
  if (!guarded && (typeof spawnHitBloodSplatter === 'function' || typeof window.spawnHitBloodSplatter === 'function') && defender) {
    const __dir = (typeof attacker !== 'undefined' && attacker && Number.isFinite(attacker.x)) ? (defender.x >= attacker.x ? 1 : -1) : 1;
    const __heavy = /heavy|fierce|roundhouse|uppercut|dp/i.test(String(move?.id || move?.name || ''));
    window.__hitBloodDebugCount = (window.__hitBloodDebugCount || 0) + 1;
    window.__hitBloodLast = { x: defender.x, y: defender.y, dir: __dir, heavy: __heavy };
    (typeof spawnHitBloodSplatter === 'function' ? spawnHitBloodSplatter : window.spawnHitBloodSplatter)(defender.x, (defender.y || 0) - 48, __dir, __heavy ? 1.1 : 0.85);
  }
}


function updateHopinTailShake(fighter) {
  if (!fighter || fighter.anim !== 'hopin' || !fighter._hopinShakePeak) {
    if (fighter) fighter._hopinShakePeak = 0;
    return;
  }
  const frames = fighter.animData?.frames;
  const total = Array.isArray(frames) ? frames.length : 0;
  const startF = fighter._hopinShakeStartFrame ?? 15;
  const curF = Number(fighter.frame ?? 0);
  if (total <= startF + 1 || curF < startF) return;

  const span = Math.max(1, (total - 1) - startF);
  const t = Math.min(1, Math.max(0, (curF - startF) / span));
  const env = Math.pow(1 - t, 1.6); // gradual falloff to 0 at the last frame
  const mag = fighter._hopinShakePeak * env;

  if (mag > 0.35 && state.stage && typeof state.stage.impact === 'function') {
    state.stage.impact(mag * 0.35);
  }
  if (t >= 1 || fighter.animFinished?.()) {
    fighter._hopinShakePeak = 0;
  }
}
function resolveHopinLanding(attacker, defender) {
  if (!attacker || !defender || defender.defeated) return;

  if (attacker.anim !== 'hopin') {
    attacker._hopinWasAirborne = false;
    attacker._hopinCheckedFrame15 = false;
    attacker._hopinTouchHit = false;
    attacker._hopinPrevFrame = null;
    attacker._hopinSessionId = null;
    return;
  }

  // Detect a fresh hopin cast even if anim stayed 'hopin' across back-to-back triggers.
  const frameIdx = Math.floor(attacker.frame ?? 0);
  const prevFrame = attacker._hopinPrevFrame;
  if (prevFrame !== null && frameIdx < prevFrame) {
    attacker._hopinCheckedFrame15 = false;
    attacker._hopinTouchHit = false;
  }
  attacker._hopinPrevFrame = frameIdx;

  if (attacker.airborne) {
    attacker._hopinWasAirborne = true;
  }

  // Only evaluate once when reaching frame 15 (including 14->16 skips).
  const isFrame15 = frameIdx === 15 || (prevFrame !== null && prevFrame < 15 && frameIdx >= 15);
  if (frameIdx < 15 && !isFrame15) return;
  if (attacker._hopinCheckedFrame15) return;
  if (frameIdx > 15 && !isFrame15) {
    attacker._hopinCheckedFrame15 = true;
    return;
  }

  const attGrounded = !attacker.airborne && Math.abs(attacker.y - attacker.floorY) <= 8;
  if (!attGrounded) return;

  attacker._hopinCheckedFrame15 = true;
  attacker._hopinWasAirborne = false;

  const defGrounded = !defender.airborne && Math.abs(defender.y - defender.floorY) <= 8;
  if (!defGrounded) return;

  attacker.chain = 0;

  if (state.cpu && attacker === state.fighters[0] && defender === state.fighters[1]) {
    state.cpu.provoke();
  }

  const move = attacker.move || MOVES.hopIn;
  const damage = move?.damage ?? 16;
  const hitstun = move?.hitstun ?? 0.35;
  const hitDamage = move?.special ? damage * (COMBAT.specialDamageScale ?? 1) : damage;
  const fromDir = Math.sign(defender.x - attacker.x) || attacker.facing;
  const guarded = defender.blocking && !defender.airborne &&
    Math.sign(attacker.x - defender.x) === defender.facing;

  const prevStaggers = defender.staggers ?? 0;
  defender.hurt(hitDamage, hitstun, fromDir, guarded, true);
  if ((defender.staggers ?? 0) > prevStaggers) {
    defender.stunMeter = 0;
  }
  spawnImpact(defender.x, defender.floorY - 48, guarded);
  playHit(attacker.anim, damage, guarded, attacker, defender);
  if (state.stage && typeof state.stage.impact === 'function') {
    state.stage.impact(guarded ? 5.5 : Math.max(16, (COMBAT.shakeOnHit ?? 7) * (damage / 10) * 2.2));
    attacker._hopinShakePeak = guarded ? 6 : 20;
    attacker._hopinShakeStartFrame = 15;
  }
  const weight = 1 + damage * COMBAT.hitstopPerDamage;
  state.hitstop = Math.max(state.hitstop, COMBAT.hitstopFrames * weight * (guarded ? 0.6 : 1));
}

/* ------------------------------------------------------------- particles --- */

function spawnImpact(x, y, guarded) {
  const n = guarded ? 6 : 12;
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = 60 + Math.random() * (guarded ? 130 : 260);
    state.particles.push({
      x, y,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp - 40,
      life: 0.3 + Math.random() * 0.26,
      age: 0,
      size: 2 + Math.random() * (guarded ? 2 : 4),
      guarded,
    });
  }
  state.particles.push({ x, y, life: 0.17, age: 0, burst: true, guarded });
}

function updateParticles(dt) {
  for (const p of state.particles) {
    p.age += dt;
    if (p.burst) continue;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += 620 * dt;
  }
  state.particles = state.particles.filter((p) => p.age < p.life);
}

function drawParticles(c) {
  const prevComp = c.globalCompositeOperation;
  const prevAlpha = c.globalAlpha;
  for (const p of state.particles) {
    const t = 1 - p.age / p.life;
    c.save();
    try {
      if (p.burst) {
        const r = (1 - t) * (p.guarded ? 22 : 40) + 6;
        c.globalAlpha = Math.max(0, Math.min(1, t * 0.85));
        c.strokeStyle = p.guarded ? '#9fd8ff' : '#fff2b0';
        c.lineWidth = 3;
        c.beginPath();
        c.arc(p.x, p.y, r, 0, Math.PI * 2);
        c.stroke();
      } else {
        c.globalAlpha = Math.max(0, Math.min(1, t));
        c.fillStyle = p.guarded ? '#bfe6ff' : (t > 0.55 ? '#fff6cc' : '#ff9a3c');
        c.fillRect(Math.round(p.x), Math.round(p.y), p.size, p.size);
      }
    } finally {
      c.restore();
    }
  }
  c.globalAlpha = prevAlpha;
  c.globalCompositeOperation = prevComp;
}

/* ---------------------------------------------------------------- render --- */

/**
 * Fills the bands left over either side of the 21:9 arena.
 *
 * The alternative is cropping the arena to the window's shape, and there isn't
 * room: squaring off a 16:9 display would take about 100 world px off each side,
 * while BOUNDS.left is 110 - a cornered fighter would be half off the screen.
 *
 * The two bands are treated differently because they read differently. The top
 * one is where the eye goes and where the HUD lives, so it is a flat plate: the
 * health bars and the timer ride up onto it (see render) and it becomes the
 * arcade cabinet's fascia rather than dead space. The bottom is out of the way
 * and continues pavement, so stretching the backdrop's own last row of pixels
 * down to the window edge reads as the floor running past the frame.
 */
let __letterboxGrad = null;
let __letterboxKey = '';
function drawLetterbox(c, w, h) {
  const arenaBottom = view.oy + view.h;
  const band = w - (view.ox + VIEW.w * view.scale);
  const key = `${w}|${h}|${view.oy}|${view.h}|${arenaBottom}`;
  if (!__letterboxGrad || __letterboxKey !== key) {
    __letterboxGrad = c.createLinearGradient(0, h, 0, arenaBottom);
    __letterboxGrad.addColorStop(0, 'rgba(8, 4, 15, 0.96)');
    __letterboxGrad.addColorStop(1, 'rgba(8, 4, 15, 0)');
    __letterboxKey = key;
  }
  c.fillStyle = __letterboxGrad;
  c.fillRect(0, arenaBottom, w, h - arenaBottom);
  if (band > 0) {
    c.fillStyle = 'rgba(8, 4, 15, 0.92)';
    c.fillRect(w - band, 0, band, arenaBottom);
  }
}

/**
 * A short scrim down from the top of the arena, so the HUD plate above doesn't
 * end in a hard line against the sky. It stops well short of the height a jump
 * reaches, so it never darkens a fighter.
 */
let __topScrimGrad = null;
let __topScrimDepth = 0;
function drawTopScrim(c) {
  if (view.oy <= 0) return;
  const depth = 46;
  if (!__topScrimGrad || __topScrimDepth !== depth) {
    __topScrimGrad = c.createLinearGradient(0, 0, 0, depth);
    __topScrimGrad.addColorStop(0, 'rgba(10, 5, 18, 0.92)');
    __topScrimGrad.addColorStop(1, 'rgba(10, 5, 18, 0)');
    __topScrimDepth = depth;
  }
  c.fillStyle = __topScrimGrad;
  c.fillRect(0, 0, VIEW.w, depth);
}

function render() {
  const w = canvas.width;
  const h = canvas.height;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, w, h);

  if (!state.stage) return;
  // `view.h`, not the canvas height: the band below it belongs to the admin
  // strip, and painting pavement behind an opaque DOM bar is wasted work.
  drawLetterbox(ctx, w, view.h);

  const shake = state.stage.shakeOffset();
  ctx.save();
  // World space from here down. Clipped to the arena so a shake, a stray
  // particle or the HUD can never paint into the bands.
  ctx.setTransform(view.scale, 0, 0, view.scale, view.ox, view.oy);
  ctx.beginPath();
  ctx.rect(0, 0, VIEW.w, VIEW.h);
  ctx.clip();

  ctx.save();
  ctx.translate(shake.x, shake.y);

  state.stage.drawBackground(ctx);

  if (state.screen === 'fight') {
    const order = state.fighters;
    for (const f of order) f.drawShadow(ctx);
    for (const f of order) f.draw(ctx);
    // Over the sprites: a stunned fighter has no clip of her own, so the stars
    // are the only thing telling you the opening is there.
    for (const f of order) f.drawStunFx(ctx);
    drawParticles(ctx);
    // __drawSyllables80Safe
    ctx.save();
    try {
      drawSyllables80(ctx);
    } finally {
      ctx.restore();
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
    }
  }

  state.stage.drawForeground(ctx);
  ctx.restore();

  drawTopScrim(ctx);

  // The banner belongs over the fight, so it stays inside the arena clip.
  if (state.screen === 'fight' && state.match.banner) {
    state.hud.drawBanner(ctx, state.match.banner, state.match.bannerScale ?? 1);
  }
  ctx.restore();

  // The HUD chrome rides up into the band above the arena, as far as there is
  // band to ride into - clear of the fight on 16:9, not at all on 21:9, and part
  // of the way in between. Its own clip starts at the top of the window rather
  // than the top of the arena, which is the point.
  if (state.screen === 'fight') {
    ctx.save();
    ctx.setTransform(view.scale, 0, 0, view.scale, view.ox, view.oy);
    const above = view.oy / view.scale;
    ctx.beginPath();
    ctx.rect(0, -above, VIEW.w, VIEW.h + above);
    ctx.clip();
    ctx.translate(0, -hudLift(above));
    state.hud.drawChrome(ctx, state.fighters, state.match);
    ctx.restore();
  }
}

/**
 * How far to lift the HUD chrome, given `above` world units of band. With room
 * for the whole block it is centred on the plate; without, it goes up as far as
 * the band reaches and the rest overhangs the top of the arena, where the scrim
 * is there to catch it.
 */
function hudLift(above) {
  const block = HUD.BOTTOM - HUD.TOP;
  return above >= block ? HUD.BOTTOM + (above - block) / 2 : above;
}

// Exposed so tools/shoot.mjs can assert on live state.
window.__game = state;
window.__audio = audio;
window.__tuning = tuning;

boot().catch((err) => {
  console.error(err);
  ui.boot.innerHTML =
    `<p class="boot-error">Failed to load: ${err.message}</p>`;
});
/* === SFB_MENU_GAMEPAD_POLL === */
(() => {
  const DEADZONE = 0.55;
  const MOVE_COOLDOWN_MS = 190;
  const SLIDER_STEP_MS = 110;
  const SLIDER_DELTA = 5;
  let lastMoveAt = 0;
  let selectIdx = 0;
  let pauseIdx = 0;
  let prevConfirm = false;
  let prevStart = false;
  let wasPauseOpen = false;

  function getActivePad() {
    const pads = typeof navigator.getGamepads === 'function' ? navigator.getGamepads() : [];
    if (!pads) return null;
    for (const p of pads) {
      if (p && p.connected) return p;
    }
    return null;
  }

  function isHidden(el) {
    if (!el) return true;
    if (el.classList.contains('hidden')) return true;
    return getComputedStyle(el).display === 'none';
  }

  function getSelectCards() {
    return Array.from(document.querySelectorAll('#select .cards button, #select .cards .card, #cards button, #cards .card'));
  }

  function getPauseControls() {
    return Array.from(
      document.querySelectorAll('#pause-vol-music, #pause-vol-sfx, #pause-vol-voice, #pause-overlay .sfb-pause-actions button, #pause-overlay button')
    ).filter((el, i, arr) => arr.indexOf(el) === i && !isHidden(el) && !el.disabled);
  }

  function applyFocus(list, idxRefName, nextIdx) {
    if (!list.length) return -1;
    const clamped = ((nextIdx % list.length) + list.length) % list.length;
    for (let i = 0; i < list.length; i++) {
      const active = i === clamped;
      list[i].classList.toggle('pad-focus', active);
      list[i].setAttribute('data-pad-focus', active ? '1' : '0');
    }
    list[clamped].focus?.({ preventScroll: true });
    list[clamped].scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    if (idxRefName === 'select') selectIdx = clamped;
    if (idxRefName === 'pause') pauseIdx = clamped;
    return clamped;
  }

  function adjustSlider(slider, delta) {
    const min = Number(slider.min || 0);
    const max = Number(slider.max || 100);
    const next = Math.max(min, Math.min(max, (Number(slider.value) || 0) + delta));
    if (next === Number(slider.value)) return;
    slider.value = String(next);
    slider.dispatchEvent(new Event('input', { bubbles: true }));
    slider.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function togglePauseFromPad() {
    const overlay = document.getElementById('pause-overlay');
    const pauseOpen = overlay && !isHidden(overlay);
    if (pauseOpen) {
      const resumeBtn = document.getElementById('pause-resume');
      if (resumeBtn) { resumeBtn.click(); return; }
    }
    const btnPause = document.getElementById('btn-pause');
    if (btnPause && !isHidden(btnPause)) {
      btnPause.click();
      return;
    }
    if (typeof setMatchPaused === 'function') {
      setMatchPaused(!pauseOpen);
    }
  }

  function tickMenuGamepad() {
    try {
      const selectEl = document.getElementById('select');
      const pauseEl  = document.getElementById('pause-overlay');
      const selectOpen = !!selectEl && !isHidden(selectEl);
      const pauseOpen  = !!pauseEl && !isHidden(pauseEl);
      const pad = getActivePad();

      if (pauseOpen && !wasPauseOpen) {
        const pCtrls = getPauseControls();
        if (pCtrls.length) applyFocus(pCtrls, 'pause', 0);
      }
      wasPauseOpen = pauseOpen;

      if (pad) {
        const now = performance.now();
        const lx = pad.axes?.[0] ?? 0;
        const ly = pad.axes?.[1] ?? 0;
        const dLeft  = !!pad.buttons?.[14]?.pressed || lx < -DEADZONE;
        const dRight = !!pad.buttons?.[15]?.pressed || lx > DEADZONE;
        const dUp    = !!pad.buttons?.[12]?.pressed || ly < -DEADZONE;
        const dDown  = !!pad.buttons?.[13]?.pressed || ly > DEADZONE;

        const confirmPressed = !!pad.buttons?.[0]?.pressed; // A (Xbox) / Cross (PS)
        const startPressed   = !!pad.buttons?.[9]?.pressed; // Start / Options

        if (startPressed && !prevStart) {
          if (pauseOpen) {
            const resumeBtn = document.getElementById('pause-resume');
            if (resumeBtn) resumeBtn.click();
            else togglePauseFromPad();
          } else if (!selectOpen) {
            togglePauseFromPad();
          } else {
            const startBtn = document.querySelector('#starts button:not(.hidden), #btn-start:not(.hidden), #start-match:not(.hidden)');
            if (startBtn) startBtn.click();
          }
        }

        if (pauseOpen) {
          const pCtrls = getPauseControls();
          if (pCtrls.length) {
            const current = pCtrls[Math.min(pauseIdx, pCtrls.length - 1)] || pCtrls[0];
            const isSlider = current && current.tagName === 'INPUT' && current.type === 'range';

            if (isSlider && (dLeft || dRight)) {
              if (now - lastMoveAt >= SLIDER_STEP_MS) {
                adjustSlider(current, dLeft ? -SLIDER_DELTA : SLIDER_DELTA);
                lastMoveAt = now;
              }
            } else if (now - lastMoveAt >= MOVE_COOLDOWN_MS) {
              if (dUp || (!isSlider && dLeft))        { applyFocus(pCtrls, 'pause', pauseIdx - 1); lastMoveAt = now; }
              else if (dDown || (!isSlider && dRight)) { applyFocus(pCtrls, 'pause', pauseIdx + 1); lastMoveAt = now; }
            }

            if (confirmPressed && !prevConfirm && current && !isSlider) {
              current.click();
            }
          }
        } else if (selectOpen) {
          const cards = getSelectCards();
          if (cards.length) {
            if (now - lastMoveAt >= MOVE_COOLDOWN_MS) {
              if (dLeft)       { applyFocus(cards, 'select', selectIdx - 1); lastMoveAt = now; }
              else if (dRight) { applyFocus(cards, 'select', selectIdx + 1); lastMoveAt = now; }
              else if (dUp)    { applyFocus(cards, 'select', selectIdx - 6); lastMoveAt = now; }
              else if (dDown)  { applyFocus(cards, 'select', selectIdx + 6); lastMoveAt = now; }
            }
            if (confirmPressed && !prevConfirm) {
              const target = cards[selectIdx] || cards[0];
              target?.click();
            }
          }
        }

        prevConfirm = confirmPressed;
        prevStart = startPressed;
      } else {
        prevConfirm = false;
        prevStart = false;
      }
    } catch (_) {}
    requestAnimationFrame(tickMenuGamepad);
  }

  requestAnimationFrame(tickMenuGamepad);
})();
/* === SFB_AUDIO_SYNC_HOOK === */
(() => {
  function applyAudioFromSliders() {
    const mEl = document.getElementById('pause-vol-music') || document.getElementById('menu-vol-music');
    const sEl = document.getElementById('pause-vol-sfx')   || document.getElementById('menu-vol-sfx');
    const mPct = mEl ? Math.max(0, Math.min(100, Number(mEl.value) || 0)) : null;
    const sPct = sEl ? Math.max(0, Math.min(100, Number(sEl.value) || 0)) : null;

    if (mPct !== null) {
      localStorage.setItem('sfb_vol_music', String(mPct));
      for (const id of ['menu-vol-music-val', 'pause-vol-music-val', 'admin-vol-music-val']) {
        const lbl = document.getElementById(id);
        if (lbl) lbl.textContent = mPct + '%';
      }
    }
    if (sPct !== null) {
      localStorage.setItem('sfb_vol_sfx', String(sPct));
      for (const id of ['menu-vol-sfx-val', 'pause-vol-sfx-val', 'admin-vol-sfx-val']) {
        const lbl = document.getElementById(id);
        if (lbl) lbl.textContent = sPct + '%';
      }
    }

    const audioObj = window.audio || (typeof audio !== 'undefined' ? audio : null);
    if (audioObj) {
      try {
        const ctx = audioObj.ctx || audioObj.audioCtx || audioObj.context;
        if (ctx && ctx.state === 'suspended' && typeof ctx.resume === 'function') {
          ctx.resume().catch(() => {});
        }
      } catch (_) {}

      if (mPct !== null) {
        const mVal = mPct / 100;
        if (typeof audioObj.setMusicVolume === 'function') audioObj.setMusicVolume(mVal);
        else if (typeof audioObj.setVolume === 'function') audioObj.setVolume('music', mVal);
        if (audioObj.musicGain?.gain) audioObj.musicGain.gain.value = mVal;
        if (audioObj.musicEl) {
          audioObj.musicEl.volume = mVal;
          if (mVal > 0 && audioObj.musicEl.paused) audioObj.musicEl.play?.().catch(() => {});
        }
        if (mVal > 0 && typeof audioObj.playMusic === 'function' && audioObj.musicPaused) {
          audioObj.playMusic();
        }
      }

      if (sPct !== null) {
        const sVal = sPct / 100;
        if (typeof audioObj.setSfxVolume === 'function') audioObj.setSfxVolume(sVal);
        else if (typeof audioObj.setVolume === 'function') audioObj.setVolume('sfx', sVal);
        if (audioObj.sfxGain?.gain) audioObj.sfxGain.gain.value = sVal;
      }
    }
  }

  for (const id of ['pause-vol-music', 'pause-vol-sfx', 'menu-vol-music', 'menu-vol-sfx']) {
    const el = document.getElementById(id);
    if (!el || el.dataset.sfbAudioHooked) continue;
    el.dataset.sfbAudioHooked = '1';
    el.addEventListener('input', applyAudioFromSliders);
    el.addEventListener('change', applyAudioFromSliders);
  }

  window.sfbApplyAudioFromSliders = applyAudioFromSliders;
})();
/* === SFB_PAD_BACK === */
(() => {
let prevBackPressed = false;
let blockCombatBtn1UntilRelease = false;

function anyPadBtn1Pressed() {
const pads = navigator.getGamepads ? navigator.getGamepads() : [];
for (const pad of pads) {
  if (pad && pad.buttons && pad.buttons[1] && pad.buttons[1].pressed) {
    return true;
  }
}
return false;
}

// Intercept synthetic or mapped kick keys briefly if triggered right on unpause.
const origGetGamepads = navigator.getGamepads ? navigator.getGamepads.bind(navigator) : null;
if (origGetGamepads) {
navigator.getGamepads = function () {
  const pads = origGetGamepads();
  if (!blockCombatBtn1UntilRelease) return pads;

  let stillHeld = false;
  for (const pad of pads) {
    if (pad && pad.buttons && pad.buttons[1] && pad.buttons[1].pressed) {
      stillHeld = true;
      break;
    }
  }
  if (!stillHeld) {
    blockCombatBtn1UntilRelease = false;
    return pads;
  }

  const pauseOverlay = document.getElementById('pause-overlay');
  const isPaused = pauseOverlay && !pauseOverlay.classList.contains('hidden');
  if (isPaused) return pads;

  // Return shallow clones with button 1 masked off until released.
  return Array.from(pads, (pad) => {
    if (!pad || !pad.buttons || !pad.buttons[1]) return pad;
    const buttons = pad.buttons.map((b, idx) =>
      idx === 1 ? { pressed: false, touched: false, value: 0 } : b
    );
    return new Proxy(pad, {
      get(target, prop) {
        if (prop === 'buttons') return buttons;
        const val = Reflect.get(target, prop, target);
        return typeof val === 'function' ? val.bind(target) : val;
      }
    });
  });
};
}

function pollPadBack() {
const pressed = anyPadBtn1Pressed();
if (pressed && !prevBackPressed) {
  const pauseOverlay = document.getElementById('pause-overlay');
  const pickBack = document.getElementById('pick-back');
  if (pauseOverlay && !pauseOverlay.classList.contains('hidden')) {
    const resumeBtn = document.getElementById('pause-resume');
    blockCombatBtn1UntilRelease = true;
    if (resumeBtn) resumeBtn.click();
  } else if (pickBack && !pickBack.classList.contains('hidden')) {
    pickBack.click();
  }
}
prevBackPressed = pressed;
requestAnimationFrame(pollPadBack);
}
requestAnimationFrame(pollPadBack);
})();
/* === SFB_AUDIO_RESUME_FIX === */
(() => {
  const contexts = new Set();

  function trackContext(ctx) {
    if (ctx && typeof ctx.resume === 'function') contexts.add(ctx);
  }

  const OrigCtx = window.AudioContext || window.webkitAudioContext;
  if (OrigCtx && !OrigCtx.__sfbTracked) {
    function TrackedAudioContext(...args) {
      const ctx = new OrigCtx(...args);
      trackContext(ctx);
      return ctx;
    }
    TrackedAudioContext.prototype = OrigCtx.prototype;
    Object.setPrototypeOf(TrackedAudioContext, OrigCtx);
    TrackedAudioContext.__sfbTracked = true;
    window.AudioContext = TrackedAudioContext;
    if (window.webkitAudioContext) window.webkitAudioContext = TrackedAudioContext;
  }

  function isTitleVisible() {
    const t = document.getElementById('title-screen');
    if (!t) return false;
    if (t.classList.contains('hidden') || t.classList.contains('is-dismissed')) return false;
    return getComputedStyle(t).display !== 'none';
  }

  function collectAudioObjects() {
    const objs = [];
    for (const key of ['audio', 'SFB_AUDIO', 'gameAudio', 'sfx', 'music']) {
      if (window[key]) objs.push(window[key]);
    }
    try {
      if (typeof audio !== 'undefined' && audio) objs.push(audio);
    } catch {}
    return objs;
  }

  function resumeGameAudio() {
    if (isTitleVisible()) return;
    if (typeof window.sfbApplyAudioFromSliders === 'function') {
      try { window.sfbApplyAudioFromSliders(); } catch {}
    }

    for (const obj of collectAudioObjects()) {
      try {
        trackContext(obj.ctx || obj.audioCtx || obj.context);
        if (obj.musicEl && obj.musicEl.volume > 0 && obj.musicEl.paused) {
          obj.musicEl.play().catch(() => {});
        } else if (typeof obj.playMusic === 'function' && obj.musicPaused) {
          obj.playMusic();
        }
        if (typeof obj.unlock === 'function') obj.unlock();
        if (typeof obj.resume === 'function') obj.resume();
      } catch {}
    }

    for (const ctx of contexts) {
      try {
        if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      } catch {}
    }
  }

  window.sfbResumeGameAudio = resumeGameAudio;

  for (const evt of ['pointerdown', 'keydown', 'click', 'gamepadconnected']) {
    window.addEventListener(evt, () => setTimeout(resumeGameAudio, 60), { passive: true });
  }

  const titleEl = document.getElementById('title-screen');
  if (titleEl) {
    const tObs = new MutationObserver(() => {
      if (!isTitleVisible()) {
        setTimeout(resumeGameAudio, 120);
      }
    });
    tObs.observe(titleEl, { attributes: true, attributeFilter: ['class', 'style'] });
  }
})();
/* === SFB_SLIDER_SYNC === */
(() => {
const pairs = [
['music', ['menu-vol-music', 'pause-vol-music', 'admin-vol-music']],
['sfx',   ['menu-vol-sfx',   'pause-vol-sfx',   'admin-vol-sfx']],
  ['voice', ['menu-vol-voice', 'pause-vol-voice', 'admin-vol-voice']]
];

function applyChannel(channel, value) {
const num = Math.max(0, Math.min(100, Number(value) || 0));
const norm = num / 100;
for (const prefix of ['menu-vol-', 'pause-vol-', 'admin-vol-']) {
  const input = document.getElementById(prefix + channel);
  if (input && String(input.value) !== String(num)) input.value = String(num);
  const label = document.getElementById(prefix + channel + '-val');
  if (label) label.textContent = num + '%';
}
const candidates = [window.audio, window.SFB_AUDIO, window.gameAudio].filter(Boolean);
for (const obj of candidates) {
  try {
    if (channel === 'music') {
      if (typeof obj.setMusicVolume === 'function') obj.setMusicVolume(norm);
      if (obj.musicEl) obj.musicEl.volume = norm;
      if (obj.bgm) obj.bgm.volume = norm;
    } else {
      if (typeof obj.setSfxVolume === 'function') obj.setSfxVolume(norm);
      if (typeof obj.setVoiceVolume === 'function') obj.setVoiceVolume(norm);
      if (typeof obj.sfxVolume === 'number') obj.sfxVolume = norm;
    }
  } catch {}
}
document.querySelectorAll('audio').forEach((el) => {
  if (el.dataset && el.dataset.sfbChannel === channel) el.volume = norm;
});
}

for (const [channel, ids] of pairs) {
for (const id of ids) {
  const el = document.getElementById(id);
  if (!el) continue;
  const handler = () => applyChannel(channel, el.value);
  el.addEventListener('input', handler);
  el.addEventListener('change', handler);
}
}
})();

/* === SFB_SELECT_BACK_TO_TITLE === */
(() => {
  let prevBPressed = false;
  let wasOnOpponentStep = false;
  let armedAt = performance.now() + 800;
  let returning = false;

  function isElementVisible(el) {
    if (!el) return false;
    if (el.classList.contains('hidden')) return false;
    return getComputedStyle(el).display !== 'none';
  }

  function isTitleVisible() {
    const t = document.getElementById('title-screen');
    if (!t) return false;
    if (t.classList.contains('hidden') || t.classList.contains('is-dismissed')) return false;
    return getComputedStyle(t).display !== 'none';
  }

  function isOpponentOrP2Step() {
    const pickBack = document.getElementById('pick-back');
    if (isElementVisible(pickBack)) return true;

    const hint = document.getElementById('select-hint');
    const hintText = (hint && hint.textContent || '').trim();
    if (/opponent|player\s*2|\bp2\b|foe|stage|arena|versus|\bvs\b/i.test(hintText)) return true;

    return false;
  }

  function isOnFighterPickStep() {
    const sel = document.getElementById('select');
    if (!isElementVisible(sel)) return false;
    return !isOpponentOrP2Step();
  }

  function anyBPressed() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const pad of pads) {
      if (!pad || !pad.buttons) continue;
      const b1 = pad.buttons[1];
      if (b1 && (b1.pressed || b1.value > 0.2)) return true;
    }
    return false;
  }

  function returnToTitleMenu() {
    if (returning) return;
    returning = true;
    try {
      document.querySelectorAll('audio').forEach((el) => {
        el.pause();
        el.currentTime = 0;
      });
    } catch {}
    window.location.reload();
  }

  function pollBackToTitle() {
    const pressed = anyBPressed();
    const onOpp = isOpponentOrP2Step();

    if (onOpp) {
      wasOnOpponentStep = true;
    } else if (wasOnOpponentStep) {
      if (!pressed) {
        wasOnOpponentStep = false;
        armedAt = performance.now() + 250;
      }
    } else if (!isTitleVisible() && isOnFighterPickStep()) {
      if (pressed && !prevBPressed && performance.now() >= armedAt) {
        returnToTitleMenu();
        return;
      }
    }

    prevBPressed = pressed;
    requestAnimationFrame(pollBackToTitle);
  }

  requestAnimationFrame(pollBackToTitle);
})();
/* === SFB_SLIDER_GROUP_SHIFT === */
(() => {
  function shiftSliderGroup() {
    const sel = document.getElementById('select');
    const m = document.getElementById('menu-vol-music');
    const s = document.getElementById('menu-vol-sfx');
    const anchor = m || s;
    if (!sel || !anchor) return;
    let row = anchor.parentElement;
    while (row && row !== sel && row.parentElement !== sel) {
      if (s && row.contains(s)) break;
      row = row.parentElement;
    }
    if (row && row !== sel) {
      row.classList.add('sfb-slider-group-shifted');
    }
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', shiftSliderGroup, { once: true });
  } else {
    shiftSliderGroup();
  }
  setTimeout(shiftSliderGroup, 400);
})();
/* === SFB_TITLE_SCREEN === */
(() => {
  const overlay = document.getElementById('title-screen');
  if (!overlay) return;

  const titleAudio = new Audio('assets/audio/music/Fate%20Rebel%20Rumble%20Title%20Song.MP3');
  titleAudio.loop = true;
  titleAudio.preload = 'auto';
  titleAudio.dataset.sfbTitle = '1';

  let dismissed = false;
  let dismissedAt = 0;
  let dismissCooldownUntil = 0;
  let padNeedsReleaseAfterDismiss = false;
  let resetDone = false;
  let rafId = 0;
  let padNeedsRelease = true;
  let prevStartPressed = false;
  let prevAPressed = false;
  let audioUnlocked = false;
  let audioStartedAt = 0;
  const armedAt = performance.now() + 900;

  function getMusicVolume() {
    const slider = document.getElementById('menu-vol-music');
    if (slider) {
      const v = Number(slider.value);
      if (!Number.isNaN(v)) return v > 1 ? Math.min(1, v / 100) : Math.max(0, v);
    }
    return 0.7;
  }

  function syncTitleVolume() {
    if (!dismissed) titleAudio.volume = 1;
  }

  function stopTitleMusic() {
    try {
      titleAudio.pause();
      titleAudio.currentTime = 0;
      titleAudio.volume = 0;
    } catch {}
  }

  function tryPlayTitleMusic() {
    if (dismissed) return;
    syncTitleVolume();
    const p = titleAudio.play();
    if (p && typeof p.then === 'function') {
      p.then(() => {
        audioUnlocked = true;
        if (!audioStartedAt) audioStartedAt = performance.now();
      }).catch(() => {});
    }
  }

  function canDismissNow() {
    const now = performance.now();
    if (now < armedAt) return false;
    if (audioUnlocked && audioStartedAt && (now - audioStartedAt) < 900) return false;
    return true;
  }

  const origPadFn = navigator.getGamepads ? navigator.getGamepads.bind(navigator) : null;
  if (origPadFn && !origPadFn.__sfbTitleGuard) {
    const guardedPadFn = function () {
      const pads = origPadFn();
      let anyPressed = false;
      for (const pad of pads) {
        if (!pad || !pad.buttons) continue;
        if (pad.buttons.some((b) => b && (b.pressed || b.value > 0.2))) {
          anyPressed = true;
          break;
        }
      }
      if (padNeedsReleaseAfterDismiss && !anyPressed && performance.now() >= dismissCooldownUntil) {
        padNeedsReleaseAfterDismiss = false;
      }
      const maskActive = !dismissed || performance.now() < dismissCooldownUntil || padNeedsReleaseAfterDismiss;
      if (maskActive) {
        const emptyButtons = Array.from({ length: 18 }, () => ({ pressed: false, touched: false, value: 0 }));
        return Array.from(pads, (pad) => {
          if (!pad) return null;
          return {
            id: pad.id,
            index: pad.index,
            connected: pad.connected,
            mapping: pad.mapping,
            timestamp: pad.timestamp,
            buttons: emptyButtons,
            axes: pad.axes ? pad.axes.map(() => 0) : []
          };
        });
      }
      return pads;
    };
    guardedPadFn.__sfbTitleGuard = true;
    navigator.getGamepads = guardedPadFn;
  }

  function swallowPostDismissInput(e) {
    if (performance.now() < dismissCooldownUntil) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  }

  function cleanupListeners() {
    window.removeEventListener('keydown', onKeyDismiss, true);
    window.removeEventListener('input', syncTitleVolume, true);
    overlay.removeEventListener('pointerdown', onOverlayPointerDown, true);
    overlay.removeEventListener('click', onOverlayClick, true);
  }

  function resetAccidentalPickIfNeeded() {
    if (resetDone) return;
    if (performance.now() - dismissedAt > 3000) return;
    const pickBack = document.getElementById('pick-back');
    if (pickBack && !pickBack.classList.contains('hidden')) {
      resetDone = true;
      pickBack.click();
    }
  }

  function dismissTitleScreen() {
    if (dismissed) return;
    dismissed = true;
    dismissedAt = performance.now();
    dismissCooldownUntil = dismissedAt + 1200;
    padNeedsReleaseAfterDismiss = true;
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    stopTitleMusic();
    cleanupListeners();
    overlay.classList.add('is-dismissed', 'hidden');
    overlay.style.display = 'none';
    for (const evt of ['keydown', 'keyup', 'pointerdown', 'click']) {
      window.addEventListener(evt, swallowPostDismissInput, true);
      setTimeout(() => window.removeEventListener(evt, swallowPostDismissInput, true), 1250);
    }
    for (const delay of [150, 450, 900]) {
      setTimeout(resetAccidentalPickIfNeeded, delay);
    }
    if (typeof window.sfbResumeGameAudio === 'function') {
      setTimeout(() => window.sfbResumeGameAudio(), 120);
    }
  }

  function onKeyDismiss(e) {
    if (dismissed) return;
    tryPlayTitleMusic();
    if (!audioUnlocked && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    if (e.repeat || !canDismissNow()) return;
    e.preventDefault();
    dismissTitleScreen();
  }

  function readPadButtons() {
    const pads = origPadFn ? origPadFn() : (navigator.getGamepads ? navigator.getGamepads() : []);
    let aPressed = false;
    let startPressed = false;
    for (const pad of pads) {
      if (!pad || !pad.buttons) continue;
      const b0 = pad.buttons[0];
      if (b0 && (b0.pressed || b0.value > 0.2)) aPressed = true;
      const startBtn = pad.buttons[9] || pad.buttons[16];
      if (startBtn && (startBtn.pressed || startBtn.value > 0.2)) startPressed = true;
    }
    return { aPressed, startPressed };
  }

  function pollGamepadDismiss() {
    if (dismissed) return;
    const { aPressed, startPressed } = readPadButtons();
    if (padNeedsRelease) {
      if (!startPressed && !aPressed) padNeedsRelease = false;
    } else {
      const startEdge = startPressed && !prevStartPressed;
      const aEdge = aPressed && !prevAPressed;
      if (startEdge && canDismissNow()) {
        dismissTitleScreen();
        return;
      }
      if (aEdge) {
        if (!audioUnlocked) {
          tryPlayTitleMusic();
        } else if (canDismissNow()) {
          dismissTitleScreen();
          return;
        }
      }
    }
    prevStartPressed = startPressed;
    prevAPressed = aPressed;
    rafId = requestAnimationFrame(pollGamepadDismiss);
  }

  function onOverlayPointerDown(e) {
    if (dismissed) return;
    e.stopPropagation();
    tryPlayTitleMusic();
  }

  function onOverlayClick(e) {
    if (dismissed) return;
    e.preventDefault();
    e.stopPropagation();
    if (!audioUnlocked) {
      tryPlayTitleMusic();
      return;
    }
    if (!canDismissNow()) return;
    dismissTitleScreen();
  }

  overlay.classList.remove('hidden', 'is-dismissed');
  overlay.style.display = 'flex';

  overlay.addEventListener('pointerdown', onOverlayPointerDown, true);
  overlay.addEventListener('click', onOverlayClick, true);
  window.addEventListener('keydown', onKeyDismiss, true);
  window.addEventListener('input', syncTitleVolume, true);

  tryPlayTitleMusic();
  rafId = requestAnimationFrame(pollGamepadDismiss);
})();



/* === SFB_PAUSE_VOICE_SLIDER === */
(() => {
  const syncVoiceUi = () => {
    const slider = document.getElementById('pause-vol-voice');
    const lbl = document.getElementById('pause-vol-voice-val');
    if (!slider) return;
    const cur = (typeof audio?.getVoiceVolume === 'function') ? audio.getVoiceVolume() : 0.9;
    const pct = Math.round(Math.max(0, Math.min(1, cur)) * 100);
    if (document.activeElement !== slider) slider.value = String(pct);
    if (lbl) lbl.textContent = pct + '%';
  };

  const bindVoice = () => {
    const slider = document.getElementById('pause-vol-voice');
    const lbl = document.getElementById('pause-vol-voice-val');
    if (!slider) return;
    if (!slider.dataset.sfbVoiceBound) {
      slider.dataset.sfbVoiceBound = '1';
      const apply = () => {
        const raw = Number(slider.value);
        const pct = Math.max(0, Math.min(100, Number.isFinite(raw) ? raw : 0));
        if (lbl) lbl.textContent = pct + '%';
        if (typeof audio?.setVoiceVolume === 'function') {
          audio.setVoiceVolume(pct / 100);
        }
      };
      slider.addEventListener('input', apply, { passive: true });
      slider.addEventListener('change', apply, { passive: true });
      slider.addEventListener('pointerup', apply, { passive: true });
      slider.addEventListener('touchend', apply, { passive: true });
    }
    syncVoiceUi();
  };

  const btnPause = document.getElementById('btn-pause');
  if (btnPause && !btnPause.dataset.sfbVoiceSync) {
    btnPause.dataset.sfbVoiceSync = '1';
    btnPause.addEventListener('click', () => setTimeout(syncVoiceUi, 0), { passive: true });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bindVoice, { once: true });
  } else {
    bindVoice();
  }
})();
/* === END_SFB_PAUSE_VOICE_SLIDER === */





















(() => {
  if (window.__hitBloodHooked) return;
  window.__hitBloodHooked = true;
  const origSpawn = typeof spawnParticles === 'function' ? spawnParticles : null;
  if (origSpawn) {
    window.spawnParticles = function(x, y, color, count, opts) {
      const res = origSpawn.apply(this, arguments);
      try {
        const tag = (opts && (opts.kind || opts.move || opts.attack || opts.tag)) || '';
        const isSyllables80 = /syllables.?80/i.test(String(tag)) || !!window.__syllables80Active;
        const isPunchOrKick = /(punch|kick|jab|uppercut|hook|sweep|knee|elbow|strike)/i.test(String(tag)) || (!tag && (count || 0) <= 14);
        if (!isSyllables80 && isPunchOrKick && Number.isFinite(x) && Number.isFinite(y)) {
          const dir = (opts && Number.isFinite(opts.dir)) ? opts.dir : 1;
          const heavy = /(heavy|fierce|roundhouse|uppercut|dp)/i.test(String(tag));
          spawnHitBloodSplatter(x, y, dir, heavy ? 0.68 : 0.48);
        }
      } catch (_) {}
      return res;
    };
  }
})();





































