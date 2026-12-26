/**
 * Live tuning panel (press T).
 *
 * Every slider drives the real constant in config.js, so changes land on the next
 * frame with no reload. The point of the panel is that a tweak is never a one-way
 * door: each row carries the value the code shipped with, shown next to its own
 * reset button, and lights up while it differs. You can wander a long way from the
 * defaults and still put any single setting back without remembering what it was.
 *
 * Defaults are snapshotted from the modules at load, before any saved overrides
 * are applied, so "default" always means what the source says - not whatever the
 * value happened to be when the panel opened.
 */

import { PHYSICS, COMBAT, ROUND, MOVES, BREATH, CPU_SETTINGS } from './config.js';
import { audio, MIX } from './audio.js';

const STORE_KEY = 'streetbabe.tuning.v1';

/**
 * One tunable. `id` is the storage key, `obj[key]` is the live value.
 * `note` explains anything that doesn't take effect immediately.
 */
function row(id, obj, key, label, min, max, step, unit = '', note = '') {
  return { id, obj, key, label, min, max, step, unit, note };
}

const GROUPS = [
  {
    title: 'Movement',
    rows: [
      row('PHYSICS.walkSpeed', PHYSICS, 'walkSpeed', 'Walk speed', 60, 420, 5, 'px/s'),
      row('PHYSICS.backSpeed', PHYSICS, 'backSpeed', 'Retreat speed', 40, 420, 5, 'px/s'),
      row('PHYSICS.dashSpeed', PHYSICS, 'dashSpeed', 'Dash speed', 200, 1600, 10, 'px/s'),
      row('PHYSICS.dashTime', PHYSICS, 'dashTime', 'Dash length', 0.06, 0.5, 0.01, 's'),
      // Air time is 2v/g and peak height vÂ²/2g, so these two only mean anything
      // together - raising jump power alone buys height *and* float.
      row('PHYSICS.jumpV', PHYSICS, 'jumpV', 'Jump power', 300, 1600, 10, 'px/s'),
      row('PHYSICS.gravity', PHYSICS, 'gravity', 'Gravity', 400, 5000, 20, 'px/sÂ²'),
      row('PHYSICS.minSeparation', PHYSICS, 'minSeparation', 'Body spacing', 60, 200, 2, 'px'),
    ],
  },
  {
    title: 'Impact',
    rows: [
      row('COMBAT.hitstopFrames', COMBAT, 'hitstopFrames', 'Hit freeze', 0, 0.3, 0.005, 's'),
      row('COMBAT.hitstopPerDamage', COMBAT, 'hitstopPerDamage', 'Freeze per damage',
        0, 0.15, 0.005, 'Ã—'),
      row('COMBAT.shakeOnHit', COMBAT, 'shakeOnHit', 'Screen shake', 0, 24, 0.5, 'px'),
      row('PHYSICS.pushback', PHYSICS, 'pushback', 'Knockback', 0, 140, 2, 'px'),
      row('PHYSICS.blockPushback', PHYSICS, 'blockPushback', 'Guard knockback', 0, 140, 2, 'px'),
      row('COMBAT.airHitPop', COMBAT, 'airHitPop', 'Air-hit pop', 0, 700, 10, 'px/s'),
      row('COMBAT.airHitPush', COMBAT, 'airHitPush', 'Air-hit shove', 0, 700, 10, 'px/s'),
      row('COMBAT.inputBuffer', COMBAT, 'inputBuffer', 'Input buffer', 0, 0.4, 0.01, 's'),
      row('COMBAT.hurtWidth', COMBAT, 'hurtWidth', 'Hurtbox width', 30, 180, 2, 'px'),
      row('COMBAT.blockDamageScale', COMBAT, 'blockDamageScale', 'Chip damage', 0, 1, 0.01, 'Ã—'),
    ],
  },
  {
    title: 'Damage',
    rows: [
      row('MOVES.punch.damage', MOVES.punch, 'damage', 'Punch', 1, 40, 1),
      row('MOVES.kick.damage', MOVES.kick, 'damage', 'Kick', 1, 40, 1),
      row('MOVES.heavyKick.damage', MOVES.heavyKick, 'damage', 'Heavy kick', 1, 40, 1),
      row('MOVES.airPunch.damage', MOVES.airPunch, 'damage', 'Air punch', 1, 40, 1),
      row('MOVES.airKick.damage', MOVES.airKick, 'damage', 'Air kick', 1, 40, 1),
      row('COMBAT.specialDamageScale', COMBAT, 'specialDamageScale', 'Specials', 0.25, 3, 0.05, '×'),
    ],
  },
  {
    title: 'Round',
    rows: [
      row('ROUND.time', ROUND, 'time', 'Round clock', 10, 199, 1, 's', 'next round'),
      row('ROUND.health', ROUND, 'health', 'Health', 20, 300, 5, '', 'next round'),
      row('ROUND.wins', ROUND, 'wins', 'Rounds to win', 1, 5, 1, '', 'next match'),
      row('ROUND.startDelay', ROUND, 'startDelay', 'Intro pause', 0, 5, 0.1, 's', 'next round'),
      row('ROUND.endDelay', ROUND, 'endDelay', 'K.O. pause', 0, 6, 0.1, 's', 'next round'),
    ],
  },
  {
    title: 'Opponent',
    rows: [
      row('CPU.attackChance', CPU_SETTINGS, 'attackChance', 'Aggression', 0, 1, 0.05, 'Ã—'),
      row('CPU.attackCooldown', CPU_SETTINGS, 'attackCooldown', 'Attack gap', 0.2, 4, 0.05, 's'),
      row('CPU.guardChance', CPU_SETTINGS, 'guardChance', 'Guards', 0, 1, 0.05, 'Ã—'),
      row('CPU.approachChance', CPU_SETTINGS, 'approachChance', 'Closes in', 0, 1, 0.05, 'Ã—'),
      row('CPU.dashChance', CPU_SETTINGS, 'dashChance', 'Dashes in', 0, 1, 0.05, 'Ã—'),
      row('CPU.spacingChance', CPU_SETTINGS, 'spacingChance', 'Backs off', 0, 1, 0.05, 'Ã—'),
      row('CPU.leapChance', CPU_SETTINGS, 'leapChance', 'Jumps in', 0, 1, 0.05, 'Ã—'),
      row('CPU.decisionTime', CPU_SETTINGS, 'decisionTime', 'Reaction', 0.05, 1.2, 0.05, 's'),
      row('CPU.holdPosition', CPU_SETTINGS, 'holdPosition', 'Stay put', 0, 1, 1, '',
        'set both of these to 1 for the passive move tester'),
      row('CPU.retaliateOnly', CPU_SETTINGS, 'retaliateOnly', 'Only retaliate', 0, 1, 1, '',
        'set both of these to 1 for the passive move tester'),
    ],
  },
  {
    title: 'Audio',
    onChange: () => audio.applyMix(),
    rows: [
      row('MIX.master', MIX, 'master', 'Master', 0, 1.5, 0.01),
      row('MIX.music', MIX, 'music', 'Music', 0, 1, 0.01),
      row('MIX.sfx', MIX, 'sfx', 'Impacts', 0, 1.5, 0.01),
      row('MIX.voice', MIX, 'voice', 'Voice', 0, 1.5, 0.01),
      row('MIX.crowd', MIX, 'crowd', 'Crowd', 0, 1.5, 0.01),
    ],
  },
  {
    title: 'Animation',
    rows: [
      row('BREATH.rate', BREATH, 'rate', 'Breathing rate', 0, 2, 0.01, 'Hz'),
      row('BREATH.amplitude', BREATH, 'amplitude', 'Breathing depth', 0, 10, 0.5, 'px'),
    ],
  },
];

// One flat list over the same row objects the groups hold - not copies, so the
// snapshot below and the UI are looking at exactly the same records.
const ALL_ROWS = [];
for (const g of GROUPS) {
  for (const r of g.rows) {
    r.group = g;
    // Snapshot first, so "default" is always the value the code shipped with.
    r.def = r.obj[r.key];
    ALL_ROWS.push(r);
  }
}

const decimalsFor = (step) => (String(step).split('.')[1] || '').length;
const fmt = (v, step) => v.toFixed(decimalsFor(step));

/* ------------------------------------------------------------ persistence --- */

function loadOverrides() {
  try {
    return JSON.parse(localStorage.getItem(STORE_KEY) || '{}');
  } catch {
    return {};
  }
}

function saveOverrides() {
  const out = {};
  for (const r of ALL_ROWS) if (r.obj[r.key] !== r.def) out[r.id] = r.obj[r.key];
  try {
    if (Object.keys(out).length) localStorage.setItem(STORE_KEY, JSON.stringify(out));
    else localStorage.removeItem(STORE_KEY);
  } catch { /* private browsing; the panel still works for this session */ }
}

/* ------------------------------------------------------------------ panel --- */

export class TuningPanel {
  constructor() {
    this.el = null;
    this.rows = new Map();   // id -> { row, slider, number, resetBtn, el }
    this.applyStored();
  }

  /** Re-apply last session's tweaks over the freshly snapshotted defaults. */
  applyStored() {
    const saved = loadOverrides();
    for (const r of ALL_ROWS) {
      const v = saved[r.id];
      if (typeof v === 'number' && Number.isFinite(v)) r.obj[r.key] = v;
    }
    audio.applyMix();
  }

  mount(parent = document.body) {
    const el = document.createElement('div');
    el.id = 'tuning';
    el.className = 'hidden';
    el.innerHTML = `
      <header>
        <span class="tune-title">TUNING</span>
        <button type="button" class="tune-all">Reset all</button>
        <button type="button" class="tune-close" title="Close (T)">Ã—</button>
      </header>
      <div class="tune-body"></div>
      <footer class="tune-foot">Each row shows the value from the code &mdash;
        <span class="tune-glyph">âŸ²</span> puts that one setting back.</footer>`;

    const body = el.querySelector('.tune-body');
    for (const group of GROUPS) body.appendChild(this.buildGroup(group));

    el.querySelector('.tune-all').addEventListener('click', () => this.resetAll());
    el.querySelector('.tune-close').addEventListener('click', () => this.show(false));
    // Typing in here must never reach the fighters.
    el.addEventListener('keydown', (e) => e.stopPropagation());

    parent.appendChild(el);
    this.el = el;
    this.refresh();
    return this;
  }

  buildGroup(group) {
    const section = document.createElement('section');
    section.className = 'tune-group';

    const head = document.createElement('h3');
    head.innerHTML = `<span>${group.title}</span>`;
    const groupReset = document.createElement('button');
    groupReset.type = 'button';
    groupReset.className = 'tune-group-reset';
    groupReset.textContent = 'reset';
    groupReset.title = `Reset every ${group.title.toLowerCase()} setting to its code default`;
    groupReset.addEventListener('click', () => {
      for (const r of group.rows) this.set(r, r.def);
    });
    head.appendChild(groupReset);
    section.appendChild(head);

    for (const r of group.rows) section.appendChild(this.buildRow(r, group));
    return section;
  }

  buildRow(r, group) {
    const wrap = document.createElement('div');
    wrap.className = 'tune-row';

    const label = document.createElement('label');
    label.className = 'tune-label';
    label.textContent = r.label;
    if (r.note) label.title = `Takes effect ${r.note}`;

    const slider = document.createElement('input');
    slider.type = 'range';
    slider.className = 'tune-slider';
    Object.assign(slider, { min: r.min, max: r.max, step: r.step });

    const number = document.createElement('input');
    number.type = 'number';
    number.className = 'tune-num';
    Object.assign(number, { min: r.min, max: r.max, step: r.step });

    const unit = document.createElement('span');
    unit.className = 'tune-unit';
    unit.textContent = r.unit;

    // The whole point: the shipped value, always on screen next to the reset.
    const def = document.createElement('span');
    def.className = 'tune-def';
    def.textContent = fmt(r.def, r.step);
    def.title = 'Value in the code';

    const reset = document.createElement('button');
    reset.type = 'button';
    reset.className = 'tune-reset';
    reset.textContent = 'âŸ²';
    reset.title = `Reset to ${fmt(r.def, r.step)} (code default)`;
    reset.addEventListener('click', () => this.set(r, r.def));

    slider.addEventListener('input', () => this.set(r, Number(slider.value)));
    const commit = () => {
      const v = Number(number.value);
      if (Number.isFinite(v)) this.set(r, Math.min(r.max, Math.max(r.min, v)));
      else this.refreshRow(r);
    };
    number.addEventListener('change', commit);
    number.addEventListener('blur', commit);

    wrap.append(label, slider, number, unit, def, reset);
    this.rows.set(r.id, { r, group, wrap, slider, number, reset });
    return wrap;
  }

  /** Write a value through to the live constant and update the row. */
  set(r, value) {
    r.obj[r.key] = value;
    r.group?.onChange?.();
    this.refreshRow(r);
    saveOverrides();
  }

  resetAll() {
    for (const r of ALL_ROWS) r.obj[r.key] = r.def;
    audio.applyMix();
    this.refresh();
    saveOverrides();
  }

  refresh() {
    for (const r of ALL_ROWS) this.refreshRow(r);
  }

  refreshRow(r) {
    const ui = this.rows.get(r.id);
    if (!ui) return;
    const v = r.obj[r.key];
    ui.slider.value = String(v);
    if (document.activeElement !== ui.number) ui.number.value = fmt(v, r.step);
    // Modified rows announce themselves, so a stray tweak is easy to spot.
    const changed = v !== r.def;
    ui.wrap.classList.toggle('modified', changed);
    ui.reset.disabled = !changed;
  }

  show(visible) {
    this.el?.classList.toggle('hidden', !visible);
  }

  toggle() {
    if (!this.el) return false;
    const open = this.el.classList.contains('hidden');
    this.show(open);
    return open;
  }
}

export const tuning = new TuningPanel();

