// Painterly repaint, shared by Painted Night and Starry Night: makes the
// city part of the painting instead of flat shapes laid over it.
//
// The city is first drawn as usual; then it is painted over with brush
// dabs whose colours are SAMPLED from what is already there (with a small
// jitter), so composition, value and hue survive while the flat fills,
// straight gradients and ruler-straight silhouettes turn into strokes:
//
//  * body dabs stay on the bodies ("source-atop");
//  * edge dabs straddle the silhouette, breaking the ruler-straight line;
//  * Starry Night adds a broken dark contour, as Van Gogh outlined his
//    houses.
//
// Runs once per cached layer build (never per frame). The lit windows are
// drawn later, on top, so the message keeps its crisp light.

import { mulberry32 } from "../city/city";
import { brushStroke } from "./brush";
import { createCanvas } from "./canvasFactory";

export type PainterlyStyle = "painted" | "starry";

interface Options {
  /** Only repaint pixels above this y (e.g. the horizon). */
  bottom?: number;
  /** Only repaint pixels below this y. */
  top?: number;
  /** Body dabs per 1000 px² of opaque area (default 1). */
  density?: number;
  /** Repaint edges (silhouettes) as well as bodies (default true). */
  edges?: boolean;
  /** Minimum alpha treated as "body" (default 200). */
  solid?: number;
  /** Backing pixels per layer unit (default 1): a supersampled layer is
   *  drawn under scale(k, k), but pixel reads ignore the transform. */
  pixelScale?: number;
}

/** Repaint the opaque parts of `ctx` (a W×H layer) as brushwork. */
export function repaintAsBrushwork(ctx: any, W: number, H: number, seed: number, style: PainterlyStyle, opts: Options = {}): void {
  if (typeof ctx.getImageData !== "function" || typeof ctx.globalCompositeOperation !== "string") return;
  const top = Math.max(0, Math.floor(opts.top ?? 0));
  const bottom = Math.min(H, Math.ceil(opts.bottom ?? H));
  if (bottom - top < 2 || W < 2) return;
  const rand = mulberry32(`${seed}|painterly|${style}|${top}|${bottom}`);
  const unit = Math.max(1, H / 720);
  const solid = opts.solid ?? 200;
  // Pixel reads address backing pixels whatever the transform: sample a
  // k× layer at k× coordinates while strokes stay in layer units.
  const ps = opts.pixelScale && opts.pixelScale > 0 ? opts.pixelScale : 1;
  const Wp = Math.max(1, Math.round(W * ps));
  const topP = Math.floor(top * ps);
  const rowsP = Math.max(1, Math.min(Math.round(H * ps), Math.ceil(bottom * ps)) - topP);
  const data: Uint8ClampedArray = ctx.getImageData(0, topP, Wp, rowsP).data;
  const rows = bottom - top;
  const at = (x: number, y: number) => ((Math.min(rowsP - 1, Math.max(0, Math.floor(y * ps) - topP)) * Wp) + Math.min(Wp - 1, Math.max(0, Math.floor(x * ps)))) * 4;
  // Colours come from a softened copy (the mean over about one stroke), so
  // a stroke carries the local colour of the wall rather than whichever
  // pane or mullion pixel it happened to land on: clean paint, not mud.
  const k = Math.max(2, Math.round(3 * unit));
  const sw = Math.max(1, Math.ceil(W / k)), sh = Math.max(1, Math.ceil(rows / k));
  let soft: Uint8ClampedArray = data, softAt = at;
  let sc: any = null;
  try { sc = createCanvas(sw, sh).getContext("2d"); } catch { sc = null; } // no canvas factory: sample unsoftened
  if (sc && typeof sc.getImageData === "function" && typeof (ctx as any).canvas !== "undefined") {
    sc.imageSmoothingEnabled = true;
    sc.drawImage(ctx.canvas, 0, topP, Wp, rowsP, 0, 0, sw, sh);
    soft = sc.getImageData(0, 0, sw, sh).data;
    softAt = (x: number, y: number) => ((Math.min(sh - 1, Math.max(0, Math.floor((y - top) / k))) * sw) + Math.min(sw - 1, Math.max(0, Math.floor(x / k)))) * 4;
  }
  const jitter = style === "starry" ? 14 : 10;
  const paint = (x: number, y: number, len: number, wid: number, angle: number, alpha: number) => {
    const i = softAt(x, y);
    const a = soft[i + 3]! / 255;
    if (a <= 0.05) return;
    // un-premultiplied by the canvas already; a little hue play, as a painter mixes
    const j = (rand() - 0.5) * jitter * 2, warm = (rand() - 0.5) * jitter;
    brushStroke(ctx, x, y, len, wid, angle, soft[i]! + j + warm, soft[i + 1]! + j, soft[i + 2]! + j - warm, alpha);
  };
  // opaque area, for a resolution-independent dab count
  let opaque = 0;
  for (let i = 3; i < data.length; i += 16) if (data[i]! >= solid) opaque++;
  opaque = opaque * 4 / (ps * ps);
  if (!opaque) return;

  ctx.save();
  ctx.lineCap = "round";
  // 1. bodies: dabs in the layer's own colours, kept on the bodies
  ctx.globalCompositeOperation = "source-atop";
  const len0 = style === "starry" ? 8 : 7, wid0 = style === "starry" ? 3 : 2.8;
  const count = Math.round(opaque * (opts.density ?? 1) / (len0 * wid0 * unit * unit * 0.9));
  for (let n = 0, tries = 0; n < count && tries < count * 3; tries++) {
    const x = rand() * W, y = top + rand() * rows;
    if (data[at(x, y) + 3]! < solid) continue;
    n++;
    // Van Gogh laid walls in short vertical and horizontal strokes; the
    // oil painting is looser, in every direction.
    // The oil painting lays its stucco in short, mostly horizontal dabs.
    const angle = style === "starry"
      ? (rand() < 0.55 ? Math.PI / 2 : 0) + (rand() - 0.5) * 0.35
      : (rand() < 0.7 ? 0 : Math.PI / 2) + (rand() - 0.5) * 0.5;
    const len = style === "starry" ? len0 + rand() * len0 : len0 * 0.7 + rand() * len0 * 0.6;
    paint(x, y, len * unit, (wid0 + rand() * 1.4) * unit, angle, style === "starry" ? 0.6 + rand() * 0.3 : 0.5 + rand() * 0.3);
  }
  ctx.globalCompositeOperation = "source-over";
  if (opts.edges === false) { ctx.restore(); return; }

  // 2. silhouettes: walk the skyline and the vertical edges
  const edges: [number, number, number][] = []; // x, y, edge direction (angle)
  const stepX = Math.max(2, Math.round(2.5 * unit));
  for (let x = 0; x < W; x += stepX) {
    for (let y = top + 1; y < bottom; y++) {
      if (data[at(x, y) + 3]! >= solid && data[at(x, y - 1) + 3]! < solid) { edges.push([x, y, 0]); }
    }
  }
  const stepY = Math.max(2, Math.round(3 * unit));
  for (let y = top; y < bottom; y += stepY) {
    for (let x = 1; x < W; x++) {
      const a = data[at(x, y) + 3]! >= solid, b = data[at(x - 1, y) + 3]! >= solid;
      if (a !== b) edges.push([a ? x : x - 1, y, Math.PI / 2]);
    }
  }
  for (const [x, y, angle] of edges) {
    // sample just inside the body, paint across the edge
    const inX = angle ? (data[at(x + 2, y) + 3]! >= solid ? x + 2 : x - 2) : x;
    const inY = angle ? y : y + 2;
    const i = at(inX, inY), j = (rand() - 0.5) * jitter;
    brushStroke(ctx, x + (rand() - 0.5) * unit, y + (rand() - 0.5) * unit, (5 + rand() * 6) * unit, (1.8 + rand() * 1.4) * unit,
      angle + (rand() - 0.5) * 0.5, data[i]! + j, data[i + 1]! + j, data[i + 2]! + j, 0.75 + rand() * 0.2);
  }
  if (style === "starry") {
    // a broken dark contour, laid on most (not all) of the outline
    for (const [x, y, angle] of edges) {
      if (rand() < 0.3) continue;
      brushStroke(ctx, x, y, (4 + rand() * 5) * unit, (1.1 + rand() * 0.9) * unit, angle + (rand() - 0.5) * 0.25,
        10, 16, 44, 0.45 + rand() * 0.3);
    }
  }
  ctx.restore();
}

/** Repaint a band of an opaque layer (the static sky/skyline cache): every
 *  pixel is "body", so only the sampled dabs apply. Used to turn the flat
 *  distant skyline into strokes without redrawing the sky. */
export function repaintBand(ctx: any, W: number, H: number, seed: number, style: PainterlyStyle, top: number, bottom: number, density = 0.6): void {
  repaintAsBrushwork(ctx, W, H, seed, style, { top, bottom, density, edges: false, solid: 1 });
}
