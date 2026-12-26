/**
 * Layered parallax backgrounds.
 *
 * A pack stage may declare `layers: [{ src, factor, y, scale }]` instead of
 * (or as well as) a single flat `background`. Layers are drawn back to
 * front; each shifts by `cameraX * factor`, so distant layers barely move
 * and near ones track the fight. `factor: 0` is a fixed backdrop — the old
 * single-image behaviour — and `factor: 1` moves with the fighters.
 *
 * The game feeds `cameraX` from the fighters' midpoint each frame; with no
 * fighters (select screen) it stays 0 and the stage is still.
 */

export class ParallaxBackground {
  constructor(layers = []) {
    // Sorted back-to-front by factor: the least-moving layer is furthest away.
    this.layers = [...layers].sort((a, b) => (a.factor ?? 0) - (b.factor ?? 0));
  }

  get ready() {
    return this.layers.every((l) => l.image);
  }

  /**
   * Draw into a world-space context already clipped to the arena.
   * `view` is { w, h } of the world; each layer image is drawn covering the
   * width, tiled horizontally when the shift would expose an edge.
   */
  draw(ctx, cameraX, view) {
    for (const layer of this.layers) {
      const img = layer.image;
      if (!img) continue;
      const scale = layer.scale ?? (view.h / (img.naturalHeight || img.height || view.h));
      const w = (img.naturalWidth || img.width) * scale;
      const h = (img.naturalHeight || img.height) * scale;
      const y = layer.y ?? (view.h - h);
      let x = -cameraX * (layer.factor ?? 0);
      // Keep the layer covering the arena: wrap the offset into one tile.
      if (w > 0) x = ((x % w) + w) % w - w;
      ctx.save();
      if (layer.alpha != null) ctx.globalAlpha = layer.alpha;
      for (let tx = x; tx < view.w; tx += w) {
        ctx.drawImage(img, Math.round(tx), Math.round(y), Math.round(w), Math.round(h));
      }
      ctx.restore();
    }
  }
}

/** Camera offset for a pair of fighters: how far their midpoint sits off-centre. */
export function cameraForFighters(fighters, viewW, maxShift = 140) {
  if (!fighters?.length) return 0;
  const mid = fighters.reduce((sum, f) => sum + f.x, 0) / fighters.length;
  const shift = mid - viewW / 2;
  return Math.max(-maxShift, Math.min(maxShift, shift));
}
