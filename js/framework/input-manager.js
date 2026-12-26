/**
 * Input management, reusable across packs.
 *
 * Wraps the keyboard reader in `js/input.js` with the two pieces that used
 * to live inside `js/game.js`: pack-supplied key bindings and the attack /
 * jump input buffer. A pack rebinds both players from its `input` section
 * without touching engine code; a gamepad or AI source only has to produce
 * the same intent shape ({ moveX, up, down, block, attack, dash }).
 */

import { Input, EMPTY_INTENT, resolveStance, airify, crouchify, isTyping } from '../input.js';
import { COMBAT } from '../config.js';

export { EMPTY_INTENT, resolveStance, airify, crouchify, isTyping };

/**
 * Remembers an attack (and a jump) pressed slightly too early, so a press
 * landing during hitstun or the tail of another move still comes out.
 * Extracted verbatim from the old `playerIntent` plumbing in game.js.
 */
export class InputBuffer {
  constructor(windowSeconds = COMBAT.inputBuffer) {
    this.window = windowSeconds;
    this.attack = null;
    this.attackTimer = 0;
    this.jump = false;
    this.jumpTimer = 0;
  }

  clear() {
    this.attack = null;
    this.attackTimer = 0;
    this.jump = false;
    this.jumpTimer = 0;
  }

  /**
   * Fold this frame's raw input in and return what should be acted on.
   * The raw attack key is buffered, not the stance-resolved move, so a jab
   * buffered in the air becomes the grounded jab if she lands in time.
   */
  update(dt, { attack, up, attackStarted, airborne }) {
    if (attackStarted) this.clear();
    if (attack) {
      this.attack = attack;
      this.attackTimer = this.window;
    } else if (this.attack) {
      this.attackTimer -= dt;
      if (this.attackTimer <= 0) this.attack = null;
    }
    if (airborne) { this.jump = false; this.jumpTimer = 0; }
    if (up) {
      this.jump = true;
      this.jumpTimer = this.window;
    } else if (this.jump) {
      this.jumpTimer -= dt;
      if (this.jumpTimer <= 0) this.jump = false;
    }
    return { attack: attack || this.attack, up: up || this.jump };
  }
}

export class InputManager {
  /**
   * `bindings` is a pack `input` section: { p1, p2, doubleTapMs }.
   * Omit it to use the engine defaults from config.js.
   */
  constructor(bindings) {
    this.input = new Input(bindings);
    this.buffers = [new InputBuffer(), new InputBuffer()];
  }

  /** Rebind to a pack's key maps on the same keyboard listener. */
  rebind(bindings) {
    this.input.setBindings(bindings);
  }

  /** Raw intent for player 1 or 2, before stance resolution. */
  intentFor(player) {
    return this.input.intentFor(player);
  }

  /** Intent resolved against a fighter's stance (air / crouch rewrites). */
  stanceIntentFor(player, fighter) {
    return resolveStance(this.input.intentFor(player), fighter.airborne);
  }

  wasPressed(code) { return this.input.wasPressed(code); }

  /** Call once at the end of each rendered frame. */
  endFrame() { this.input.endFrame(); }
}
