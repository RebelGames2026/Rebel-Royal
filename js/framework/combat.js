/**
 * Combat resolution, reusable across packs.
 *
 * Extracted from `game.resolveHits`: given an attacker and a defender, work
 * out whether the attacker's active frame connects, whether it was guarded,
 * and apply the consequences through `Fighter.hurt`. Presentation (hitstop,
 * shake, particles, sound, CPU provocation) is reported back as an event
 * through `onHit`, so this module stays game-agnostic and unit-testable.
 */

import { COMBAT } from '../config.js';
import { overlaps, separate } from '../fighter.js';

export { overlaps, separate };

export class CombatSystem {
  /**
   *   onHit(event)  called once per connected hit with
   *                 { attacker, defender, damage, hitstun, guarded, knockdown,
   *                   x, y, hitstop }
   */
  constructor({ onHit } = {}) {
    this.onHit = onHit || (() => {});
  }

  /**
   * Test one direction (attacker → defender). Returns the hit event, or
   * null when nothing connects this frame.
   */
  resolve(attacker, defender) {
    const box = attacker.hitbox();
    if (!box) return null;
    if (defender.invulnerable) return null;
    if (!overlaps(box, defender.hurtbox())) return null;

    attacker.hasHit = true;
    // Hitting back breaks the chain you are on (see Fighter.hurt).
    attacker.chain = 0;

    const move = attacker.move;
    const damage = move?.damage ?? 10;
    const hitstun = move?.hitstun ?? 0.4;

    // A guard only counts holding away, on the ground (mirrors the original).
    const guarded = defender.blocking && !defender.airborne &&
      Math.sign(attacker.x - defender.x) === defender.facing;

    defender.hurt(
      damage, hitstun,
      Math.sign(defender.x - attacker.x) || attacker.facing,
      guarded,
      Boolean(move?.knockdown)
    );

    // A heavy lands heavier than a jab; the freeze is where that reads.
    const weight = 1 + damage * COMBAT.hitstopPerDamage;
    const event = {
      attacker, defender, damage, hitstun, guarded,
      knockdown: Boolean(move?.knockdown),
      anim: attacker.anim,
      x: (box.x + box.w / 2 + defender.x) / 2,
      y: box.y + box.h / 2,
      hitstop: COMBAT.hitstopFrames * weight * (guarded ? 0.6 : 1),
      shake: guarded ? 3 : COMBAT.shakeOnHit * (damage / 12),
    };
    this.onHit(event);
    return event;
  }

  /** Test both directions for a pair of fighters. */
  resolvePair(a, b) {
    const hits = [];
    const ab = this.resolve(a, b);
    if (ab) hits.push(ab);
    const ba = this.resolve(b, a);
    if (ba) hits.push(ba);
    return hits;
  }
}
