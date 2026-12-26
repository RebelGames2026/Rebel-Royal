/**
 * Round flow, reusable across packs: intro call, fight clock, K.O./timeout
 * decision, inter-round pause and match end.
 *
 * Extracted from `js/game.js`, where it was interleaved with menus and
 * rendering. The manager owns only round state; the game supplies hooks for
 * the parts that touch audio, the stage and the fighters, so this file has
 * no opinion about what a round sounds or looks like.
 *
 * Field names (`phase`, `timer`, `banner`, `bannerTimer`, `bannerScale`,
 * `phaseTimer`, `number`, `matchOver`) match the old `state.match` object,
 * so HUD/render code reads a RoundManager exactly as before.
 */

import { ROUND } from '../config.js';

export class RoundManager {
  /**
   * Hooks (all optional):
   *   onRoundCall(number, isFinal)  announcer, fired at round intro
   *   onFightStart()                FIGHT! moment (banner flip)
   *   onRoundEnd(winner, matchOver) bell, victory sting, crowd, shake
   */
  constructor(hooks = {}) {
    this.hooks = hooks;
    this.phase = 'intro';       // intro | fight | over
    this.phaseTimer = 0;
    this.timer = ROUND.time;
    this.number = 1;
    this.banner = '';
    this.bannerTimer = 0;
    this.bannerScale = 1;
    this.matchOver = false;
  }

  /**
   * Reset both fighters and open a round. `resetFighter(f, x, facing)` is
   * supplied by the game (it owns spawn positions and test switches such as
   * start-damaged). `instant` skips the announcer for hot restarts.
   */
  beginRound(number, { instant = false } = {}) {
    this.timer = ROUND.time;
    this.number = number;
    this.matchOver = false;

    if (instant) {
      this.phase = 'fight';
      this.phaseTimer = 0;
      this.banner = '';
      this.bannerTimer = 0;
      this.bannerScale = 1;
      return;
    }
    this.phase = 'intro';
    this.phaseTimer = ROUND.startDelay;
    const final = number > ROUND.wins;
    this.banner = final ? 'FINAL ROUND' : `ROUND ${number}`;
    this.bannerScale = 1;
    this.hooks.onRoundCall?.(number, final);
  }

  /** End the current round. `winner` is a Fighter or null for a draw. */
  endRound(winner, fighters) {
    if (this.phase !== 'fight') return false;
    this.phase = 'over';
    this.phaseTimer = ROUND.endDelay;

    let matchOver = false;
    if (winner) {
      winner.wins += 1;
      matchOver = winner.wins >= ROUND.wins;
      this.banner = matchOver ? '' : 'K.O.';  // game/HUD fills the name banner
      this.matchOver = matchOver;
    } else {
      this.banner = 'DRAW';
    }
    this.hooks.onRoundEnd?.(winner, matchOver, fighters);
    return true;
  }

  /** Next round number from the fighters' win counts. */
  nextRoundNumber(fighters) {
    return fighters.reduce((n, f) => n + f.wins, 1);
  }

  /**
   * Advance the non-fighting phases. The game calls `fightTick(dt)` for the
   * 'fight' phase (input, combat, clock) and returns 'timeout' winner info
   * via `this.checkTimeout`. Keeping fight itself in the game is deliberate:
   * combat presentation differs per game; round bookkeeping does not.
   */
  update(dt, { idleTick } = {}) {
    if (this.phase === 'intro') {
      this.phaseTimer -= dt;
      this.bannerScale = 1 + Math.max(0, this.phaseTimer - ROUND.startDelay + 0.25) * 1.5;
      idleTick?.(dt);
      if (this.phaseTimer <= 0) {
        this.phase = 'fight';
        this.banner = 'FIGHT!';
        this.bannerTimer = 0.75;
        this.hooks.onFightStart?.();
      }
      return this.phase;
    }
    if (this.phase === 'fight') {
      if (this.bannerTimer > 0) {
        this.bannerTimer -= dt;
        if (this.bannerTimer <= 0 && this.banner === 'FIGHT!') this.banner = '';
      }
      return this.phase;
    }
    // 'over': count down, then report what should happen next.
    this.phaseTimer -= dt;
    idleTick?.(dt);
    if (this.phaseTimer > 0) return this.phase;
    return this.matchOver ? 'matchOver' : 'nextRound';
  }

  /** Decrement the fight clock; returns true when time has run out. */
  tickClock(dt) {
    this.timer -= dt;
    if (this.timer <= 0) { this.timer = 0; return true; }
    return false;
  }

  /** Who takes a timed-out round: more health wins, equal health draws. */
  timeoutWinner(a, b) {
    if (a.health === b.health) return null;
    return a.health > b.health ? a : b;
  }
}
