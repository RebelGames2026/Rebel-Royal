import { MOVES, CPU_SETTINGS } from './config.js';

/**
 * The CPU opponent: closes the distance, throws something when it gets there,
 * gives ground afterwards and puts its guard up when it sees a strike coming.
 *
 * It is deliberately readable rather than ruthless - it commits to a decision for
 * `decisionTime`, sits behind an attack cooldown, and drifts back out of range as
 * often as it presses. Every dial lives in CPU_SETTINGS and is on the tuning
 * panel (T), so it can be made docile or vicious without touching this file:
 * `retaliateOnly` + `holdPosition` together restore the old passive move-tester.
 */
export class CPU {
  constructor(settings = {}) {
    this.overrides = settings;
    this.decisionTimer = 0;
    this.plan = 'wait';
    this.attackCooldown = 0;
    this.hitBack = false;
  }

  /** Read live, so the tuning panel's sliders take effect mid-fight. */
  get s() {
    return { ...CPU_SETTINGS, ...this.overrides };
  }

  /**
   * Derived rather than stored, so turning `retaliateOnly` on mid-round actually
   * makes it hold fire again instead of staying armed from before the flip.
   */
  get provoked() {
    return !this.s.retaliateOnly || this.hitBack;
  }

  /** Roughly the reach of a grounded normal. */
  static RANGE = 132;

  /** Called the first time the player commits to a strike. */
  provoke() {
    this.hitBack = true;
  }

  canAttack() {
    return this.provoked && this.attackCooldown <= 0;
  }

  think(self, foe, dt) {
    this.decisionTimer -= dt;
    if (this.attackCooldown > 0) this.attackCooldown -= dt;

    const dist = Math.abs(foe.x - self.x);
    const toFoe = Math.sign(foe.x - self.x) || 1;
    const intent = { moveX: 0, up: false, down: false, block: false, attack: null, dash: 0 };

    // Guarding is decided the instant a swing starts, not at the next decision
    // point - a strike is over in a few frames, so sampling every decisionTime
    // means most of them arrive between looks and it never blocks anything.
    // Rolled once per swing, so guardChance is the share of attacks it stops.
    const swinging = foe.state === 'attack';
    // A restarted clip means a fresh swing, so a chained attack string gets a
    // roll each time instead of one roll for the whole flurry.
    const restarted = swinging && foe.animTime < (this.lastSwingAt ?? Infinity);
    if (swinging && (!this.sawSwing || restarted)) {
      this.sawSwing = true;
      // Not until she's been provoked: putting a guard up is still a move, and
      // the opening strike is what wakes her, so she wears that one.
      this.guardingSwing = this.provoked && !self.airborne &&
        dist < CPU.RANGE * 1.4 && Math.random() < this.s.guardChance;
    } else if (!swinging) {
      this.sawSwing = false;
      this.guardingSwing = false;
    }
    this.lastSwingAt = swinging ? foe.animTime : Infinity;
    if (this.guardingSwing) {
      intent.block = true;
      return intent;
    }

    // A leap is committed the moment she pushes off. Re-planning mid-air would
    // throw it away - choosePlan can't return 'leap' while airborne, so the plan
    // flips to wait/retreat within a decision tick and she floats over the player
    // and lands having done nothing. Hold it for the whole arc instead, then force
    // a fresh decision on touchdown so she doesn't immediately take off again.
    if (this.leaping) {
      if (self.airborne) this.leftGround = true;
      else if (this.leftGround) {
        this.leaping = false;
        this.leftGround = false;
        this.leapAttacked = false;
        this.plan = 'wait';
        this.decisionTimer = 0;
      }
    }

    if (this.decisionTimer <= 0 && !this.leaping) {
      this.decisionTimer = this.s.decisionTime;
      this.plan = this.choosePlan(self, foe, dist);
    }

    // Already in the air from a leap: finish it with the aerial version.
    if (self.airborne && this.leaping) {
      // One aerial per jump. Without the latch the clip ends while she's still
      // airborne and the next frame starts another, so a single leap turns into
      // a burst of air punches that ignores the attack cooldown entirely.
      if (!this.leapAttacked && dist <= CPU.RANGE * 1.5) {
        intent.attack = 'punch';   // airify makes it aerial
        this.leapAttacked = true;
        this.attackCooldown = this.s.attackCooldown;
      }
      intent.moveX = toFoe;
      return intent;
    }

    switch (this.plan) {
      case 'wait':
        // Holds its ground. With holdPosition on it strolls back to its mark
        // instead, which is what the move tester wants.
        intent.moveX = this.towardHome(self);
        break;
      case 'approach':
        intent.moveX = toFoe;
        // Rolled once as the plan is taken, not every frame, so she commits to a
        // dash rather than stuttering in and out of one.
        if (this.dashIn) {
          intent.dash = toFoe;
          this.dashIn = false;
        }
        break;
      case 'retreat':
        intent.moveX = -toFoe;
        break;
      case 'guard':
        // Guard is a button, not a direction - it stands its ground and blocks.
        intent.block = true;
        break;
      case 'leap':
        intent.up = true;
        intent.moveX = toFoe;
        this.leaping = true;
        break;
      case 'attack':
        if (dist <= CPU.RANGE && this.canAttack()) {
          intent.attack = this.pickMove(foe);
          this.attackCooldown = this.s.attackCooldown;
          this.plan = 'wait';
          this.decisionTimer = this.s.decisionTime;
        } else if (dist > CPU.RANGE) {
          intent.moveX = this.s.holdPosition ? this.towardHome(self) : toFoe;
        }
        break;
      default:
        break;
    }

    return intent;
  }

  /** Walk direction back to its starting mark, or 0 if it's near enough. */
  towardHome(self) {
    if (!this.s.holdPosition || self.homeX == null) return 0;
    const drift = self.homeX - self.x;
    return Math.abs(drift) > this.s.homeTolerance ? Math.sign(drift) : 0;
  }

  choosePlan(self, foe, dist) {
    const s = this.s;

    // Guarding is handled reactively in think(), per swing - not sampled here.
    if (!this.provoked) return 'wait';

    // Hurt and cornered: give ground rather than trade.
    if (self.health < 28 && Math.random() < 0.3) return 'retreat';

    if (dist <= CPU.RANGE) {
      if (this.canAttack() && Math.random() < s.attackChance) return 'attack';
      // Not swinging this time: drift back out rather than stand and be hit.
      if (Math.random() < s.spacingChance) return 'retreat';
      return 'wait';
    }

    // Out of reach. Close it down, sometimes by jumping in.
    if (!s.holdPosition) {
      if (dist < CPU.RANGE * 2.6 && !self.airborne && this.canAttack() &&
          Math.random() < s.leapChance) {
        return 'leap';
      }
      if (Math.random() < s.approachChance) {
        // Only worth dashing from a distance - at close range it overshoots.
        this.dashIn = dist > CPU.RANGE * 1.5 && Math.random() < s.dashChance;
        return 'approach';
      }
    }
    return 'wait';
  }

  /**
   * A guard is worth chipping at with something heavy; an opening is worth
   * taking with whatever is quickest. It only ever names the standing moves -
   * `resolveStance` turns them into the aerials when it jumps in.
   */
  pickMove(foe) {
    const guarding = foe.blocking || foe.state === 'block' || foe.state === 'crouchblock';
    const keys = guarding
      ? ['heavyKick', 'kick']
      : ['jab', 'punch', 'kick', 'heavyKick'];
    const pick = keys[Math.floor(Math.random() * keys.length)];
    return MOVES[pick] ? pick : 'punch';
  }
}
