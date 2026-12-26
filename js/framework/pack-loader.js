/**
 * Content-pack loading: the reusable half of the framework.
 *
 * A pack is a folder with a `pack.json` describing everything that used to be
 * hard-wired to one game: the roster, the stages (with optional parallax
 * layers), the ambient-prop definitions, the menu/UI theme, the music/SFX
 * banks and the keyboard bindings. `packs/manifest.json` is the central
 * registry listing every pack the build knows about.
 *
 * Loading a pack mutates the live registries in `js/config.js` (CHARACTERS,
 * STAGES, PROPS, the key maps) and applies any tuning overrides, so every
 * engine module that already reads those objects becomes pack-driven
 * without a rewrite. Engine constants stay in `config.js` as the defaults
 * and the fallback if a pack fails to load.
 */

import {
  CHARACTERS, STAGES, PROPS, P1_KEYS, P2_KEYS,
  PHYSICS, ROUND, COMBAT, CPU_SETTINGS, MOVES, ANIM_FPS,
} from '../config.js';

export const MANIFEST_URL = 'packs/manifest.json';
export const PACK_STORAGE_KEY = 'fighting-framework.pack';
export const PACK_SCHEMA_VERSION = 1;

/** Join a pack-relative path onto the pack's base ('' for the project root). */
export function packPath(pack, rel) {
  if (!rel) return rel;
  if (/^(https?:)?\/\//.test(rel) || rel.startsWith('/') || rel.startsWith('data:')) return rel;
  const base = pack?.base || '';
  return base ? base.replace(/\/?$/, '/') + rel.replace(/^\.\//, '') : rel;
}

async function fetchJSON(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`failed to load ${url}: ${res.status}`);
  return res.json();
}

export async function loadManifest(url = MANIFEST_URL) {
  const manifest = await fetchJSON(url);
  if (!Array.isArray(manifest?.packs) || !manifest.packs.length) {
    throw new Error('packs/manifest.json lists no packs');
  }
  return manifest;
}

/**
 * Which pack to boot: `?pack=<id>` wins, then the last pack the player
 * picked, then the manifest default.
 */
export function resolvePackId(manifest) {
  const fromUrl = new URLSearchParams(window.location.search).get('pack');
  if (fromUrl && manifest.packs.some((p) => p.id === fromUrl)) return fromUrl;
  try {
    const saved = window.localStorage.getItem(PACK_STORAGE_KEY);
    if (saved && manifest.packs.some((p) => p.id === saved)) return saved;
  } catch { /* private browsing: the URL/default still work */ }
  return manifest.defaultPack || manifest.packs[0].id;
}

export function rememberPack(id) {
  try { window.localStorage.setItem(PACK_STORAGE_KEY, id); } catch { /* see above */ }
  const url = new URL(window.location.href);
  url.searchParams.set('pack', id);
  window.history.replaceState(null, '', url);
}

/** Structural checks with messages a pack author can act on. */
export function validatePack(pack) {
  const fail = (msg) => { throw new Error(`pack "${pack?.id ?? '?'}": ${msg}`); };
  if (!pack || typeof pack !== 'object') fail('pack.json is not an object');
  if (!pack.id) fail('missing "id"');
  if (pack.engine?.minVersion > PACK_SCHEMA_VERSION) {
    fail(`needs engine >= ${pack.engine.minVersion}, this is ${PACK_SCHEMA_VERSION}`);
  }
  if (!pack.characters || !Object.keys(pack.characters).length) fail('no characters');
  for (const [id, c] of Object.entries(pack.characters)) {
    if (!c.name) fail(`character "${id}" has no name`);
  }
  if (!pack.stages || !Object.keys(pack.stages).length) fail('no stages');
  for (const [id, s] of Object.entries(pack.stages)) {
    if (!s.background && !s.layers?.length) fail(`stage "${id}" has neither background nor layers`);
  }
  if (!pack.data?.sprites) fail('data.sprites is required (atlas metadata)');
  return pack;
}

export async function loadPack(manifest, id) {
  const entry = manifest.packs.find((p) => p.id === id) || manifest.packs[0];
  const pack = validatePack(await fetchJSON(entry.path));
  pack.manifestEntry = entry;
  return pack;
}

/** Load the manifest and the active pack in one call. */
export async function loadActivePack() {
  const manifest = await loadManifest();
  const pack = await loadPack(manifest, resolvePackId(manifest));
  return { manifest, pack };
}

/* ------------------------------------------------------------ application --- */

function replaceRegistry(target, next) {
  for (const key of Object.keys(target)) delete target[key];
  if (next) Object.assign(target, next);
}

function deepMerge(target, source) {
  if (!source) return;
  for (const [key, value] of Object.entries(source)) {
    if (value && typeof value === 'object' && !Array.isArray(value) &&
        target[key] && typeof target[key] === 'object') {
      deepMerge(target[key], value);
    } else if (value !== undefined) {
      target[key] = value;
    }
  }
}

/**
 * Point every content registry at this pack and apply its tuning/binding
 * overrides over the engine defaults. Call before loading assets or audio.
 */
export function applyPack(pack) {
  if (pack.characters) replaceRegistry(CHARACTERS, pack.characters);
  if (pack.stages) replaceRegistry(STAGES, pack.stages);
  if (pack.props) replaceRegistry(PROPS, pack.props);

  const t = pack.tuning || {};
  deepMerge(PHYSICS, t.physics);
  deepMerge(ROUND, t.round);
  deepMerge(COMBAT, t.combat);
  deepMerge(CPU_SETTINGS, t.cpu);
  deepMerge(MOVES, t.moves);
  deepMerge(ANIM_FPS, t.animFps);

  if (pack.input?.p1) replaceRegistry(P1_KEYS, pack.input.p1);
  if (pack.input?.p2) replaceRegistry(P2_KEYS, pack.input.p2);
  return pack;
}

/**
 * Menu/UI theme: title, logo, palette, font and the card/button art.
 * DOM/CSS only — the canvas HUD reads fighter colours from the roster.
 */
export function applyPackTheme(pack) {
  const ui = pack.ui || {};
  if (pack.title) document.title = pack.title;
  if (ui.logo) {
    for (const img of document.querySelectorAll('.brand')) {
      img.src = packPath(pack, ui.logo);
      if (pack.title) img.alt = pack.title;
    }
  }
  const root = document.documentElement.style;
  const colors = ui.colors || {};
  if (colors.gold) root.setProperty('--gold', colors.gold);
  if (colors.ink) root.setProperty('--ink', colors.ink);
  if (colors.accent) root.setProperty('--accent', colors.accent);
  if (colors.pageBg) root.setProperty('--page-bg', colors.pageBg);
  if (ui.font) root.setProperty('--ui-font', ui.font);

  // The card frame and mode-button plate are CSS backgrounds; a pack swaps
  // them by overriding the two rules rather than editing the stylesheet.
  const art = [];
  if (ui.frame) art.push(`.card::after{background-image:url("${packPath(pack, ui.frame)}")}`);
  if (ui.button) art.push(`#modes button{background-image:url("${packPath(pack, ui.button)}")}`);
  if (art.length) {
    const style = document.createElement('style');
    style.dataset.packTheme = pack.id;
    style.textContent = art.join('\n');
    document.head.appendChild(style);
  }
}
