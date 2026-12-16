import type { HarborRoof } from "../city/harborArchitecture";

/** Cached port silhouette, entirely inside the old decorative plot and
 * above its window grid. The same structure image supplies the reflection. */
export function paintHarborRoof(ctx: CanvasRenderingContext2D, x: number, top: number, w: number, scaleY: number,
  roof: HarborRoof, wallTop: string, wallBottom: string): void {
  const rise = roof.rise * scaleY;
  if (rise <= 0 || w <= 0) return;
  const y = top - rise;
  const grad = ctx.createLinearGradient(x, y, x, top);
  grad.addColorStop(0, wallTop);
  grad.addColorStop(1, wallBottom);
  ctx.fillStyle = grad;
  if (roof.kind === "warehouse") {
    const bay = w / roof.bays;
    ctx.beginPath();
    ctx.moveTo(x, top);
    for (let i = 0; i < roof.bays; i++) {
      ctx.lineTo(x + (i + 0.74) * bay, y);
      ctx.lineTo(x + (i + 1) * bay, top);
    }
    ctx.closePath();
    ctx.fill();
    // A steep, slightly lighter clerestory on the short face of each bay.
    ctx.fillStyle = "rgba(141,184,197,0.25)";
    for (let i = 0; i < roof.bays; i++) {
      ctx.beginPath();
      ctx.moveTo(x + (i + 0.74) * bay, y);
      ctx.lineTo(x + (i + 0.96) * bay, top - rise * 0.15);
      ctx.lineTo(x + (i + 0.74) * bay, top - rise * 0.15);
      ctx.closePath();
      ctx.fill();
    }
    return;
  }
  const cx = x + w * 0.5;
  const gallery = y + rise * 0.30;
  // Tapered masonry shaft, raised gallery, glazed lantern and conical cap.
  ctx.beginPath();
  ctx.moveTo(cx - w * 0.27, top);
  ctx.lineTo(cx - w * 0.15, gallery);
  ctx.lineTo(cx + w * 0.15, gallery);
  ctx.lineTo(cx + w * 0.27, top);
  ctx.closePath();
  ctx.fill();
  if (roof.striped) {
    // Follow the taper of the masonry, leaving the gallery clear.
    ctx.save();
    ctx.clip();
    for (let i = 0; i < 6; i++) {
      const bandY = gallery + (top - gallery) * i / 6;
      ctx.fillStyle = i % 2 ? "rgba(192,200,186,0.32)" : "rgba(158,52,34,0.52)";
      ctx.fillRect(x, bandY, w, (top - gallery) / 6);
      if (i % 2) {
        ctx.fillStyle = "rgba(255,210,135,0.68)";
        ctx.fillRect(cx - w * 0.024, bandY + rise * 0.035, w * 0.048, rise * 0.036);
      }
    }
    ctx.restore();
  }
  ctx.fillStyle = "rgba(158,174,170,0.27)";
  ctx.beginPath();
  ctx.moveTo(cx - w * 0.27, top);
  ctx.lineTo(cx - w * 0.15, gallery);
  ctx.lineTo(cx - w * 0.07, gallery);
  ctx.lineTo(cx - w * 0.12, top);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = wallBottom;
  ctx.fillRect(cx - w * 0.24, gallery, w * 0.48, rise * 0.065);
  ctx.fillRect(cx - w * 0.17, y + rise * 0.14, w * 0.34, rise * 0.16);
  // Steady warm glass; no rotating beam or bright moving effect.
  ctx.fillStyle = "rgba(246,200,121,0.78)";
  ctx.fillRect(cx - w * 0.13, y + rise * 0.17, w * 0.26, rise * 0.10);
  ctx.fillStyle = wallBottom;
  ctx.fillRect(cx - w * 0.015, y + rise * 0.14, w * 0.03, rise * 0.16);
  ctx.beginPath();
  ctx.moveTo(cx - w * 0.23, y + rise * 0.14);
  ctx.lineTo(cx, y);
  ctx.lineTo(cx + w * 0.23, y + rise * 0.14);
  ctx.closePath();
  ctx.fill();
}

/** Metallic terminal eaves, within the existing five-unit top margin. */
export function paintHarborCornice(ctx: CanvasRenderingContext2D, x: number, top: number, w: number, scaleY: number): void {
  ctx.fillStyle = "rgba(156,190,197,0.45)";
  ctx.fillRect(x, top, w, 1.3 * scaleY);
  ctx.fillStyle = "rgba(3,12,20,0.52)";
  ctx.fillRect(x, top + 1.3 * scaleY, w, 1.8 * scaleY);
}

/** Near-side dock furniture lives entirely on the already opaque quay.
 * No new silhouette may obscure a letter, the water, or its reflection. */
export function paintHarborQuay(ctx: CanvasRenderingContext2D, W: number, H: number, shoreTop: number, ext: number): void {
  const depth = H - shoreTop;
  if (depth <= 0 || W <= 0) return;
  const band = Math.min(H * 0.034, depth * 0.75);
  const y = shoreTop + Math.min(H * 0.006, depth * 0.10);
  ctx.fillStyle = "rgba(83,112,115,0.18)";
  ctx.fillRect(-ext, y, W + ext * 2, band);
  const seam = Math.min(band * 0.09, H * 0.0016);
  ctx.fillStyle = "rgba(4,16,21,0.48)";
  for (const f of [0.35, 0.72]) ctx.fillRect(-ext, y + band * f, W + ext * 2, seam);
  const bw = Math.min(H * 0.018, W * 0.05);
  const bh = band * 0.52;
  for (const cx of [W * 0.12, W * 0.88]) {
    ctx.fillStyle = "rgba(4,13,20,0.86)";
    ctx.fillRect(cx - bw * 0.6, y + band * 0.79, bw * 1.2, band * 0.13);
    ctx.fillRect(cx - bw * 0.29, y + band * 0.27, bw * 0.58, bh);
    ctx.fillRect(cx - bw * 0.5, y + band * 0.25, bw, band * 0.14);
    ctx.fillStyle = "rgba(158,173,163,0.25)";
    ctx.fillRect(cx - bw * 0.45, y + band * 0.25, bw * 0.9, seam);
  }
}
