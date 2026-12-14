import { bayCells } from "../city/windowGrid";
import type { DecoRoof } from "../city/decoArchitecture";

type Tier = readonly [halfWidth: number, top: number, bottom: number];
const CROWNS: Record<DecoRoof["kind"], readonly Tier[]> = {
  setback: [[0.43, 0.64, 1], [0.31, 0.28, 0.64], [0.17, 0, 0.28]],
  lantern: [[0.44, 0.72, 1], [0.28, 0.25, 0.72], [0.12, 0, 0.25]],
  finial: [[0.45, 0.72, 1], [0.32, 0.44, 0.72], [0.20, 0.18, 0.44], [0.045, 0, 0.18]],
};

/** Symmetric Art Deco crowns, with all ornament inside the roof silhouette.
 * The lowest tier joins the facade; every tier is above its window grid. */
export function paintDecoRoof(ctx: CanvasRenderingContext2D, x: number, top: number, w: number, sy: number,
  roof: DecoRoof, wallTop: string, wallBottom: string): void {
  const rise = roof.rise * sy;
  if (w <= 0 || rise <= 0) return;
  const cx = x + w / 2, y = top - rise;
  const tiers = CROWNS[roof.kind];
  const g = ctx.createLinearGradient(x, y, x, top);
  g.addColorStop(0, wallTop);
  g.addColorStop(1, wallBottom);
  for (let t = 0; t < tiers.length; t++) {
    const [half, a, b] = tiers[t]!;
    const tw = half * w * 2, left = cx - half * w, yy = y + a * rise, h = (b - a) * rise;
    ctx.fillStyle = g;
    ctx.fillRect(left, yy, tw, h);
    ctx.fillStyle = "rgba(190,151,97,0.22)";
    ctx.fillRect(left, yy, tw, Math.min(h * 0.16, sy * 1.5));
    ctx.fillStyle = "rgba(0,0,0,0.17)";
    ctx.fillRect(left, yy, tw * 0.11, h);
    ctx.fillRect(left + tw * 0.89, yy, tw * 0.11, h);
    // U19a: lit lancet slits, so each tier glows from within like a
    // floodlit Deco lantern. Inside the tier, clear of its shaded flanks.
    const slitW = Math.max(0.8, tw * 0.035), slitH = h * 0.56;
    const n = Math.min(9, Math.floor((tw * 0.72) / Math.max(slitW * 3.2, sy * 4.5)));
    // The broad base tier carries the sunburst instead.
    if (t > 0 && n >= 1 && slitH >= 1.2) {
      const span = tw * 0.66, step = n > 1 ? span / (n - 1) : 0;
      for (let i = 0; i < n; i++) {
        const sx0 = n > 1 ? cx - span / 2 + i * step : cx;
        ctx.fillStyle = "rgba(255,206,128,0.5)";
        ctx.fillRect(sx0 - slitW / 2, yy + h * 0.24, slitW, slitH);
        ctx.fillStyle = "rgba(255,236,190,0.35)";
        ctx.fillRect(sx0 - slitW / 2, yy + h * 0.24, slitW, Math.max(0.6, slitH * 0.3));
      }
    }
  }
  // A restrained, angular sunburst panel sits inside the broad base tier.
  const [half, a, b] = tiers[0]!;
  const base = y + b * rise, panelH = (b - a) * rise;
  if (panelH >= 2 && w >= 8) {
    ctx.fillStyle = "rgba(202,164,105,0.22)";
    for (const dir of [-1, 1] as const) {
      ctx.beginPath();
      ctx.moveTo(cx, base - panelH * 0.12);
      ctx.lineTo(cx + dir * half * w * 0.65, base - panelH * 0.82);
      ctx.lineTo(cx + dir * half * w * 0.39, base - panelH * 0.82);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillRect(cx - w * 0.018, base - panelH * 0.86, w * 0.036, panelH * 0.74);
  }
}

interface Grid {
  firstX: number; firstY: number; cols: number; rows: number;
  winW: number; winH: number; gapX: number; gapY: number;
}

/** Bronze pilasters and spandrels in actual screen gaps, not on panes.
 * One-pixel minimum window dimensions match computeSceneGeometry. At small
 * cover sizes skip the ornaments instead of crossing the mapped cells. */
export function paintDecoFacade(ctx: CanvasRenderingContext2D, x: number, top: number, w: number, h: number,
  sx: number, sy: number, grid: Grid, horizontalOnly = false): void {
  if (w <= 0 || h <= 0 || sx <= 0 || sy <= 0 || grid.cols < 1 || grid.rows < 1) return;
  const fx = grid.firstX * sx, fy = grid.firstY * sy;
  const px = (grid.winW + grid.gapX) * sx, py = (grid.winH + grid.gapY) * sy;
  const ww = Math.max(1, grid.winW * sx), wh = Math.max(1, grid.winH * sy);
  const gap = (lo: number, hi: number, limit: number, maxWidth: number) => {
    lo = Math.max(0, lo); hi = Math.min(limit, hi);
    if (hi - lo < 1.5) return null;
    const size = Math.min((hi - lo) * 0.40, maxWidth);
    return size >= 0.35 ? { offset: (lo + hi - size) / 2, size } : null;
  };
  ctx.fillStyle = "rgba(184,146,93,0.25)";
  const last = fx + (grid.cols - 1) * px + ww;
  const columns = new Set([Math.round(grid.cols / 4), grid.cols - Math.round(grid.cols / 4)]);
  if (grid.cols % 2 === 0) columns.add(grid.cols / 2);
  const piers = [gap(0, fx, w, 1.8 * sx), gap(last, w, w, 1.8 * sx)];
  for (const c of columns) if (c > 0 && c < grid.cols)
    piers.push(gap(fx + (c - 1) * px + ww, fx + c * px, w, 1.35 * sx));
  if (!horizontalOnly) for (const p of piers) if (p) ctx.fillRect(x + p.offset, top, p.size, h);
  // A narrow cornice and repeating spandrel courses establish the classical
  // horizontal rhythm without drawing across any window rectangle.
  ctx.fillStyle = "rgba(184,146,93,0.20)";
  const cap = gap(0, fy, h, 1.7 * sy);
  if (cap) ctx.fillRect(x, top + cap.offset, w, cap.size);
  for (let step = bayCells(6, grid.winW), r = step - 1; r < grid.rows; r += step) {
    const band = gap(fy + (r - 1) * py + wh, fy + r * py, h, 1.2 * sy);
    if (band) ctx.fillRect(x, top + band.offset, w, band.size);
  }
}
