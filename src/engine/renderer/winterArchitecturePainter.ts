import type { WinterRoof } from "../city/winterArchitecture";

/** Cached roof: contained in the original plot, entirely above the window
 * grid. A dark slate slope and muted snow cap, not a glowing outline. */
export function paintWinterRoof(
  ctx: CanvasRenderingContext2D, x: number, top: number, w: number, scaleY: number,
  roof: WinterRoof, wallTop: string, wallBottom: string, snow = true,
): void {
  const rise = roof.rise * scaleY;
  if (rise <= 0 || w <= 0) return;
  const y = top - rise;
  const left = roof.kind === "gable" ? 0.5 : 0.29;
  const right = roof.kind === "gable" ? 0.5 : 0.71;
  const lx = x + w * left, rx = x + w * right;
  const slope = ctx.createLinearGradient(x, y, x, top);
  slope.addColorStop(0, wallTop);
  slope.addColorStop(1, wallBottom);
  ctx.fillStyle = slope;
  ctx.beginPath();
  ctx.moveTo(x, top);
  ctx.lineTo(lx, y);
  ctx.lineTo(rx, y);
  ctx.lineTo(x + w, top);
  ctx.closePath();
  ctx.fill();
  // The far slope stays in shadow, with a little asymmetry in the cap.
  ctx.fillStyle = "rgba(0,0,0,0.19)";
  ctx.beginPath();
  ctx.moveTo(rx, y);
  ctx.lineTo(x + w, top);
  ctx.lineTo(x + w * 0.56, top);
  ctx.closePath();
  ctx.fill();
  // Painted Night reuses the old-town roofs without snow: a warm lamp-lit
  // eave line instead of the snow cap.
  if (!snow) {
    ctx.fillStyle = "rgba(226,160,86,0.22)";
    ctx.fillRect(x, top - Math.max(0.6, rise * 0.05), w, Math.max(0.6, rise * 0.05));
    return;
  }
  const cap = rise * 0.19;
  ctx.fillStyle = "rgba(183,197,215,0.62)";
  ctx.beginPath();
  ctx.moveTo(x, top);
  ctx.lineTo(lx, y);
  ctx.lineTo(rx, y);
  ctx.lineTo(x + w, top);
  ctx.lineTo(rx, y + cap * 0.72);
  ctx.lineTo(lx, y + cap);
  ctx.closePath();
  ctx.fill();
}

/** Flat snow ledge within the existing five-world-unit roof margin.
 * It can decorate every display building, including a portrait crop that
 * has no decorative houses, without covering even the first window row. */
export function paintWinterCornice(ctx: CanvasRenderingContext2D, x: number, top: number, w: number, scaleY: number): void {
  ctx.fillStyle = "rgba(183,197,215,0.50)";
  ctx.fillRect(x, top, w, 2.0 * scaleY);
  ctx.fillStyle = "rgba(12,16,24,0.40)";
  ctx.fillRect(x, top + 2.0 * scaleY, w, 1.0 * scaleY);
}
