import { VIEW, CROWD_SCALE, GROUND_Y, PROPS } from './config.js';
import { ParallaxBackground } from './framework/parallax.js';

/**
 * The arena: the 21:9 backdrop plus the spectators on the side ledges.
 *
 * `arena` is one entry from STAGES with its `image` resolved. Which ledges the
 * crowd stands on and which props cross are the backdrop's business, not the
 * game's, so a stage with neither draws just its art.
 *
 * Spectators are placed once at match start, spread along the ledges and sorted
 * so the ones standing further back draw first. Each gets a random phase offset
 * so the crowd doesn't cheer in lockstep.
 */
export class Stage {
  constructor(arena, crowdData, propData, propDefs = PROPS) {
    this.arena = arena;
    this.background = arena.image;
    this.propDefs = propDefs;
    // Pack stages may declare parallax layers; a flat background still works.
    this.parallax = arena.layers?.length
      ? new ParallaxBackground(arena.layers)
      : null;
    this.cameraX = 0;
    this.crowdData = crowdData;
    this.shake = 0;
    this.flash = 0;
    this.cheer = 0;      // read by drawCrowd, which can run before the first update
    this.time = 0;
    this.spectators = [];
    this.props = [];
    this.populate();
    this.setupProps(propData);
  }

  /** Camera offset (world px) the parallax layers shift against. */
  setCamera(x) {
    this.cameraX = x || 0;
  }

  /**
   * One traveller per prop we have art for. Each starts part-way through its own
   * wait so they don't all set off together the moment the fight begins.
   */
  setupProps(data) {
    const wanted = this.arena.props ?? [];
    for (const sheet of data?.props ?? []) {
      const cfg = this.propDefs[sheet.id];
      if (!cfg || !sheet.image || !wanted.includes(sheet.id)) continue;
      this.props.push({
        sheet,
        cfg,
        x: 0,
        dir: 1,
        crossing: false,
        wait: cfg.every[0] * Math.random(),
        time: Math.random() * 10,
        smoke: [],
        puffTimer: 0,
      });
    }
  }

  updateProps(dt) {
    for (const p of this.props) {
      p.time += dt;
      if (!p.crossing) {
        p.wait -= dt;
        if (p.wait > 0) continue;
        // Set off from whichever side we feel like this time.
        p.crossing = true;
        p.dir = Math.random() < 0.5 ? 1 : -1;
        p.x = p.dir === 1 ? p.cfg.lane.x0 : p.cfg.lane.x1;
        continue;
      }
      p.x += p.dir * p.cfg.speed * dt;
      this.puff(p, dt);

      const past = p.dir === 1 ? p.x > p.cfg.lane.x1 : p.x < p.cfg.lane.x0;
      if (past) {
        p.crossing = false;
        p.smoke.length = 0;
        const [lo, hi] = p.cfg.every;
        p.wait = lo + Math.random() * (hi - lo);
      }
    }
  }

  /** Vertical offset for a prop riding its swell. */
  bobOf(p) {
    const b = p.cfg.bob;
    return b ? Math.sin(p.time * b.rate * Math.PI * 2) * b.amp : 0;
  }

  /**
   * Smoke is done here rather than baked into the sprite: it never loops, it
   * keeps rising after the funnel has moved on, and it costs nothing.
   */
  puff(p, dt) {
    const cfg = p.cfg.smoke;
    if (!cfg) return;
    p.puffTimer -= dt;
    if (p.puffTimer <= 0) {
      p.puffTimer = cfg.every * (0.75 + Math.random() * 0.5);
      const w = p.sheet.frameW * p.cfg.scale;
      const h = p.sheet.frameH * p.cfg.scale;
      p.smoke.push({
        x: p.x + cfg.fx * w * -p.dir,
        y: p.cfg.lane.y + this.bobOf(p) + cfg.fy * h,
        age: 0,
        life: cfg.life * (0.8 + Math.random() * 0.4),
        drift: (Math.random() - 0.5) * cfg.drift,
        seed: Math.random() * 6,
      });
    }
    for (const s of p.smoke) {
      s.age += dt;
      s.y -= cfg.rise * dt;
      s.x += s.drift * dt;
    }
    p.smoke = p.smoke.filter((s) => s.age < s.life);
  }

  drawProps(ctx) {
    for (const p of this.props) {
      if (!p.crossing) continue;
      const s = p.sheet;
      const frame = Math.floor(p.time * (p.cfg.fps || 8)) % s.count;
      const sx = (frame % s.cols) * s.frameW;
      const sy = Math.floor(frame / s.cols) * s.frameH;
      const w = s.frameW * p.cfg.scale;
      const h = s.frameH * p.cfg.scale;

      ctx.save();
      if (p.cfg.clip) {
        const c = p.cfg.clip;
        ctx.beginPath();
        ctx.rect(c.x, c.y, c.w, c.h);
        ctx.clip();
      }

      // Smoke first, so the funnel sits in front of its own puffs.
      for (const puff of p.smoke) {
        const t = puff.age / puff.life;
        // Fades in over the first beat so it doesn't pop out of the funnel.
        ctx.globalAlpha = Math.min(1, t * 6) * (1 - t) * 0.62;
        ctx.fillStyle = '#d8ccdf';
        const r = p.cfg.smoke.size * (1 + t * 3.4);
        ctx.beginPath();
        ctx.arc(Math.round(puff.x), Math.round(puff.y), r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      const bob = this.bobOf(p);
      ctx.translate(Math.round(p.x), Math.round(p.cfg.lane.y + bob));
      // The art faces left, so mirror it when it travels the other way.
      if (p.dir === 1) ctx.scale(-1, 1);
      ctx.drawImage(s.image, sx, sy, s.frameW, s.frameH,
        Math.round(-w / 2), Math.round(-h), w, h);
      ctx.restore();
    }
  }

  populate() {
    // The crowd pool is shared; each arena names the spectators that belong in
    // it, the same way it names its props. Villagers in the harbour would read
    // as odd as dockworkers in the forest.
    const wanted = this.arena.crowd ?? [];
    const members = (this.crowdData?.members ?? []).filter((m) => wanted.includes(m.id));
    const ledges = this.arena.ledges ?? [];
    if (!members.length || !ledges.length) return;

    for (const ledge of ledges) {
      const span = ledge.x1 - ledge.x0;
      const count = Math.max(3, Math.round(span / 88));
      for (let i = 0; i < count; i++) {
        const t = (i + 0.5) / count;
        const member = members[Math.floor(Math.random() * members.length)];
        // Jitter placement and depth so the row doesn't look stamped out.
        const depth = Math.random();
        this.spectators.push({
          member,
          x: ledge.x0 + t * span + (Math.random() - 0.5) * 34,
          y: ledge.y + depth * 9,
          scale: CROWD_SCALE * (0.9 + depth * 0.16),
          phase: Math.random() * 4,
          rate: 0.85 + Math.random() * 0.4,
          flip: Math.random() < 0.5 ? -1 : 1,
        });
      }
    }
    this.spectators.sort((a, b) => a.y - b.y);
  }

  /** Called when a hit lands, to kick the camera and pop the crowd. */
  impact(strength) {
    this.shake = Math.max(this.shake, strength);
    this.cheer = Math.min(1, (this.cheer || 0) + strength / 26);
  }

  update(dt) {
    this.time = (this.time || 0) + dt;
    if (this.shake > 0) this.shake = Math.max(0, this.shake - dt * 42);
    if (this.flash > 0) this.flash = Math.max(0, this.flash - dt * 4);
    this.cheer = Math.max(0, (this.cheer || 0) - dt * 0.7);
    this.updateProps(dt);
  }

  /** Screen offset for the current shake, applied to everything in world space. */
  shakeOffset() {
    if (this.shake <= 0) return { x: 0, y: 0 };
    const s = this.shake;
    return {
      x: Math.round((Math.random() - 0.5) * s * 2),
      y: Math.round((Math.random() - 0.5) * s),
    };
  }

  drawBackground(ctx) {
    if (this.parallax) {
      this.parallax.draw(ctx, this.cameraX, VIEW);
    } else if (this.background) {
      ctx.drawImage(this.background, 0, 0, VIEW.w, VIEW.h);
    }
    // Boats and gulls sit behind the crowd, out in the harbour and the sky.
    this.drawProps(ctx);
    this.drawCrowd(ctx);
  }

  drawCrowd(ctx) {
    const t = this.time || 0;
    for (const s of this.spectators) {
      const m = s.member;
      if (!m.image) continue;
      const frame = Math.floor((t * m.fps * s.rate) + s.phase * m.count) % m.count;
      const sx = (frame % m.cols) * m.frameW;
      const sy = Math.floor(frame / m.cols) * m.frameH;
      const w = m.frameW * s.scale;
      const h = m.frameH * s.scale;

      // Single-frame spectators would otherwise stand there like cut-outs, so
      // they bounce on the spot - each on its own phase, and harder when the
      // crowd is roaring.
      let hop = 0;
      if (m.count < 2) {
        const beat = Math.sin((t * s.rate * 2.1 + s.phase) * Math.PI * 2);
        hop = -Math.abs(beat) * (2.4 + this.cheer * 5);
      }

      ctx.save();
      ctx.translate(Math.round(s.x), Math.round(s.y + hop));
      if (s.flip === -1) ctx.scale(-1, 1);
      ctx.drawImage(m.image, sx, sy, m.frameW, m.frameH, Math.round(-w / 2), Math.round(-h), w, h);
      ctx.restore();
    }
  }

  /** A vignette and a warm floor glow, drawn over the fighters. */
  drawForeground(ctx) {
    const __stageKey = `${VIEW.w}|${VIEW.h}|${GROUND_Y}`;
    if (this.__gradKey !== __stageKey) {
      const g = ctx.createLinearGradient(0, GROUND_Y - 40, 0, VIEW.h);
      g.addColorStop(0, 'rgba(255,140,60,0)');
      g.addColorStop(1, 'rgba(255,120,40,0.10)');
      const v = ctx.createRadialGradient(
        VIEW.w / 2, VIEW.h / 2, VIEW.h * 0.34,
        VIEW.w / 2, VIEW.h / 2, VIEW.w * 0.62
      );
      v.addColorStop(0, 'rgba(0,0,0,0)');
      v.addColorStop(1, 'rgba(10,4,20,0.5)');
      this.__floorGrad = g;
      this.__vignetteGrad = v;
      this.__gradKey = __stageKey;
    }
    ctx.fillStyle = this.__floorGrad;
    ctx.fillRect(0, GROUND_Y - 40, VIEW.w, VIEW.h - GROUND_Y + 40);
    ctx.fillStyle = this.__vignetteGrad;
    ctx.fillRect(0, 0, VIEW.w, VIEW.h);

    if (this.flash > 0) {
      ctx.fillStyle = `rgba(255,246,214,${this.flash * 0.16})`;
      ctx.fillRect(0, 0, VIEW.w, VIEW.h);
    }
  }
}

