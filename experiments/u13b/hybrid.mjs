// Experimental bundle only. Assets are injected atomically before constructing an engine.
// No fetch, promises or decoding in the renderer's hot loop.
let assets = null;
export function setPilotAssets(value) { assets = value; }
export function pilotAssets(theme) { return theme.id === "midnight-gold" ? assets : null; }

function strip(image, W, H, horizon, heightFraction, cam, factor, seed) {
  const height = H * heightFraction * (1 + (cam.zoom - 1) * factor);
  const width = Math.max(W * 1.22, height * image.width / image.height);
  // Crop instead of wrapping; constrain pan to the overscan so no empty edge.
  const margin = (width - W) / 2;
  const seedOffset = (((seed >>> 0) % 19) / 18 - .5) * margin * .7;
  const offset = Math.max(-margin, Math.min(margin, seedOffset + cam.panX * W * factor));
  return { x: -margin + offset, y: horizon - height, w: width, h: height };
}
export function drawPilotSkyline(ctx, art, W, H, horizon, cam, seed, reflection = false, squash = .55, strength = 1) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, reflection ? horizon : 0, W, reflection ? H - horizon : horizon);
  ctx.clip();
  if (reflection) {
    ctx.translate(0, horizon * (1 + squash));
    ctx.scale(1, -squash);
  }
  for (const [img, h, factor] of [[art.far, .19, .12], [art.near, .27, .27]]) {
    const b = strip(img, W, H, horizon, h, cam, factor, seed);
    ctx.globalAlpha = reflection ? .23 * strength : 1;
    ctx.drawImage(img, b.x, b.y, b.w, b.h);
  }
  ctx.restore();
}
export function paintTile(ctx, image, x, y, w, h, alpha) {
  const pattern = ctx.createPattern(image, "repeat");
  if (!pattern) throw new Error("U13b texture pattern unavailable");
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = pattern;
  ctx.fillRect(x, y, w, h);
  ctx.restore();
}
export function pilotCrown(city, geom) {
  // Choose one eligible decorative tower; do not move facade geometry or
  // add a crown on a display tower. Preserve existing antenna/step roofs.
  return city.buildings.filter(b => !b.isDisplay && (b.roof === "flat" || b.roof === "crown") &&
    geom.buildingRects.get(b.id).top > 2).sort((a,b) => b.height - a.height)[0]?.id;
}
