import { ACTIONS, MOVES } from './config.js';

/** How long a button stays lit after it fires. */
const FLASH_MS = 180;

/**
 * The row of buttons under the arena - one per animation the character owns, so
 * every combat action can be fired without remembering a key.
 *
 * Icons are drawn straight from the character's own atlas rather than shipped as
 * separate art, so each button shows the exact pose it plays and a rebuilt atlas
 * updates the bar for free.
 */
export class ActionBar {
  constructor(el, onAction) {
    this.el = el;
    this.onAction = onAction;
    this.buttons = new Map();
    this.timers = new Map();
  }

  /** Rebuilds the bar for whichever character the player picked. */
  build(charData) {
    this.el.innerHTML = '';
    this.buttons.clear();
    for (const t of this.timers.values()) window.clearTimeout(t);
    this.timers.clear();

    for (const action of ACTIONS) {
      // Falls back the same way the fighter does, so a move the whole cast can
      // throw has a button for the whole cast - it just shows the clip that
      // character actually plays for it.
      const fallback = MOVES[action.move]?.fallback;
      const anim = charData.anims[action.anim] ?? (fallback && charData.anims[fallback]);
      if (!anim) continue;

      const btn = document.createElement('button');
      btn.className = `action action-${action.kind}`;
      btn.type = 'button';
      btn.title = `${action.label}${action.key ? ` (${action.keyLabel})` : ''}`;

      const icon = document.createElement('canvas');
      icon.className = 'action-icon';
      icon.width = 56;
      icon.height = 56;
      drawIcon(icon, anim, iconFrame(anim));

      const name = document.createElement('span');
      name.className = 'action-name';
      name.textContent = action.label;

      const key = document.createElement('span');
      key.className = 'action-key';
      key.textContent = action.keyLabel;

      btn.append(icon, name, key);
      // Keep focus on the page so the keyboard controls stay live after a click.
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        btn.blur();
        this.onAction(action.id);
      });

      this.el.appendChild(btn);
      this.buttons.set(action.id, btn);
    }
  }

  /**
   * Lights a button up briefly, so a keypress reads on the bar too. The class has
   * to come back off on a timer - nothing else removes it, and a button left lit
   * reads as stuck.
   */
  flash(id) {
    const btn = this.buttons.get(id);
    if (!btn) return;
    window.clearTimeout(this.timers.get(id));
    btn.classList.remove('fired');
    // Restart the highlight rather than letting a rapid second press be ignored.
    void btn.offsetWidth;
    btn.classList.add('fired');
    this.timers.set(id, window.setTimeout(() => btn.classList.remove('fired'), FLASH_MS));
  }

  show(visible) {
    this.el.classList.toggle('hidden', !visible);
  }
}

/** The frame that best sells the move: first active frame, else mid-clip. */
function iconFrame(anim) {
  const frames = anim && Array.isArray(anim.frames) ? anim.frames : null;
  if (!frames || frames.length === 0) return 0;
  if (anim.kind === 'attack') {
    const i = frames.findIndex((f) => f && f.hit);
    if (i >= 0) return i;
  }
  return Math.floor(frames.length / 2);
}

function drawIcon(canvas, anim, index) {
  const ctx = canvas && canvas.getContext ? canvas.getContext('2d') : null;
  if (!ctx || !anim || !Array.isArray(anim.frames) || anim.frames.length === 0) return;
  const frame = anim.frames[index] || anim.frames[0];
  if (!frame || !frame.box) return;
  const box = frame.box;

  const sx = (index % anim.cols) * anim.frameW + box.x;
  const sy = Math.floor(index / anim.cols) * anim.frameH + box.y;

  // Fit the silhouette inside the button, never blowing it up past 1:1.
  const scale = Math.min(canvas.width / box.w, canvas.height / box.h, 1);
  const w = Math.round(box.w * scale);
  const h = Math.round(box.h * scale);

  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(
    anim.image,
    sx, sy, box.w, box.h,
    Math.round((canvas.width - w) / 2), Math.round((canvas.height - h) / 2), w, h
  );
}


