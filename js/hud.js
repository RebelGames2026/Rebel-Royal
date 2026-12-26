import { VIEW, ROUND, CHARACTERS } from './config.js';

/**
 * Arcade furniture: health bars that drain instantly but chase with a slower
 * "damage ghost", the round timer, win pips, and the big centred announcements.
 */
export class HUD {
  /**
   * The chrome block's extent in world units - the top of the timer plate down
   * past the win pips. render() uses it to sit the block in the band above the
   * arena, so keep them honest if the layout below moves.
   */
  static TOP = 13;
  static BOTTOM = 91;

  constructor() {
    this.ghost = [ROUND.health, ROUND.health];
  }

  update(dt, fighters) {
    fighters.forEach((f, i) => {
      if (this.ghost[i] > f.health) {
        this.ghost[i] = Math.max(f.health, this.ghost[i] - dt * 46);
      } else {
        this.ghost[i] = f.health;
      }
    });
  }

  reset() {
    this.ghost = [ROUND.health, ROUND.health];
  }

  /**
   * Bars, names, timer and pips - everything that lives along the top edge.
   *
   * Drawn apart from the banner because it is drawn somewhere else: on a display
   * narrower than 21:9 the game leaves a band above the arena, and render() lifts
   * this block up into it (see HUD.HEIGHT). The banner belongs over the fight and
   * stays put.
   */
  drawChrome(ctx, fighters, match) {
    const barW = 486;
    const barH = 26;
    const y = 30;
    const pad = 42;

    this.drawBar(ctx, pad, y, barW, barH, fighters[0], this.ghost[0], false);
    this.drawBar(ctx, VIEW.w - pad - barW, y, barW, barH, fighters[1], this.ghost[1], true);

    this.drawNames(ctx, pad, y + barH + 6, fighters[0], false);
    this.drawNames(ctx, VIEW.w - pad, y + barH + 6, fighters[1], true);

    this.drawTimer(ctx, match.timer);
    this.drawPips(ctx, fighters);
  }

  drawBar(ctx, x, y, w, h, fighter, ghost, mirrored) {
    ctx.save();
    // Frame
    ctx.fillStyle = 'rgba(8,4,16,0.82)';
    ctx.fillRect(x - 3, y - 3, w + 6, h + 6);
    ctx.strokeStyle = '#f6e4a8';
    ctx.lineWidth = 2;
    ctx.strokeRect(x - 3, y - 3, w + 6, h + 6);
    ctx.fillStyle = '#2a1430';
    ctx.fillRect(x, y, w, h);

    const drawFill = (frac, style) => {
      const fw = Math.max(0, Math.round(w * frac));
      if (fw <= 0) return;
      ctx.fillStyle = style;
      ctx.fillRect(mirrored ? x + w - fw : x, y, fw, h);
    };

    drawFill(ghost / ROUND.health, '#ff5566');

    const frac = fighter.health / ROUND.health;
    const grad = ctx.createLinearGradient(x, y, x, y + h);
    // Bars run yellow -> orange -> red as the fighter gets closer to a KO.
    if (frac > 0.5) { grad.addColorStop(0, '#ffe98a'); grad.addColorStop(1, '#f5a52a'); }
    else if (frac > 0.22) { grad.addColorStop(0, '#ffcf6a'); grad.addColorStop(1, '#ef7a1c'); }
    else { grad.addColorStop(0, '#ff9a6a'); grad.addColorStop(1, '#d8261f'); }
    drawFill(frac, grad);

    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    const fw = Math.max(0, Math.round(w * frac));
    if (fw > 0) ctx.fillRect(mirrored ? x + w - fw : x, y, fw, Math.floor(h * 0.34));
    ctx.restore();
  }

  drawNames(ctx, x, y, fighter, rightAlign) {
    const meta = CHARACTERS[fighter.id];
    ctx.save();
    ctx.font = '600 17px "Trebuchet MS", sans-serif';
    ctx.textAlign = rightAlign ? 'right' : 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = meta.color;
    ctx.fillText(meta.name, x, y);
    ctx.restore();
  }

  drawTimer(ctx, timer) {
    const t = Math.max(0, Math.ceil(timer));
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 44px "Trebuchet MS", sans-serif';
    ctx.fillStyle = 'rgba(8,4,16,0.8)';
    ctx.fillRect(VIEW.w / 2 - 45, 16, 90, 52);
    ctx.strokeStyle = '#f6e4a8';
    ctx.lineWidth = 2;
    ctx.strokeRect(VIEW.w / 2 - 45, 16, 90, 52);
    ctx.fillStyle = t <= 10 ? '#ff6b5a' : '#fff4cf';
    ctx.fillText(String(t).padStart(2, '0'), VIEW.w / 2, 43);
    ctx.restore();
  }

  drawPips(ctx, fighters) {
    const y = 84;
    for (let i = 0; i < ROUND.wins; i++) {
      this.pip(ctx, 46 + i * 24, y, fighters[0].wins > i);
      this.pip(ctx, VIEW.w - 46 - i * 24, y, fighters[1].wins > i);
    }
  }

  pip(ctx, x, y, filled) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, 7, 0, Math.PI * 2);
    ctx.fillStyle = filled ? '#ffd24a' : 'rgba(20,10,30,0.72)';
    ctx.fill();
    ctx.strokeStyle = '#f6e4a8';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  }

  drawBanner(ctx, text, scale) {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.translate(VIEW.w / 2, VIEW.h * 0.38);
    ctx.scale(scale, scale);
    ctx.font = '800 66px "Trebuchet MS", sans-serif';
    ctx.lineWidth = 9;
    ctx.strokeStyle = '#2a0a24';
    ctx.strokeText(text, 0, 0);
    const g = ctx.createLinearGradient(0, -34, 0, 34);
    g.addColorStop(0, '#fff6c8');
    g.addColorStop(0.55, '#ffc233');
    g.addColorStop(1, '#ff6a2a');
    ctx.fillStyle = g;
    ctx.fillText(text, 0, 0);
    ctx.restore();
  }
}
