/**
 * Attract-mode demo rig. Not part of the game - a recording tool.
 *
 * Both fighters are driven by the CPU, they are leashed to the middle of their
 * own half so the framing holds for a video capture, and nothing is allowed to
 * end the round. On top of that the admin strip can change the arena or swap
 * either fighter WITHOUT restarting: the fight carries on mid-swing.
 *
 * ---------------------------------------------------------------------------
 * This module is meant to be deleted. To strip it out: remove this file, the
 * `demo` import in js/game.js, the three hook points there (all marked `demo.`),
 * and the `admin-demo` block in index.html / css.
 * ---------------------------------------------------------------------------
 */
import { CPU } from './ai.js';
import { ROUND, VIEW } from './config.js';

/**
 * How far either side of her starting mark a fighter may wander, in world px.
 *
 * The point is framing, not fairness. Left to themselves the two of them drift
 * into a corner and stay there, which records badly - the fight leaves the
 * middle of the shot and never comes back. 150px against a 1344-wide arena keeps
 * both of them in the centre two thirds while still leaving room to actually
 * back off and close again.
 */
const LEASH = 150;

/** Top both fighters back up once either drops this low, so nobody ever falls. */
const FLOOR = 0.34;

export class Demo {
  constructor() {
    this.active = false;
    /*
     * One brain per side. `CPU` keeps no reference to any fighter - it is handed
     * `self` and `foe` on every call - so these survive a character swap without
     * knowing one happened.
     */
    this.brains = [new CPU(), new CPU()];
    this.setAggression();
  }

  /**
   * The match CPU holds its fire until it has been hit (`retaliateOnly`), which
   * in a demo means two fighters staring at each other forever. Both brains are
   * armed from the first frame and swing more often than the real one.
   */
  setAggression() {
    for (const brain of this.brains) {
      brain.overrides = {
        retaliateOnly: 0,
        attackChance: 0.72,
        attackCooldown: 0.55,
        guardChance: 0.3,
        leapChance: 0.42,
        dashChance: 0.5,
        spacingChance: 0.35,
      };
      brain.provoke();
    }
  }

  setActive(on, fighters) {
    if (this.active === on) return;
    this.active = on;
    for (const brain of this.brains) {
      brain.attackCooldown = 0;
      brain.provoke();
    }
    // Their marks are wherever the round put them; re-centre so the leash has
    // somewhere sensible to hold them to even if the round drifted.
    if (on && fighters?.length === 2) {
      fighters[0].homeX = VIEW.w * 0.38;
      fighters[1].homeX = VIEW.w * 0.62;
    }
  }

  /** This frame's intent for one side, leashed. */
  intentFor(slot, self, foe, dt) {
    return this.leash(self, this.brains[slot].think(self, foe, dt));
  }

  /**
   * Keeps a fighter inside her band without taking the fight off her.
   *
   * Only ever cancels movement that is heading further out - it never steers
   * her, so the AI still decides when to close and when to give ground. Attacks
   * pass through untouched, so a leashed fighter still swings.
   */
  leash(self, intent) {
    const home = self.homeX ?? VIEW.w / 2;
    const out = self.x - home;
    if (Math.abs(out) < LEASH) return intent;
    const outward = Math.sign(out);
    const blocked = {};
    if (Math.sign(intent.moveX) === outward) blocked.moveX = 0;
    if (Math.sign(intent.dash) === outward) blocked.dash = 0;
    return Object.keys(blocked).length ? { ...intent, ...blocked } : intent;
  }

  /**
   * Nothing may end the round: the clock is held and both fighters are topped
   * back up before either can be knocked out.
   *
   * Health is refilled rather than frozen on purpose - letting it drop means the
   * hit reactions, the knockdowns, the stun stars and Shade's damaged animation
   * set all still happen, which is the half of the game worth filming.
   */
  sustain(match, fighters) {
    match.timer = ROUND.time;
    if (fighters.some((f) => f.health <= ROUND.health * FLOOR)) {
      for (const f of fighters) f.health = ROUND.health;
    }
  }
}

/**
 * Swap the character a fighter is drawing from, keeping everything else.
 *
 * The reason this works at all is the sprite build: every clip is anchored to
 * that character's own idle stance, so the same clip at the same point plays
 * with the feet in the same world position whoever is performing it. Nothing
 * about where she is or what she is doing has to move.
 *
 * Mutating rather than building a replacement Fighter is deliberate. A copy
 * would need a list of every field to carry over, and that list goes stale the
 * first time someone adds one.
 */
export function swapCharacter(fighter, id, chars) {
  const data = chars[id];
  if (!data || fighter.id === id) return false;

  fighter.id = id;
  fighter.baseData = data;
  fighter.data = data;
  fighter.setName = 'base';
  // She may be below the damaged threshold already, in which case the new
  // character's alternate set - if she has one - is the right one to land on.
  fighter.updateAnimSet();

  /*
   * The clip might not exist over here. `csweep` is Shade's damaged art and
   * nobody else's, so a swap mid-sweep would otherwise land on a missing
   * animation and take the frame with it.
   */
  if (!fighter.data.anims[fighter.anim]) {
    const fallback = fighter.move?.fallback;
    fighter.anim = fallback && fighter.data.anims[fallback] ? fallback : 'idle';
    fighter.animTime = 0;
    fighter.move = null;
  }

  /*
   * Elapsed time carries over, the frame index does not - clip lengths differ
   * per character (Nova's kick is 38 frames against Fang's 32), so frame 12 is
   * a different moment in each. Re-deriving from the time preserves the PHASE of
   * the swing, which is the thing that reads on screen.
   */
  fighter.tickFrame();
  return true;
}
