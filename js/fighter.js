import {
  GROUND_Y, BOUNDS, PHYSICS, ANIM_FPS, ANIM_FPS_BY_CHAR, ANCHOR, MOVES, COMBAT, ROUND, BREATH,
} from './config.js';
import { playSwing, playKO, playLanding, playClip } from './audio.js';

/**
 * One fighter: state machine, physics, and the drawing/collision maths that turns
 * the packed atlases back into a character standing on the floor.
 *
 * Every clip was generated from the same source portrait, so aligning a clip's
 * first frame to the fighter's world position keeps all sixteen animations in
 * register. Clips that carry their own travel (walk, jump) opt out via ANCHOR.
 */
export class Fighter {
  constructor(charId, data, opts) {
    this.id = charId;
    this.baseData = data;      // { anims, neutral, variants? }
    this.data = data;          // the set currently being drawn from
    this.setName = 'base';     // which one, for tests and the HUD to read
    this.side = opts.side;     // 1 = player one (starts left)
    this.facing = opts.facing; // 1 = looking right
    this.x = opts.x;
    this.y = this.floorY;
    this.vx = 0;
    this.vy = 0;
    this.airborne = false;

    this.health = ROUND.health;
    this.wins = 0;

    this.state = 'idle';
    this.anim = 'idle';
    this.animTime = 0;
    this.frame = 0;
    this.animDir = 1;          // -1 plays the clip backwards
    this.animRate = 1;         // playback multiplier, for speed-matching a clip

    this.move = null;          // active attack definition
    this.hasHit = false;       // attacks only connect once
    this.attackStarted = false; // an attack began this frame; clears the input buffer
    this.dashTimer = 0;        // time left on a dash burst
    this.stunTimer = 0;
    this.previewTimer = 0;     // time left on a clip being shown on its own
    this.blocking = false;
    this.crouching = false;    // ducking, so the crouching normals are the ones that come out
    this.defeated = false;

    this.chain = 0;            // clean hits taken in a row, reset by guarding or hitting back
    this.downTimer = 0;        // time left on the floor after a knockdown
    this.graceTimer = 0;       // untouchable window after getting back up
    this.landTimer = 0;        // time left on a tagged landing clip

    // How close she is to being broken open. Fills with damage taken, drains on
    // its own once she's been left alone - see COMBAT.stun* for the shape of it.
    this.stunMeter = 0;
    this.sinceHit = 0;         // seconds since the last clean hit landed on her
    this.staggers = 0;         // breaks so far; the third one is a stun, not a knockdown
    this.sinceStagger = 0;     // seconds since the last break, so the count can fade
    this.stunFx = 0;           // spins the stars while she's helpless

    /*
     * The three below are inert in a tournament match - `limits` stays null so
     * `walls` gives the arena, facing always tracks the opponent, and nothing
     * fades. They are what is left of the beat-em-up mode, kept because each is
     * a harmless generalisation of something the fight already does rather than
     * machinery of its own.
     */
    this.limits = null;      // a walking range of her own, or the arena
    this.maxHealth = ROUND.health;
    this.faceMode = 'opponent';  // or 'input', to face the way she walks
    this.alpha = 1;          // drawn opacity
  }

  /** The arena, unless this fighter has been given a level of her own. */
  get walls() {
    return this.limits || BOUNDS;
  }

  /**
   * The screen y her feet rest at. One flat line, since the arena floor is one.
   */
  get floorY() {
    return GROUND_Y;
  }

  get animData() {
    return this.data.anims[this.anim];
  }

  /** Frames 0 of each clip share a pose, so it doubles as the alignment anchor. */
  anchorFor(anim) {
    const f = anim && Array.isArray(anim.frames) ? (anim.frames[0] || anim.frames.find(Boolean)) : null;
    const b = f && f.box ? f.box : null;
    if (!b || typeof b.x !== 'number' || typeof b.y !== 'number' || typeof b.w !== 'number' || typeof b.h !== 'number') {
      return { x: 0, y: 0 };
    }
    return { x: b.x + b.w / 2, y: b.y + b.h };
  }

  /**
   * `dir` and `rate` are set even when the clip is already running, so walking
   * forwards and backwards can share one animation without restarting it at the
   * turn.
   */
  startHopinMove(airborneStart = this.airborne) {
    this.setAnim('hopin', { restart: true, dir: 1, rate: 1 });
    this._hopinCheckedFrame15 = false;
    if (this.id === 'nvck' && this.anim === 'hopin' && (this.frame ?? 0) < 3) {
      this.frame = 3;
    }
    this._hopinWasAirborne = Boolean(airborneStart);
    if (airborneStart) {
      const fps = this.animFps();
      const targetFrame = 10;
      this.frame = targetFrame;
      this.animTime = fps > 0 ? (targetFrame + 0.001) / fps : 0;
    }
  }
  setAnim(name, { restart = true, dir = 1, rate = 1 } = {}) {
    this.animDir = dir;
    this.animRate = rate;
    if (this.anim === name && !restart) return;
    this.anim = name;
    this.animTime = 0;
    this.frame = 0;
  }

  setState(state, anim = state) {
    this.state = state;
    this.setAnim(anim);
  }

  /**
   * Effective clip length. Attacks stop at `playCount`, which the build sets just
   * past the last active frame so moves recover instead of posing.
   */
  playLength(a = this.animData) {
    const len = a.playCount ?? a.count;
    if (this.id === 'jolo-reeves' && this.anim === 'kick') return Math.min(len, 12);
    if (this.id === 'jolo-reeves' && this.anim === 'hpunch') return Math.min(len, 12);
    return len;
  }

  /**
   * Playback rate for the current clip, including any speed match.
   *
   * The set she is drawing from is checked before the character, because an
   * alternate set's clips were generated separately and are rarely the same
   * length. A variant only lists what it actually owns, so anything it falls back
   * to the base set for still resolves against the base rate.
   */
  animFps() {
    const set = this.setName === 'base' ? null : `${this.id}-${this.setName}`;
    const base = (set && ANIM_FPS_BY_CHAR[set]?.[this.anim])
      ?? ANIM_FPS_BY_CHAR[this.id]?.[this.anim]
      ?? ANIM_FPS[this.anim]
      ?? 15;
    const joloKickRate = (this.id === 'jolo-reeves' && this.anim === 'kick') ? 0.45 : 1;
    const joloJabRate = (this.id === 'jolo-reeves' && this.anim === 'jab') ? 0.50 : 1;
    const isNvck = (this.id === 'nvck' || this.charId === 'nvck');
    const nvckIdleRate = (isNvck && this.anim === 'idle') ? 0.50 : 1;
    const nvckAttackRate = (isNvck && (this.anim === 'punch' || this.anim === 'kick')) ? 0.50 : 1;
    return base * this.animRate * joloJabRate * joloKickRate * nvckIdleRate * nvckAttackRate;
  }

  /** True once a non-looping clip has played through. */
  animFinished() {
    /*
     * A tagged aerial holds its pose until she touches down - "played through"
     * doesn't apply while she is still in the air, or an air punch would drop
     * back to the jump pose at the top of the arc.
     *
     * This used to require the hold to be flagged loop or ping-pong, which made
     * it depend on whether a checkbox happened to be ticked in the analyzer:
     * those flags say how a hold *animates*, not whether it persists. Air time
     * comes from physics and moves with the tuning sliders, so every tagged hold
     * has to stretch to fill it. Two clips were tagged without the flag (Shade's
     * and Fang's jump kicks) and both reverted to the jump clip a few frames in.
     */
    const hold = this.sectionRoles()?.hold;
    if (this.airborne && hold) return false;
    if (!this.airborne && this.id === 'jolo-reeves' && this.anim === 'jump') { this.animTime = 0; return true; }
    const fps = this.animFps();
    return this.animTime >= this.playLength() / fps;
  }

  canAct() {
    return !this.defeated && this.stunTimer <= 0 &&
      this.state !== 'attack' && this.state !== 'hit' && this.state !== 'ko' &&
      this.state !== 'down' && this.state !== 'airhit' && this.state !== 'stunned';
  }

  /** Helpless: stars overhead, no input answered, and a free target. */
  get stunned() {
    return this.state === 'stunned';
  }

  /**
   * Swap to the battered animation set once she's taken enough of a beating.
   *
   * Only the clip source changes - no state, no timers, no position - so she can
   * cross the threshold mid-jump or mid-swing without anything resetting. The
   * frame index is clamped because the two sets were generated separately and a
   * clip is rarely the same length in both.
   */
  updateAnimSet() {
    const variants = this.baseData.variants;
    if (!variants?.hurt) return;
    const wantHurt = this.health <= ROUND.health * COMBAT.damagedAt;
    const want = wantHurt ? variants.hurt : this.baseData;
    if (want === this.data) return;
    this.data = want;
    this.setName = wantHurt ? 'hurt' : 'base';
    const a = this.animData;
    if (a) this.frame = Math.min(this.frame, Math.max(0, a.count - 1));
  }

  /** On the floor from a knockdown, or in the brief get-up grace after one. */
  get invulnerable() {
    return this.state === 'down' || this.graceTimer > 0;
  }

  /**
   * Attacks stay committed until near the end of their clip, then allow the next
   * input so chains feel responsive rather than locked.
   */
  attackCancelable() {
    if (this.state !== 'attack' || !this.move) return false;
    if (this.move.air) return false;
    const fps = this.animFps();
    return this.animTime >= (this.playLength() / fps) * (this.move.cancel ?? 0.75);
  }

  /**
   * Which clip a move actually plays on this character.
   *
   * `MOVES` is shared by the whole cast, so a move whose art only one fighter has
   * would otherwise crash everyone else on a missing animation. The named
   * fallback keeps the move itself universal - the sweep knocks you down whether
   * or not the fighter throwing it has a spinning clip to do it with.
   */
  animFor(move) {
    return this.data.anims[move.anim] ? move.anim : (move.fallback ?? move.anim);
  }

  startAttack(key) {
    const move = MOVES[key];
    if (!move) return false;
    if (move.charOnly && this.id !== move.charOnly) return false;
    // A move belongs to one stance. The rewrites in input.js pick the right one
    // for whichever button was pressed, so this is the backstop that keeps a
    // crouching normal from coming out standing (and vice versa).
    if (!move.special && move.air !== this.airborne) return false;
    if (!move.special && Boolean(move.crouch) !== this.crouching) return false;
    if (!this.canAct() && !this.attackCancelable()) return false;


    const anim = this.animFor(move);
    this.move = move;
    this.hasHit = false;
    this.attackStarted = true;
    this.setState('attack', anim);
    if (!this.airborne) this.vx = 0;
    playSwing(anim, this);
    return true;
  }

  /**
   * A short burst of speed from a double-tapped direction.
   *
   * There is no dash art, so it runs the walk clip hot - at three times walking
   * pace nobody reads the frames, they read the travel. Attacks cancel it, which
   * is the point: the dash is how you get into range with something already
   * coming out.
   */
  startDash(dir) {
    if (this.airborne || !this.canAct()) return false;
    this.state = 'dash';
    this.dashTimer = PHYSICS.dashTime;
    this.vx = dir * PHYSICS.dashSpeed;
    this.setAnim('walk', {
      dir: dir === this.facing ? 1 : -1,
      rate: PHYSICS.dashSpeed / PHYSICS.walkSpeed,
    });
    return true;
  }

  /**
   * Poses the fighter in a single clip so it can be watched on its own - the
   * non-attack animations have no other way to be triggered on demand. Any real
   * input cancels it, and it falls back to idle when the clip runs out.
   */
  playPreview(name) {
    if (this.defeated || !this.data.anims[name]) return false;
    this.move = null;
    this.hasHit = false;
    this.stunTimer = 0;
    this.vx = 0;
    this.setState('preview', name);
    this.previewTimer = this.playLength() / (ANIM_FPS[name] || 15);
    // Watching a clip on its own should sound like the clip, not like silence.
    playClip(this.id, name, this.x);
    return true;
  }

  hurt(damage, hitstun, fromDir, blocked, knockdown = false) {
    if (this.id === 'nvck' && !blocked && typeof window.stopNvckHopinVoice === 'function') window.stopNvckHopinVoice();
    if (this.defeated) return;
    // Guarded here as well as in resolveHits so being on the floor is genuinely
    // safe whatever calls this.
    if (this.invulnerable) return;
    
    const dealt = blocked ? damage * COMBAT.blockDamageScale : damage;
    this.health = Math.max(0, this.health - dealt);

    const shove = blocked ? PHYSICS.blockPushback : PHYSICS.pushback;
    this.x = clamp(this.x + fromDir * shove, this.walls.left, this.walls.right);

    if (this.health <= 0) {
      this.defeated = true;
      this.state = 'ko';
      playKO(this);
      this.setAnim('fall');
      // Same toss as a knockdown - she goes over, then down. Landing is handled
      // by applyPhysics, which the ko branch in update() runs while airborne.
      this.airborne = true;
      this.vy = -COMBAT.knockdownPop;
      this.vx = fromDir * COMBAT.knockdownPush;
      return;
    }

    // Any contact at all counts as pressure, so the meter's drain timer resets
    // even on a guarded hit - you have to actually get out, not just block once.
    this.sinceHit = 0;

    if (blocked) {
      // Getting your guard up breaks the chain - that's the way out of it.
      this.chain = 0;
      this.stunMeter = Math.min(1, this.stunMeter + dealt * COMBAT.stunPerDamage * COMBAT.stunBlockScale);
      this.stunTimer = hitstun * 0.5;
      // Blockstun shouldn't stand her up: a guard held while ducking recoils in
      // the crouched clip.
      if (this.crouching && this.data.anims.cblock) this.setState('crouchblock', 'cblock');
      else this.setState('block');
      return;
    }

    this.chain += 1;
    this.move = null;

    /*
     * Caught in the air. She doesn't flinch and carry on with her jump - she is
     * knocked out of it: popped, shoved away, and tumbling until the floor
     * arrives, where applyPhysics turns the landing into a knockdown.
     *
     * This is what makes an air-to-air trade mean something. Before it, jumping
     * in cost nothing: you'd eat the hit, finish the arc and land next to them.
     */
    if (this.airborne) {
      this.chain = 0;
      // An air hit bites harder on the meter: she has no guard up there and no
      // way to change her mind, so it should be the thing that opens people up.
      this.stunMeter = Math.min(1, this.stunMeter + dealt * COMBAT.stunPerDamage * COMBAT.stunAirScale);
      this.state = 'airhit';
      this.setAnim('fall');
      this.vy = -COMBAT.airHitPop;
      this.vx = fromDir * COMBAT.airHitPush;
      this.stunTimer = 0;
      return;
    }

    this.stunMeter = Math.min(1, this.stunMeter + dealt * COMBAT.stunPerDamage);

    if (this.stunMeter >= 1) {
      this.breakGuardOpen();
      return;
    }

    // A sweep trips you outright. Deliberately not a stagger: the count is a
    // record of being broken open by pressure, and being swept is the attacker
    // spending a slow, committed move rather than her wearing you down.
    if (knockdown) {
      this.knockDown(fromDir);
      return;
    }

    this.stunTimer = hitstun;
    this.setState('hit');
  }

  /**
   * Off her feet and onto the floor: a second down there, then up with a short
   * grace window so she isn't picked straight back up.
   *
   * Shared by the sweep and by the stun meter breaking, because they should cost
   * exactly the same thing - only the reason differs.
   */
  knockDown(fromDir = -this.facing) {
    this.chain = 0;
    this.move = null;
    /*
     * Thrown, then dropped. `airhit` is the state the air-hit path already uses
     * for exactly this - applyPhysics turns its landing into the knockdown and
     * starts the floor timers - so a swept fighter and a swatted one now arrive
     * on the floor by the same route, and the timers begin when she lands rather
     * than while she is still in the air.
     */
    this.airborne = true;
    this.vy = -COMBAT.knockdownPop;
    this.vx = fromDir * COMBAT.knockdownPush;
    this.state = 'airhit';
    this.setAnim('fall');
    this.stunTimer = COMBAT.knockdownDown;
  }

  /** The old straight-to-the-floor version, for anything that needs it. */
  layOut() {
    this.chain = 0;
    this.move = null;
    this.vx = 0;
    this.airborne = false;
    this.y = this.floorY;
    this.state = 'down';
    this.setAnim('fall');
    this.downTimer = COMBAT.knockdownDown;
    this.stunTimer = COMBAT.knockdownDown;
    this.graceTimer = COMBAT.knockdownGrace;
    playLanding(this);
  }

  /**
   * The meter filled. Empty it, count the break, and decide what it costs her.
   *
   * The first couple put her on the floor; once the count is up, the next one
   * leaves her standing and helpless instead, which is far worse - a knockdown
   * gives you a second on the ground and a grace window, a stun gives you
   * nothing but a target painted on you.
   */
  breakGuardOpen() {
    this.stunMeter = 0;
    this.staggers += 1;
    this.sinceStagger = 0;

    if (this.staggers > COMBAT.staggersBeforeStun) {
      this.staggers = 0;
      this.chain = 0;
      this.move = null;
      this.vx = 0;
      this.airborne = false;
      this.y = this.floorY;
      this.state = 'stunned';
      this.stunTimer = COMBAT.stunDuration;
      this.stunFx = 0;
      // No stun clip exists, so she holds the hit pose under the stars.
      this.setAnim('hit');
      return;
    }

    this.knockDown();
  }

  /**
   * Drain the stun meter and fade the stagger count.
   *
   * Deliberately delay-then-drain rather than always-on: if the meter bled off
   * continuously, sustained pressure would never land.
   */
  tickMeters(dt) {
    this.sinceHit += dt;
    this.sinceStagger += dt;
    if (this.stunned) this.stunFx += dt;

    if (this.sinceHit > COMBAT.stunRegenDelay) {
      this.stunMeter = Math.max(0, this.stunMeter - COMBAT.stunRegenRate * dt);
    }
    // Get away for long enough and the breaks against you are forgotten, so a
    // long fight doesn't quietly accumulate into an unavoidable stun.
    if (this.staggers > 0 && this.sinceStagger > COMBAT.staggerForgetTime) {
      this.staggers = 0;
    }
  }

  /** `intent` is the resolved controller output for this frame. */
  update(dt, intent, opponent) {
    this.animTime += dt;
    this.attackStarted = false;

    if (this.stunTimer > 0) this.stunTimer -= dt;
    this.tickMeters(dt);
    this.updateAnimSet();

    /*
     * Which way she is looking, and therefore which way a swing goes.
     *
     * Two rules, both about not having the direction taken off you:
     *
     *  - a committed move keeps the direction it started in. This used to be
     *    reassigned every single frame, so an opponent crossing you mid-swing
     *    turned the swing around and it landed behind you.
     *  - `faceMode: 'input'` follows your own movement instead of the nearest
     *    body. In a brawl there is no single opponent to face, and auto-facing
     *    means the one you are trying to hit is chosen for you - press right,
     *    hit right.
     */
    if (!this.defeated && this.canAct()) {
      if (this.faceMode === 'input') {
        if (intent.moveX !== 0) this.facing = Math.sign(intent.moveX);
      } else {
        this.facing = opponent.x < this.x ? -1 : 1;
      }
    }

    if (this.state === 'ko') {
      // Only until she touches down; after that she stays where she fell.
      if (this.airborne) this.applyPhysics(dt);
      this.tickFrame();
      return;
    }

    const grounded = !this.airborne;
    this.blocking = false;
    // Stays true for the length of a crouching attack, not just the crouch, so
    // one low can cancel into another without standing up in between.
    this.crouching = grounded && intent.down && (this.canAct() || this.state === 'attack');

    if (this.graceTimer > 0) this.graceTimer -= dt;

    if (this.state === 'down') {
      // Flat on the floor. The fall clip holds its last frame while she's there,
      // then she's up with a short grace window so she isn't instantly re-chained.
      this.downTimer -= dt;
      if (this.downTimer <= 0) this.setState('idle');
    } else if (this.state === 'stunned') {
      // Standing and helpless. No input is read, and she stays a target until
      // the timer runs out - the meter is already empty, so the punish is free
      // but it can't chain straight into another stun.
      this.vx = 0;
      if (this.stunTimer <= 0) this.setState('idle');
    } else if (this.state === 'hit') {
      if (this.stunTimer <= 0) this.setState('idle');
    } else if (this.state === 'airhit') {
      // Nothing to decide - she is falling. applyPhysics owns the landing.
    } else if (this.state === 'dash') {
      this.dashTimer -= dt;
      // Cancelling the dash into an attack is the whole reason to dash.
      if (!(intent.attack && this.startAttack(intent.attack)) && this.dashTimer <= 0) {
        this.vx = 0;
        this.setState('idle');
      }
    } else if (this.state === 'attack') {
      // Airborne attacks keep their momentum; grounded ones are rooted.
      if (this.animFinished() && !(this.airborne && this.anim === 'jumpkick')) {
        this.move = null;
        // Still holding down: settle back into the crouch rather than standing
        // up for the one frame before handleFreeInput ducks again.
        if (this.airborne) this.setState('jump');
        else if (this.crouching) this.enterCrouch();
        else this.setState('idle');
      } else if (this.attackCancelable() && intent.attack) {
        this.startAttack(intent.attack);
      }
    } else if (this.state === 'preview') {
      this.previewTimer -= dt;
      const interrupted = Boolean(intent.attack) || intent.moveX !== 0 || intent.up || intent.down;
      if (interrupted) {
        this.setState('idle');
        this.handleFreeInput(intent, grounded);
      } else if (this.previewTimer <= 0) {
        this.setState('idle');
      }
    } else if (this.state === 'land') {
      // Cosmetic recovery only. Any input drops straight out of it, so touching
      // down never costs you a frame you could have acted on.
      this.landTimer -= dt;
      const acted = Boolean(intent.attack) || intent.moveX !== 0 ||
        intent.up || intent.down || intent.block;
      if (acted || this.landTimer <= 0) {
        this.setState('idle');
        if (acted) this.handleFreeInput(intent, grounded);
      }
    } else if (this.canAct()) {
      this.handleFreeInput(intent, grounded);
    }

    this.applyPhysics(dt);
    this.tickFrame();
  }

  handleFreeInput(intent, grounded) {
    if (intent.attack && this.startAttack(intent.attack)) return;

    if (grounded && intent.dash && this.startDash(intent.dash)) return;

    if (!grounded) {
      this.setAnim('jump', { restart: false });
      this.state = 'jump';
      return;
    }
    if (this.id === 'jolo-reeves' && this.state === 'jump') {
      this.animTime = 0;
      this.frame = 0;
      this.setState('idle');
    }

    if (intent.up) {
      this.vy = -PHYSICS.jumpV;
      this.airborne = true;
      this.setState('jump');
      // Broad jumps carry you across the arena; neutral jumps go straight up.
      this.vx = intent.moveX * PHYSICS.walkSpeed * 0.92;
      return;
    }

    // Guard while ducking is its own clip, and has to be tested before either
    // half of it - down alone would just crouch, block alone would stand up.
    if (intent.down && intent.block && this.data.anims.cblock) {
      this.blocking = true;
      this.vx = 0;
      this.setAnim('cblock', { restart: false });
      this.state = 'crouchblock';
      return;
    }

    if (intent.down) {
      this.vx = 0;
      this.enterCrouch();
      return;
    }

    // Guard is its own button now - walking away just walks away.
    if (intent.block) {
      this.blocking = true;
      this.vx = 0;
      this.setAnim('block', { restart: false });
      this.state = 'block';
      return;
    }

    if (intent.moveX !== 0) {
      // There's no backwards clip, so retreating runs the walk in reverse,
      // slowed to match the slower retreat so her feet don't skate.
      const away = intent.moveX === -this.facing;
      this.vx = intent.moveX * (away ? PHYSICS.backSpeed : PHYSICS.walkSpeed);
      this.setAnim('walk', away
        ? { restart: false, dir: -1, rate: PHYSICS.backSpeed / PHYSICS.walkSpeed }
        : { restart: false });
      this.state = away ? 'walkback' : 'walk';
      return;
    }

    this.vx = 0;
    this.setAnim('idle', { restart: false });
    this.state = 'idle';
  }

  applyPhysics(dt) {
    this.x = clamp(this.x + this.vx * dt, this.walls.left, this.walls.right);

    if (this.airborne) {
      this.vy += PHYSICS.gravity * dt;
      this.y += this.vy * dt;
      if (this.y >= this.floorY) {
        this.y = this.floorY;
        this.vy = 0;
        this.airborne = false;
        if (this.id === 'jolo-reeves' && (this.state === 'jump' || this.anim === 'jump')) {
          this.animTime = 0;
          this.frame = 0;
          this.setState('idle');
        }
        this.vx = 0;
        playLanding(this);

        // Knocked out of the air: she doesn't land, she hits the floor. The
        // `fall` clip is already running from hurt(), so this only has to switch
        // her into being down and start the timers.
        if (this.state === 'airhit') {
          this.state = 'down';
          this.downTimer = COMBAT.knockdownDown;
          this.stunTimer = COMBAT.knockdownDown;
          this.graceTimer = COMBAT.knockdownGrace;
          return;
        }

        const airborneState = this.state === 'jump' || this.state === 'attack';
        const land = airborneState && this.sectionRoles()?.land;
        if (land) {
          // Keep the clip loaded and just switch phase - setState would swap the
          // animation out from under the landing frames. Dropping `move` first so
          // a held air punch can't still be swinging once she's on the floor.
          this.move = null;
          this.state = 'land';
          this.animTime = 0;
          // At the clip's rate, not the tag's - the timer has to match what
          // tickSectionFrame will actually draw.
          this.landTimer = land.frames.length / this.animFps();
        } else if (airborneState) {
          this.setState('idle');
        }
      }
    }
  }

  /**
   * Settle into the crouch stance.
   *
   * The `crouch` clip opens standing and drops into the squat, so whenever she is
   * already down there the descent has to be skipped - otherwise finishing a low
   * or dropping a crouched guard stands her up and squats her again.
   *
   * Coming out of a crouching normal she rests on that clip's own opening frame,
   * which is the crouched guard it was generated from. Pinning `animTime` rather
   * than restarting is what holds the pose: this runs every frame she stays down,
   * so a restart would just play the attack through again.
   *
   * The crouched guard can't do that - its opening frame is her blocking, and she
   * has stopped blocking - so that one goes back to the crouch clip, seeked past
   * the descent to the squat itself.
   */
  enterCrouch() {
    if (CROUCH_MOVE_ANIMS.has(this.anim)) {
      this.animTime = 0;
      this.state = 'crouch';
      return;
    }
    const from = this.anim;
    this.setAnim('crouch', { restart: false });
    if (from !== 'crouch' && CROUCH_ANIMS.has(from)) this.animTime = this.crouchSettleTime();
    this.state = 'crouch';
  }

  /**
   * How far into the crouch clip she is already settled, in seconds - i.e. where
   * the descent ends and the squat begins.
   */
  crouchSettleTime(a = this.animData) {
    const fps = this.animFps();
    // Tagged: the descent is its own section and the hold starts right after it.
    const startup = this.sectionRoles(a)?.startup;
    if (startup) return startup.frames.length / this.sectionFps(startup, fps);
    // Untagged: a `hold` clip drops and stays there, so its last frame is the squat.
    return Math.max(0, this.playLength(a) - 1) / fps;
  }

  /** A playback section tagged on the sheet in AutoSprite V3, if there is one. */
  section(name, a = this.animData) {
    return a?.sections?.find((s) => s.name === name) || null;
  }

  /**
   * Sorts the tagged sections into the three roles the fighter drives, without
   * pinning them to exact names - the artist writes whatever reads well ("start
   * jump", "punch start and hold", "jump airbourne").
   *
   * Read off the NAMES, not the order they arrive in. Position was the original
   * rule (last non-land = the hold, an earlier one = the wind-up) and it is not
   * safe: the API hands the tags back in whatever order they were authored, and
   * Shade's damaged jump comes back airbourne-first. That sorted her six-frame
   * airborne hold into the wind-up role and left her holding a single wind-up
   * frame for the whole arc - which is exactly the "not paying attention to the
   * tags" this was reported as.
   *
   * Hold is matched before wind-up on purpose: "punch start and hold" is one tag
   * doing both jobs, and it is the held pose that has to survive the airtime.
   * Position is still the tie-breaker, but only for tags whose names say nothing
   * ("kick", "punch") - earlier fills the wind-up, later the hold.
   */
  sectionRoles(a = this.animData) {
    const all = a?.sections;
    if (!all?.length) return null;

    const land = all.find((s) => LANDING_SECTION.test(s.name)) || null;
    const rest = all.filter((s) => s !== land);

    let hold = rest.find((s) => HOLD_SECTION.test(s.name)) || null;
    let startup = rest.find((s) => s !== hold && STARTUP_SECTION.test(s.name)) || null;

    // Whatever named itself nothing fills whichever role is still empty, in the
    // order it arrived - which is how the untagged-by-name clips behaved before.
    const spare = rest.filter((s) => s !== hold && s !== startup);
    if (!hold && spare.length) hold = spare.pop();
    if (!startup && spare.length) startup = spare.shift();

    return { startup, hold, land };
  }

  /**
   * A tag's own rate when one was set for it, else the clip's normal rate.
   *
   * Only a *hold* is allowed its own rate. That is what the rate is for: a slow
   * ping-pong is how a held pose reads as held rather than as a loop, which is
   * why every aerial hold in the set is tagged at 5fps.
   *
   * A wind-up or a landing has to fit around physics instead, so those run at
   * ANIM_FPS - the one dial for how fast the move reads. Fang's replacement jump
   * is the only clip in the cast tagged with a rate on its wind-up (15fps, the
   * sheet's native rate), and honouring it spent 0.54s of a 0.78s arc on the
   * crouch-to-launch: she was drawn gathering herself while already 151px up,
   * and the airborne pose she was tagged into got 0.2s.
   *
   * The rate on the tag counts whether or not the analyzer marked it "custom" -
   * that flag only records whether the artist touched the control, and a tag
   * that says 5fps means 5fps. Fang's airborne hold is tagged 5 but unmarked, so
   * it was falling back to the clip's 46 and ping-ponging four times a jump.
   */
  sectionFps(sec, fallback, ownRate = true) {
    return ownRate && sec?.fps > 0 ? sec.fps : fallback;
  }

  /**
   * Frame to show `t` seconds into a section, honouring its playback flags.
   *
   * `flip` runs the section backwards on top of whatever the tag says, for
   * retreating. It XORs rather than overrides, so a section the artist already
   * marked `reverse` comes out forwards when flipped - two reversals is
   * forwards, and quietly ignoring one of them would be a lie about the tag.
   *
   * `loop` cycles the section even where the tag did not ask for it. Only a
   * clip the build calls `kind: 'loop'` passes it, and that is the stronger
   * statement: none of the walk cycles in the cast have the analyzer's loop box
   * ticked, so every one of them ran once and stuck on its last frame - a
   * fighter sliding along frozen mid-stride.
   */
  sectionFrame(sec, t, fallbackFps, { ownRate = true, flip = false, loop = false } = {}) {
    const n = sec.frames.length;
    let i = Math.floor(t * this.sectionFps(sec, fallbackFps, ownRate));
    if (sec.pingPong && n > 1) {
      // 0,1,..,n-1,n-2,..,1 - neither end repeats on the turn.
      const period = n * 2 - 2;
      i = ((i % period) + period) % period;
      if (i >= n) i = period - i;
    } else if (sec.loop || loop) {
      i = ((i % n) + n) % n;
    } else {
      i = Math.min(Math.max(i, 0), n - 1);
    }
    return sec.frames[Boolean(sec.reverse) !== flip ? n - 1 - i : i];
  }

  tickFrame() {
    const a = this.animData;
    const fps = this.animFps();
    if (a.sections?.length) {
      this.tickSectionFrame(a, fps);
      return;
    }
    this.tickLinearFrame(a, fps);
  }

  /** The whole clip end to end, backwards when `animDir` says so. */
  tickLinearFrame(a, fps) {
    const len = this.playLength(a);
    const raw = Math.floor(this.animTime * fps);
    const frame = a.kind === 'loop' ? raw % len : Math.min(raw, len - 1);
    this.frame = this.animDir === -1 ? len - 1 - frame : frame;
  }

  /**
   * The jump plays as three tagged phases instead of one linear clip: a wind-up
   * on take-off, a hold that ping-pongs for as long as she is actually airborne,
   * and a landing on touchdown. Airtime comes from physics and changes with the
   * tuning sliders, so the hold has to stretch - running the clip straight
   * through would finish it long before she came down.
   *
   * The wind-up and the landing run at ANIM_FPS, which stays the one dial for
   * how fast the move reads; only the hold uses a rate of its own. See
   * `sectionFps` for why.
   */
  tickSectionFrame(a, fps) {
    const roles = this.sectionRoles(a);
    if (this.state === 'land' && roles.land) {
      this.frame = this.sectionFrame(roles.land, this.animTime, fps, { ownRate: false });
      return;
    }

    /*
     * Retreating: run the LOOP backwards and skip the wind-up.
     *
     * The cycle is the walk; the wind-up is her setting off from a standstill,
     * and playing that in reverse is her arriving at one - the wrong picture at
     * the wrong end of the move. So a backwards walk is the loop alone, flipped.
     *
     * Only `animDir` reaches here, and only the retreating walk ever sets it, so
     * this cannot catch an attack or a jump. A clip with no loop tagged has no
     * cycle to reverse, and falls back to running the whole thing backwards -
     * which is exactly what an untagged clip already does.
     */
    /*
     * The walk is the one hold that must NOT keep the tag's own rate.
     *
     * An aerial hold uses its rate because its length is set by physics and the
     * tag is the only thing saying how fast the pose should read. A walk cycle
     * is bound to `walkSpeed` instead, and ANIM_FPS.walk is the number that
     * encodes it. The walk tags all carry the sheet's native 15fps (10 on the
     * damaged set), so honouring them ran the cycle at under half speed while
     * she moved at full - her feet skated about 2.2 times over.
     */
    const hold = { ownRate: this.anim !== 'walk', loop: a.kind === 'loop' };

    if (this.animDir === -1) {
      if (roles.hold) {
        this.frame = this.sectionFrame(roles.hold, this.animTime, fps, { ...hold, flip: true });
      } else this.tickLinearFrame(a, fps);
      return;
    }

    let t = this.animTime;
    if (roles.startup) {
      const dur = roles.startup.frames.length / fps;
      if (t < dur) {
        this.frame = this.sectionFrame(roles.startup, t, fps, { ownRate: false });
        return;
      }
      t -= dur;
    }

    if (roles.hold) {
      this.frame = this.sectionFrame(roles.hold, t, fps, hold);
      return;
    }
    /*
     * Nothing tagged as a hold. For a one-shot that is right - the clip was its
     * wind-up and it is over. For a LOOP it is not: Shade's walk carries a
     * ten-frame "walk start" and no cycle, so she played those ten frames and
     * then slid across the floor frozen on frame 0. A loop with no cycle tagged
     * falls back to the whole clip, which is what an untagged one already does.
     */
    if (a.kind === 'loop') this.tickLinearFrame(a, fps);
    else this.frame = 0;
  }

  /** Body box used for taking hits - deliberately narrower than the silhouette. */
  hurtbox() {
    const a = this.animData;
    const f = a.frames[this.frame] || a.frames[1] || a.frames[0];
    const anchor = this.anchorFor(a);
    const off = this.frameOffset(a, f, anchor);
    const box = (f && f.box) ? f.box : { x: -39, y: -150, w: 78, h: 150 };
    const top = this.y + off.y + box.y;
    return {
      x: this.x - COMBAT.hurtWidth / 2,
      y: top,
      w: COMBAT.hurtWidth,
      h: box.h,
    };
  }

  /** Active attack box for the current frame, in world space, or null. */
  hitbox() {
    if (this.state !== 'attack') return null;
    if (this.anim === 'chpunch' && this.frame >= 7 && !this._chpunchComboReset) {
      this.hasHit = false;
      this._chpunchComboReset = true;
    }
    if (this.hasHit) return null;
    const a = this.animData;
    if (!a || !Array.isArray(a.frames)) return null;
    const f = a.frames[this.frame];
    if (!f) return null;
    const isJolo = (this.charId === 'jolo-reeves' || this.id === 'jolo-reeves' || this.characterId === 'jolo-reeves' || (a && a.file && a.file.includes('jolo-reeves')));
    const isNvck = (this.charId === 'nvck' || this.id === 'nvck' || this.characterId === 'nvck' || (a && a.file && a.file.includes('/nvck/')));
    const nvckPunchAnims = ['punch', 'jab', 'hpunch', 'cpunch', 'chpunch', 'jumppunch'];
    const nvckKickActive = isNvck && this.anim === 'kick' && Array.isArray(a.frames) && this.frame >= 5 && this.frame <= 10;
    const nvckHkickActive = isNvck && this.anim === 'hkick' && Array.isArray(a.frames) && this.frame >= 6 && this.frame <= 12;
    const nvckCkickActive = isNvck && this.anim === 'ckick' && Array.isArray(a.frames) && this.frame >= 6 && this.frame <= 12;
    const nvckJumpkickActive = isNvck && this.anim === 'jumpkick' && Array.isArray(a.frames) && this.frame >= 5 && this.frame <= 14;
    const nvckPunchActive = isNvck && nvckPunchAnims.includes(this.anim) && this.frame >= 3 && this.frame <= 9;
    const nvckHopinActive = isNvck && this.anim === 'hopin' && this.frame >= 10 && this.frame <= 19;
    const jabActive = isJolo && this.anim === 'jab' && a && Array.isArray(a.frames) && this.frame >= Math.floor(a.frames.length * 0.45) && this.frame <= Math.floor(a.frames.length * 0.65);
    const kickActive = isJolo && this.anim === 'kick' && Array.isArray(a.frames) && this.frame >= 4 && this.frame <= 9;
    const ckickActive = isJolo && this.anim === 'ckick' && Array.isArray(a.frames) && this.frame >= 8 && this.frame <= 13;
    const csweepActive = isJolo && this.anim === 'csweep' && Array.isArray(a.frames) && this.frame >= 8 && this.frame <= 13;
    const chpunchHit1 = isJolo && this.anim === 'chpunch' && Array.isArray(a.frames) && this.frame >= 3 && this.frame <= 6;
    const chpunchHit2 = isJolo && this.anim === 'chpunch' && Array.isArray(a.frames) && this.frame >= 8 && this.frame <= 13;
    const chpunchActive = chpunchHit1 || chpunchHit2;
    const hpunchHit1 = isJolo && this.anim === 'hpunch' && Array.isArray(a.frames) && this.frame >= 1 && this.frame <= 4;
    const hpunchHit2 = isJolo && this.anim === 'hpunch' && Array.isArray(a.frames) && this.frame >= 8 && this.frame <= 10;
    const hpunchActive = hpunchHit1 || hpunchHit2;
    const hkickHit1 = isJolo && this.anim === 'hkick' && Array.isArray(a.frames) && this.frame >= 2 && this.frame <= 5;
    const hkickHit2 = isJolo && this.anim === 'hkick' && Array.isArray(a.frames) && this.frame >= 10 && this.frame <= 13;
    const hkickActive = hkickHit1 || hkickHit2;
    const cpunchActive = isJolo && this.anim === 'cpunch' && Array.isArray(a.frames) && this.frame >= 10 && this.frame <= 15;
    const syllablesActive = isJolo && this.anim === '80syllables' && Array.isArray(a.frames) && this.frame >= 6 && this.frame <= 20;
    const jumpkickActive = isJolo && this.anim === 'jumpkick' && Array.isArray(a.frames) && this.frame >= 4 && this.frame <= 14;
    const jumppunchActive = isJolo && this.anim === 'jumppunch' && Array.isArray(a.frames) && this.frame >= 4 && this.frame <= 13;

    let hit = null;
    if (f && f.hit) {
      hit = f.hit;
    } else if (jabActive) {
      hit = { x: 84, y: -112, w: 16, h: 28 };
    } else if (nvckKickActive) {
      hit = { x: 56, y: -88, w: 88, h: 48 };
    } else if (nvckHkickActive) {
      hit = { x: 64, y: -104, w: 96, h: 56 };
    } else if (nvckCkickActive) {
      hit = { x: 52, y: -64, w: 86, h: 42 };
    } else if (nvckJumpkickActive) {
      hit = { x: 48, y: -106, w: 94, h: 62 };
    } else if (kickActive) {
      hit = { x: 56, y: -102, w: 72, h: 46 };
    } else if (ckickActive) {
      hit = { x: 52, y: -68, w: 78, h: 42 };
    } else if (csweepActive) {
      hit = { x: 48, y: -38, w: 96, h: 34 };
    } else if (chpunchActive) {
      hit = { x: 64, y: -96, w: 68, h: 52 };
    } else if (hpunchActive) {
      hit = { x: 56, y: -112, w: 76, h: 48 };
    } else if (hkickActive) {
      hit = hkickHit1 ? { x: 58, y: -108, w: 84, h: 52 } : { x: 64, y: -74, w: 96, h: 56 };
    } else if (cpunchActive) {
      hit = { x: 76, y: -80, w: 42, h: 30 };
    } else if (syllablesActive) {
      hit = { x: 48, y: -126, w: 88, h: 68 };
    } else if (jumpkickActive) {
      hit = { x: 44, y: -110, w: 92, h: 64 };
    } else if (nvckHopinActive) {
      hit = { x: 24, y: -96, w: 120, h: 96 };
    } else if (nvckPunchActive) {
      hit = (this.anim === 'cpunch')
        ? { x: 48, y: -82, w: 72, h: 44 }
        : (this.anim === 'jumppunch')
          ? { x: 46, y: -112, w: 78, h: 56 }
          : { x: 52, y: -112, w: 78, h: 50 };
    } else if (jumppunchActive) {
      hit = { x: 48, y: -108, w: 76, h: 54 };
    }
    if (!hit) return null;

    const anchor = this.anchorFor(a);
    const off = (f && f.hit) ? this.frameOffset(a, f, anchor) : { x: 0, y: 0 };
    const top = this.y + off.y + hit.y;
    // Mirror the box around the fighter when they face left.
    const localLeft = off.x + hit.x;
    const x = this.facing === 1
      ? this.x + localLeft
      : this.x - localLeft - hit.w;
    return { x, y: top, w: hit.w, h: hit.h };
  }
  /**
   * Offset from the fighter's world anchor to the atlas cell's top-left, honouring
   * the per-clip anchor mode. Returned in unmirrored (facing-right) space.
   *
   * The clip's own `anchorMode` wins when the build baked one in from the sprite
   * sheet editor; otherwise the ANCHOR table decides. The two axes are
   * independent: lock X to stop a walk cycle sliding sideways, lock Y to re-ground
   * every frame so height comes from physics alone.
   */
  frameOffset(a, f, anchor) {
    const mode = a.anchorMode || ANCHOR[this.anim] || 'fixed';
    const lockX = mode === 'lockX' || mode === 'lockXY';
    const lockY = mode === 'lockY' || mode === 'lockXY';
    return {
      x: lockX ? -centreOf(f) : -anchor.x,
      y: lockY ? -(centreYOf(f) + footDrop(a)) : -anchor.y,
    };
  }

  /** Pixels to lift a frozen clip by this frame, so she reads as breathing. */
  breathOffset(a) {
    if (!a.static) return 0;
    return Math.round(Math.sin(this.animTime * BREATH.rate * Math.PI * 2) * BREATH.amplitude);
  }

  draw(ctx) {
    const a = this.animData;
    if (a && (!Array.isArray(a.frames) || a.frames.length === 0 || a.frames.every((x) => !x)) && a.cols && a.rows) {
      const total = a.count ?? (a.cols * a.rows);
      a.frames = Array.from({ length: total }, (_, i) => ({ i }));
    }
    if (!a || !Array.isArray(a.frames) || a.frames.length === 0) return;
    const f = a.frames[this.frame] || a.frames[0];
    const anchor = this.anchorFor(a);
    const off = this.frameOffset(a, f, anchor);

    const rawTotal = a.count ?? ((a.cols || 1) * (a.rows || 1));
    const isJoloAnim = (this.id === 'jolo-reeves' || this.charId === 'jolo-reeves' || this.characterId === 'jolo-reeves') && this.anim === '80syllables';
    const syllablesCap = isJoloAnim ? Math.min(rawTotal, 40) : rawTotal;
    const maxFrame = Math.max(0, Math.min(syllablesCap - 1, ((a.cols || 1) * (a.rows || 1)) - 1));
    const drawFrame = Math.max(0, Math.min(this.frame ?? 0, maxFrame));
    const sx = (drawFrame % a.cols) * a.frameW;
    const sy = Math.floor(drawFrame / a.cols) * a.frameH;

    ctx.save();
    if (this.alpha < 1) ctx.globalAlpha = Math.max(0, this.alpha);
    ctx.translate(Math.round(this.x), Math.round(this.y));
    if (this.facing === -1) ctx.scale(-1, 1);
    const isJolo = (this.charId === 'jolo-reeves' || this.id === 'jolo-reeves' || this.characterId === 'jolo-reeves' || (a.file && a.file.includes('jolo-reeves')));
    if (isJolo) { ctx.imageSmoothingEnabled = false; }
    if (isJolo && this.anim === 'cblock' && a && Array.isArray(a.frames) && a.frames.length > 4) { const minIdx = a.frames.length - 4; if (this.frame < minIdx) this.frame = minIdx; }
    const joloScale = (isJolo && a.frameH && a.frameH !== 193) ? (193 / a.frameH) : 1;
    const joloFallBoost = (isJolo && this.anim === 'fall') ? 1.15 : ((isJolo && this.anim === 'jab') ? 1.20 : ((isJolo && (this.anim === 'idle' || this.anim === 'block')) ? 1.20 : ((isJolo && this.anim === 'crouch') ? 1.04 : ((isJolo && this.anim === 'cblock') ? 0.96 : ((isJolo && this.anim === 'walk') ? 1.65 : (isJolo && this.anim === 'jump') ? 1.10 : 1)))));
    const joloWidthBoost = (isJolo && (this.anim === 'crouch')) ? 1.12 : ((isJolo && this.anim === 'cblock') ? 1.14 : 1);
        const joloDrawW = Math.max(1, Math.min(800, Math.abs(Math.round(a.frameW * joloScale * joloFallBoost * joloWidthBoost))));
    const joloDrawH = Math.max(1, Math.min(800, Math.abs(Math.round(a.frameH * joloScale * joloFallBoost))));
    const joloOffsets = {
      idle:      { x: 18,  y: 22, faceX: false },
      '80syllables': { x: 18, y: 22, faceX: false },
      walk:      { x: -28, y: -68, faceX: false },
      jab:       { x: 14,   y: 20, faceX: false },
      block:     { x: 18,  y: 22, faceX: false },
      crouch:    { x: 28,  y: 6,  faceX: false },
      cblock:    { x: 40,  y: 26, faceX: false },
      hpunch:    { x: 0,   y: 12, faceX: false },
      cpunch:    { x: 0,   y: 12, faceX: false },
      jumppunch: { x: 0,   y: 12, faceX: false },
      kick:      { x: -40,  y: 56, faceX: false },
      hkick:     { x: -40,  y: 56, faceX: false },
      ckick:     { x: -40,  y: 56, faceX: false },
      csweep:    { x: 0,  y: 42, faceX: false },
      jumpkick:  { x: -40,  y: 56, faceX: false },
      jump:      { x: -32,   y: -48,   faceX: false },
      fall:      { x: 0,   y: 36,   faceX: false },
      hit:       { x: 18,  y: 22,   faceX: false },
    };
    const joloOff = (isJolo && joloOffsets[this.anim]) ? joloOffsets[this.anim] : { x: 0, y: 0, faceX: false };
    const joloOffX = joloOff.faceX ? (joloOff.x * (this.facing === -1 ? -1 : 1)) : joloOff.x;
    const joloDrawX = Math.round(off.x + joloOffX);
    const joloDrawY = Math.round(off.y + this.breathOffset(a) + joloOff.y);
    let drawX = joloDrawX, drawY = joloDrawY, drawW = joloDrawW, drawH = joloDrawH;
    const isNvck = (this.charId === 'nvck' || this.id === 'nvck' || this.characterId === 'nvck' || (a && a.file && a.file.includes('/nvck/')));
    if (isNvck && a && a.frameW && a.frameH) {
      const targetH = (this.anim === 'walk') ? 214 : (this.anim === 'block' ? 216 : (this.anim === 'fall' ? 196 : (this.anim === 'hopin' ? 512 : 218)));
      const s = targetH / a.frameH;
      const hopinWidthScale = (this.anim === 'hopin') ? 0.90 : 1;
      drawW = Math.max(1, Math.min(420, Math.round(a.frameW * s * hopinWidthScale)));
      drawH = Math.max(1, Math.min(420, Math.round(a.frameH * s)));
      const hopinFrameIdx = Math.floor(this.frame ?? 0);
      if (this.anim === 'hopin' && hopinFrameIdx >= 0 && hopinFrameIdx <= 6) {
        const prevH = drawH;
        drawH = Math.min(420, Math.round(drawH * 1.12)); // ~12% taller, width unchanged
        drawY -= (drawH - prevH); // keep feet grounded
      }
      drawX = Math.round(-drawW / 2); if (this.anim === 'punch' || this.anim === 'jab' || this.anim === 'hpunch' || this.anim === 'cpunch' || this.anim === 'chpunch' || this.anim === 'jumppunch') drawX -= 1;
      drawY = -drawH + 18;
    }
                        if (isJolo && this.anim === '80syllables') {
      const s = 0.9;
      drawW = Math.round(a.frameW * joloScale * s);
      drawH = Math.round(a.frameH * joloScale * s);
      drawX = Math.round(-drawW * 0.33);
      drawY = Math.round(-drawH * 0.94);
    }
    if (isJolo && this.anim === 'hit') {
      drawW = Math.round(a.frameW * joloScale);
      drawH = Math.round(a.frameH * joloScale);
      drawX = Math.round(-drawW / 2);
      drawY = Math.round(-drawH);
      drawY += 12;
    }
    if (isJolo && this.anim === 'ckick') {
      const s = 0.96;
      drawW = Math.round(a.frameW * joloScale * s);
      drawH = Math.round(a.frameH * joloScale * s);
      drawX = Math.round(-drawW / 2) + 8;
      drawY = Math.round(-drawH) + 8;
    }
    if (isJolo && this.anim === 'csweep') {
      const s = 1.00;
      drawW = Math.round(a.frameW * joloScale * s);
      drawH = Math.round(a.frameH * joloScale * s);
      drawX = Math.round(-drawW / 2) + 16;
      drawY = Math.round(-drawH) + 28;
    }
    if (isJolo && this.anim === 'chpunch') {
      const sx = 0.83;
      const sy = 1.00;
      drawW = Math.round(a.frameW * joloScale * sx);
      drawH = Math.round(a.frameH * joloScale * sy);
      drawX = Math.round(-drawW / 2) + 16;
      drawY = Math.round(-drawH) + 12;
    }
    if (isJolo && this.anim === 'hpunch') {
      const sx = 1.00;
      const sy = 1.00;
      drawW = Math.round(a.frameW * joloScale * sx);
      drawH = Math.round(a.frameH * joloScale * sy);
      drawX = Math.round(-drawW / 2) + 16;
      drawY = Math.round(-drawH) + 15;
    }
    if (isJolo && this.anim === 'hkick') {
      const sx = 0.94;
      const sy = 0.94;
      drawW = Math.round(a.frameW * joloScale * sx);
      drawH = Math.round(a.frameH * joloScale * sy);
      drawX = Math.round(-drawW / 2) + 16;
      drawY = Math.round(-drawH) + 15;
    }
    if (isJolo && this.anim === 'jumpkick') {
      const jkScale = a.frameH ? (250 / a.frameH) : 1;
      drawW = Math.round(a.frameW * jkScale);
      drawH = Math.round(a.frameH * jkScale);
      drawX = Math.round(-drawW / 2) + 12;
      drawY = Math.round(-drawH) + 14;
    }
    if (isJolo && this.anim === 'jumppunch') {
      const jpScale = a.frameH ? (250 / a.frameH) : 1;
      drawW = Math.round(a.frameW * jpScale);
      drawH = Math.round(a.frameH * jpScale);
      drawX = Math.round(-drawW / 2) + 12;
      drawY = Math.round(-drawH) + 14;
    }
    let srcX = sx;
    let srcW = a.frameW;
    let dstX = drawX;
    let dstW = drawW;
    if (isNvck && this.anim === 'hpunch' && srcW > 8) {
      const trimLeft = 3; // trims neighboring white VFX bleed on the left edge
      const scaleX = dstW / srcW;
      srcX += trimLeft;
      srcW -= trimLeft;
      dstW = Math.max(1, Math.round(srcW * scaleX));
      dstX += Math.round(trimLeft * scaleX);
    }
    ctx.drawImage(
      a.image,
      srcX, sy, srcW, a.frameH,
      dstX, drawY, dstW, drawH
    );
    ctx.restore();
  }

  /**
   * Stars circling overhead while she's stunned.
   *
   * There is no stun clip for any character, so this carries the whole read:
   * without it a stunned fighter is just one standing still, and the player has
   * no way to know the opening is there. Drawn after the sprite, in world space.
   */
  drawStunFx(ctx) {
    if (!this.stunned) return;
    const a = this.animData;
    if (!a) return;
    /*
     * Sit them just above the drawn frame rather than at a guessed fraction of
     * the fighter's height. `frameOffset` is what draw() uses to place the
     * sprite, so its top edge is the one place the head is guaranteed to be
     * under - a fraction of frameH put them round her waist.
     */
    const f = a.frames[this.frame] || a.frames[0];
    const off = this.frameOffset(a, f, this.anchorFor(a));
    const top = this.y + off.y + 10;
    const n = 4;
    ctx.save();
    for (let i = 0; i < n; i++) {
      const t = this.stunFx * 3.1 + (i / n) * Math.PI * 2;
      const x = this.x + Math.cos(t) * 30;
      const y = top + Math.sin(t) * 9;
      // Stars on the far side of the orbit ride behind, so it reads as a circle
      // rather than a flat row.
      const depth = (Math.sin(t) + 1) / 2;
      const r = 3.5 + depth * 2.5;
      ctx.globalAlpha = 0.5 + depth * 0.5;
      ctx.fillStyle = i % 2 ? '#ffe680' : '#fff6c2';
      ctx.beginPath();
      for (let p = 0; p < 10; p++) {
        const ang = (p / 10) * Math.PI * 2 - Math.PI / 2;
        const rad = p % 2 ? r * 0.45 : r;
        const px = x + Math.cos(ang) * rad;
        const py = y + Math.sin(ang) * rad;
        if (p === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  /** Soft contact shadow so the fighters read as standing on the floor. */
  drawShadow(ctx) {
    const lift = Math.max(0, this.floorY - this.y);
    const shrink = 1 - Math.min(0.45, lift / 420);
    ctx.save();
    ctx.globalAlpha = 0.34 * shrink;
    ctx.fillStyle = '#0b0510';
    ctx.beginPath();
    const shadowScaleX = this.id === 'nvck' ? 1.75 : 1;
    const shadowScaleY = this.id === 'nvck' ? 1.25 : 1;
    ctx.ellipse(this.x, this.floorY + 4, 46 * shrink * shadowScaleX, 11 * shrink * shadowScaleY, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  resetForRound(x, facing) {
    this.x = x;
    this.homeX = x;        // the mark a holding CPU returns to
    this.y = this.floorY;
    this.vx = 0;
    this.vy = 0;
    this.facing = facing;
    this.airborne = false;
    this.health = ROUND.health;
    this.defeated = false;
    this.stunTimer = 0;
    this.previewTimer = 0;
    this.move = null;
    this.hasHit = false;
    this.attackStarted = false;
    this.dashTimer = 0;
    this.chain = 0;
    this.downTimer = 0;
    this.graceTimer = 0;
    // A new round is a clean slate: empty stun meter and no breaks carried
    // over from the last one.
    this.stunMeter = 0;
    this.staggers = 0;
    this.sinceHit = 0;
    this.sinceStagger = 0;
    this.stunFx = 0;
    this.data = this.baseData;
    this.setName = 'base';
    this.setState('idle');
  }
}

/**
 * The frame's true horizontal centre. Older builds only carried the bounding box,
 * so fall back to its centre when `alignX` is missing.
 */
function centreOf(f) {
  if (!f) return 0;
  if (typeof f.alignX === 'number') return f.alignX;
  return f.box ? (f.box.x + f.box.w / 2) : 0;
}

/**
 * Vertical centre of mass. Re-grounding on the box's bottom edge pins whichever
 * pixel is lowest - the feet - so tucking the legs mid-jump shoves the whole body
 * up and she bobs against her own arc. The centroid stays with the torso.
 */
function centreYOf(f) {
  if (!f) return 0;
  if (typeof f.alignY === 'number') return f.alignY;
  return f.box ? (f.box.y + f.box.h / 2) : 0;
}

/**
 * How far the feet sit below the centre of mass in the clip's opening frame.
 * Adding it back keeps a re-grounded clip standing on the floor exactly where the
 * old bottom-edge anchor put it, while the rest of the frames ride the centroid.
 */
function footDrop(a) {
  const f0 = a && Array.isArray(a.frames) ? a.frames[0] : null;
  if (!f0 || !f0.box) return 0;
  return (f0.box.y + f0.box.h) - centreYOf(f0);
}

/**
 * Names that mean "this is the touchdown phase" on a tagged aerial.
 *
 * The tags are written by hand in the AutoSprite analyzer and nobody is working
 * from a vocabulary, so the same phase has come back as "jump land", "land" and
 * "jump kick end" across the cast. Matching on whole words keeps "enter crouched
 * block" and "punch start and hold" out of it - `and` is not `end`.
 */
const LANDING_SECTION = /\b(land|landing|end|touchdown|recover)\b/i;

/**
 * ...and the other two roles. "airbourne" is spelt as the artist spells it, both
 * ways, because these are hand-typed labels and a regex that only knows the
 * dictionary spelling would silently fall back to guessing by position.
 *
 * Every tag in the cast sorts the same way under these as it did under the old
 * positional rule - `tools/test-moves.mjs` asserts that clip by clip - except the
 * two that were being sorted backwards.
 */
const HOLD_SECTION = /\b(hold|airbourne|airborne|middle|loop)\b/i;
const STARTUP_SECTION = /\b(start|startup|windup|launch|begin)\b/i;

/** Every clip that already has her down in the squat. */
const CROUCH_ANIMS = new Set(['crouch', 'cblock', 'cpunch', 'chpunch', 'ckick', 'csweep']);

/**
 * ...of which these are the attacks. Their opening frame is the crouched guard
 * the clip was generated from, so it doubles as the pose she rests in between
 * them.
 */
const CROUCH_MOVE_ANIMS = new Set(['cpunch', 'chpunch', 'ckick', 'csweep']);

export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

/** Fighters are solid: push them apart if they walk into each other. */
export function separate(a, b) {
  const gap = Math.abs(a.x - b.x);
  if (gap >= PHYSICS.minSeparation) return;
  const push = (PHYSICS.minSeparation - gap) / 2;
  const dir = Math.sign(a.x - b.x) || 1;
  // Each fighter's own walls, which is the arena unless she has been given
  // narrower ones.
  a.x = clamp(a.x + dir * push, a.walls.left, a.walls.right);
  b.x = clamp(b.x - dir * push, b.walls.left, b.walls.right);
}

export function overlaps(a, b) {
  return a && b && a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}










































