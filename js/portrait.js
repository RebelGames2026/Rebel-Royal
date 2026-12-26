/**
 * The animated character-select bust.
 *
 * Street Fighter II shows a portrait of whoever the cursor is on; ours does the
 * same, except it breathes. Each fighter has a two-second idle baked into a
 * small atlas (tools/build-portraits.mjs), and this plays one of them into a
 * canvas on the select screen.
 *
 * Deliberately not part of the arena renderer: the select screen is DOM, the
 * fight is canvas, and a portrait belongs to the screen you are on rather than
 * to the world. The only thing it needs from the game loop is a tick.
 */
export class PortraitPlayer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas ? canvas.getContext('2d') : null;
    this.art = null;
    this.time = 0;
  }

  /**
   * Point at a fighter's portrait, or `null` for none. Re-showing the fighter
   * already playing does NOT restart her - the cursor passing back over a card
   * shouldn't snap the animation to frame zero.
   */
  show(art) {
    if (art === this.art) return;
    this.art = art || null;
    this.time = 0;
    if (this.canvas && this.art) {
      this.canvas.width = this.art.frameW;
      this.canvas.height = this.art.frameH;
    }
    this.draw();
  }

  tick(dt) {
    if (!this.art) return;
    this.time += dt;
    this.draw();
  }

  /**
   * Ping-pong: 0,1,..,n-1,n-2,..,1 and round again.
   *
   * A generated two-second idle never closes its loop exactly - the last frame
   * and the first are different poses - so playing it straight through snaps
   * every cycle. Running it back down instead means the only joins are at the
   * two ends, where the clip is already still. Neither end repeats on the turn,
   * or the fighter would hitch there.
   *
   * Same shape as `Fighter.sectionFrame`, which does this for the tagged holds.
   */
  frameAt(t, art) {
    if (art.count <= 1) return 0;
    const period = art.count * 2 - 2;
    let i = Math.floor(t * art.fps) % period;
    if (i < 0) i += period;
    return i < art.count ? i : period - i;
  }

  draw() {
    const { ctx, art } = this;
    if (!ctx) return;
    if (!art) {
      ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
      return;
    }
    const frame = this.frameAt(this.time, art);
    const sx = (frame % art.cols) * art.frameW;
    const sy = Math.floor(frame / art.cols) * art.frameH;
    ctx.clearRect(0, 0, art.frameW, art.frameH);
    ctx.drawImage(art.image, sx, sy, art.frameW, art.frameH, 0, 0, art.frameW, art.frameH);
  }
}
