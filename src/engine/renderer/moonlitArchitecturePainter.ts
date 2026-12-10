import { bayCells } from "../city/windowGrid";
import type { MoonlitRoof } from "../city/moonlitArchitecture";

/** Static tapered crowns: contained above the facade and inside its width.
 * Muted moon-facing planes, no added lights or animation. */
export function paintMoonlitRoof(ctx: CanvasRenderingContext2D, x: number, top: number, w: number, scaleY: number,
  roof: MoonlitRoof, wallTop: string, wallBottom: string): void {
  const rise = roof.rise * scaleY;
  if (rise <= 0 || w <= 0) return;
  const y = top - rise;
  const pts = roof.kind === "needle"
    ? [[0.08, 1], [0.31, 0.65], [0.50, 0], [0.69, 0.65], [0.92, 1]]
    : roof.kind === "chamfer"
      ? [[0.06, 1], [0.06, 0.52], [0.32, 0], [0.68, 0], [0.94, 0.52], [0.94, 1]]
      : [[0.20, 1], [0.20, 0], [0.80, 0], [0.80, 1]];
  const grad = ctx.createLinearGradient(x, y, x + w, top);
  grad.addColorStop(0, wallTop);
  grad.addColorStop(1, wallBottom);
  ctx.fillStyle = grad;
  ctx.beginPath();
  pts.forEach(([u, v], i) => {
    if (i === 0) ctx.moveTo(x + u! * w, y + v! * rise);
    else ctx.lineTo(x + u! * w, y + v! * rise);
  });
  ctx.closePath();
  ctx.fill();
  // A fine edge on the moon-facing slope, kept INSIDE the crown polygon.
  const a = pts[0]!, b = pts[1]!;
  ctx.fillStyle = "rgba(183,200,222,0.18)";
  ctx.beginPath();
  ctx.moveTo(x + a[0]! * w, y + a[1]! * rise);
  ctx.lineTo(x + b[0]! * w, y + b[1]! * rise);
  ctx.lineTo(x + (b[0]! + 0.045) * w, y + (b[1]! + 0.045) * rise);
  ctx.lineTo(x + (a[0]! + 0.045) * w, y + a[1]! * rise);
  ctx.closePath();
  ctx.fill();
}

/** Vertical pilasters only in the margins and inter-window gaps. Account
 * for the renderer's minimum one-pixel window width at small covers; skip
 * cramped gaps instead of painting over lit cells. All work is cached. */
export function paintMoonlitPiers(ctx: CanvasRenderingContext2D, x: number, top: number, w: number, h: number,
  scaleX: number, scaleY: number, firstX: number, cols: number, winW: number, gapX: number): void {
  if (w <= 0 || h <= 0 || scaleX <= 0 || scaleY <= 0 || cols < 1) return;
  const first = firstX * scaleX;
  const pitch = (winW + gapX) * scaleX;
  const pane = Math.max(1, winW * scaleX);
  const last = first + (cols - 1) * pitch + pane;
  const pier = (lo: number, hi: number, maxWidth: number) => {
    lo = Math.max(0, lo); hi = Math.min(w, hi);
    if (hi - lo < 1.25) return;
    const width = Math.min((hi - lo) * 0.42, maxWidth * scaleX);
    ctx.fillRect(x + (lo + hi - width) / 2, top, width, h);
  };
  ctx.fillStyle = "rgba(183,200,222,0.23)";
  pier(0, first, 2.2);
  pier(last, w, 2.2);
  ctx.fillStyle = "rgba(183,200,222,0.16)";
  for (let step = bayCells(4, winW), c = step; c < cols; c += step) pier(first + (c - 1) * pitch + pane, first + c * pitch, 1.25);
  // The original five-unit top margin keeps the slim cornice clear of row 0.
  ctx.fillStyle = "rgba(183,200,222,0.26)";
  ctx.fillRect(x, top, w, Math.min(h, 1.8 * scaleY));
}
