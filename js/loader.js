/** Asset loading with a progress callback, so the boot screen can show a bar. */

import { STAGES } from './config.js';

export function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`failed to load ${src}`));
    img.src = src;
  });
}

export async function loadJSON(src) {
  const res = await fetch(src);
  if (!res.ok) throw new Error(`failed to load ${src}: ${res.status}`);
  return res.json();
}

/**
 * The animations of one set, named the way the sheets folder and the tag file
 * name it: `shade` is the character, `shade-hurt` her alternate set.
 *
 * Alternate sets were unreachable before this, so nothing tagged on one was ever
 * applied - `shade-hurt`'s jump, jump kick and jump punch all played straight
 * through instead of holding their airborne pose.
 */
export function animsForSet(sprites, set) {
  const direct = sprites.chars?.[set];
  if (direct) return direct.anims;
  const cut = set.indexOf('-');
  if (cut < 0) return null;
  return sprites.chars?.[set.slice(0, cut)]?.variants?.[set.slice(cut + 1)]?.anims ?? null;
}

/**
 * Pulls in the sprite metadata, every character atlas, the stage and the crowd.
 * Atlases load in parallel; `onProgress` fires as each one lands.
 */
export async function loadAll(onProgress = () => {}) {
  const sprites = await loadJSON('data/sprites.json');

  /*
   * Playback sections a human tagged in AutoSprite V3 (pulled by
   * tools/pull-anim-sections.mjs, already in our frame numbering). Kept out of
   * sprites.json so re-baking the atlases can't wipe them.
   *
   * Applied BEFORE the variant fallback merge below, and that ordering matters: a
   * merged variant shares the base set's clip OBJECTS for everything it doesn't
   * own, so tagging one after the merge would write the variant's sections onto
   * the healthy clip too. Up here a set can only ever tag art it actually has.
   */
  try {
    const tagged = await loadJSON('data/anim-sections.json');
    for (const [set, anims] of Object.entries(tagged)) {
      const own = animsForSet(sprites, set);
      for (const [anim, entry] of Object.entries(anims)) {
        if (own?.[anim]) own[anim].sections = entry.sections;
      }
    }
  } catch {
    // Untagged clips just play straight through.
  }

  let crowd = { members: [] };
  try {
    crowd = await loadJSON('data/crowd.json');
  } catch {
    // The crowd is decoration - the fight still works without it.
  }

  let props = { props: [] };
  try {
    props = await loadJSON('data/props.json');
  } catch {
    // So are the boats and gulls.
  }

  // Animated select-screen busts, keyed by roster id. Missing ones just leave
  // that fighter's plate empty rather than failing the boot.
  let portraits = { portraits: [] };
  try {
    portraits = await loadJSON('data/portraits.json');
  } catch {
    // The select screen still works without them.
  }

  const jobs = [];
  for (const [charId, char] of Object.entries(sprites.chars)) {
    for (const anim of Object.values(char.anims)) {
      jobs.push({ kind: 'anim', charId, anim, src: anim.file });
    }
    // Alternate sets a fighter can swap to mid-round. Loaded up front with
    // everything else, so the swap is a pointer change rather than a stall.
    for (const variant of Object.values(char.variants ?? {})) {
      for (const anim of Object.values(variant.anims)) {
        jobs.push({ kind: 'anim', charId, anim, src: anim.file });
      }
      // Anything the variant lacks comes from the base set, so a swapped
      // fighter always has all sixteen clips to draw from.
      variant.anims = { ...char.anims, ...variant.anims };
    }
  }
  // Every arena's backdrop, so switching between them is instant and the select
  // screen can preview the one you picked.
  for (const [id, arena] of Object.entries(STAGES)) {
    jobs.push({ kind: 'stage', id, src: arena.background });
  }
  for (const m of crowd.members) jobs.push({ kind: 'crowd', member: m, src: m.file });
  for (const p of props.props) jobs.push({ kind: 'prop', prop: p, src: p.file });
  for (const p of portraits.portraits) jobs.push({ kind: 'portrait', portrait: p, src: p.file });

  let done = 0;
  const total = jobs.length;
  const out = { sprites, crowd, props, portraits: {}, stages: {} };

  await Promise.all(
    jobs.map(async (job) => {
      const img = await loadImage(job.src);
      if (job.kind === 'anim') job.anim.image = img;
      else if (job.kind === 'stage') out.stages[job.id] = img;
      else if (job.kind === 'prop') job.prop.image = img;
      else if (job.kind === 'portrait') {
        job.portrait.image = img;
        out.portraits[job.portrait.id] = job.portrait;
      } else job.member.image = img;
      onProgress(++done / total);
    })
  );

  return out;
}
