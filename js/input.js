import { P1_KEYS, P2_KEYS } from './config.js';

/** Two taps closer together than this on the same key are a dash. */
const DOUBLE_TAP = 280;

/**
 * Every code either player has bound, whatever it is bound to.
 *
 * The game swallows all of them so the browser can't act on them as well. It
 * matters far more than the arrows-and-space it used to cover: Ctrl is the guard
 * and A/S/D/F are the four attack buttons, so blocking and then throwing a punch
 * is Ctrl+D, a kick is Ctrl+S and a jab is Ctrl+F - bookmark, save page and open
 * the find bar.
 *
 * Built from the key maps rather than written out, so a rebind can't leave a
 * key un-swallowed.
 */
const BOUND_KEYS = new Set(
  [P1_KEYS, P2_KEYS].flatMap((map) => Object.values(map)).filter(Boolean),
);

/** Keyboard state plus the per-frame "intent" the fighters consume. */
export class Input {
  constructor() {
    this.down = new Set();
    this.pressed = new Set();
    this.tapAt = new Map();     // code -> when it was last pressed
    this.doubled = new Set();   // codes whose current press was the second tap
    window.addEventListener('keydown', (e) => {
      if (isTyping(e)) return;
      /*
       * Claim the key before anything else, including the repeat check.
       *
       * A held key repeats, and each repeat is a fresh chance for the browser to
       * act on it - holding the duck and tapping a button was firing browser
       * shortcuts even though the first press had been swallowed. Nothing above
       * this line may return early.
       */
      if (BOUND_KEYS.has(e.code)) e.preventDefault();
      if (e.repeat) return;
      const now = performance.now();
      if (now - (this.tapAt.get(e.code) ?? -Infinity) <= DOUBLE_TAP) this.doubled.add(e.code);
      else this.doubled.delete(e.code);
      this.tapAt.set(e.code, now);
      this.down.add(e.code);
      this.pressed.add(e.code);
    });
    window.addEventListener('keyup', (e) => {
      if (BOUND_KEYS.has(e.code) && !isTyping(e)) e.preventDefault();
      // Released unconditionally: if you press a key and then click into the
      // tuning panel, the release still has to land or the fighter holds it.
      this.down.delete(e.code);
    });
    window.addEventListener('blur', () => this.down.clear());
  }

  isDown(code) { return this.down.has(code); }
  wasPressed(code) { return this.pressed.has(code); }

  /** Call once at the end of each frame. */
  endFrame() { this.pressed.clear(); }

  intentFor(player) {
    const k = player === 1 ? P1_KEYS : P2_KEYS;
    // The four attack buttons. Which move each one produces depends on the
    // stance, and that's `airify`/`crouchify`'s job, not this one's.
    let attack = null;
    if (this.wasPressed(k.jab)) attack = 'jab';
    else if (this.wasPressed(k.punch)) attack = 'punch';
    else if (this.wasPressed(k.kick)) attack = 'kick';
    else if (this.wasPressed(k.heavy)) attack = 'heavyKick';

    // Double-tapping a direction dashes that way. Only on the frame of the
    // second tap, so holding the key afterwards just walks.
    let dash = 0;
    if (this.isDoubleTap(k.right)) dash = 1;
    else if (this.isDoubleTap(k.left)) dash = -1;

    return {
      moveX: (this.isDown(k.right) ? 1 : 0) - (this.isDown(k.left) ? 1 : 0),
      // Up jumps and down crouches. Space jumps too, where a player has one.
      up: this.wasPressed(k.up) || Boolean(k.jump && this.wasPressed(k.jump)),
      down: this.isDown(k.down),
      block: Boolean(k.block && this.isDown(k.block)),
      attack,
      dash,
    };
  }

  isDoubleTap(code) {
    return this.pressed.has(code) && this.doubled.has(code);
  }
}

export const EMPTY_INTENT = {
  moveX: 0, up: false, down: false, block: false, attack: null, dash: 0,
};

/**
 * True when the key belongs to a form field - the tuning panel's sliders and
 * number boxes would otherwise walk the fighter around while you type in them.
 */
export function isTyping(e) {
  const el = e.target;
  return el instanceof HTMLElement &&
    (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' ||
     el.isContentEditable);
}

/**
 * In the air, either punch button throws the jump punch and either kick button
 * throws the jump kick. Moves already named as aerials pass straight through.
 */
export function airify(intent, airborne) {
  if (!airborne || !intent.attack) return intent;
  const map = { jab: 'airPunch', punch: 'airPunch', kick: 'airKick', heavyKick: 'airKick' };
  return { ...intent, attack: map[intent.attack] || intent.attack };
}

/**
 * The same trick on the floor: holding down turns the standing normals into the
 * crouching ones. Named crouch moves (what the action bar sends) pass through,
 * and the crouching normals are still gated on actually being crouched - see
 * `Fighter.startAttack`.
 *
 * Both pairs of buttons split down here: the light one of each is the quick low,
 * and the strong one is the committed version - the heavy crouching punch, and
 * the spinning sweep that knocks them over.
 */
export function crouchify(intent, airborne) {
  if (airborne || !intent.down || !intent.attack) return intent;
  const map = {
    jab: 'crouchPunch', punch: 'crouchHeavyPunch',
    kick: 'crouchKick', heavyKick: 'crouchSweep',
  };
  return { ...intent, attack: map[intent.attack] || intent.attack };
}

/** Both stance rewrites, in the order the fighter resolves them. */
export function resolveStance(intent, airborne) {
  return crouchify(airify(intent, airborne), airborne);
}
