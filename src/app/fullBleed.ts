import { fitCanvasSize, MAX_CANVAS_PIXELS, STAGE_DPR_CAP } from "../engine/renderer/renderer";
import type { Painting } from "../engine/renderer/painting/kit";
// U9: the recipient letter fills a phone screen without touching the
// sender's composition. The stage canvas keeps the show's aspect and is
// rendered exactly as before; a second canvas behind it continues the
// picture's own top edge upward (sky) and its bottom edge downward (water).
// A painting is not stretched: more of it is painted (engine/renderer/painting).
// The header and the controls may float over those extensions, and over
// the stage's own sky and water, but never over the band that carries text.

export interface TextBand {
  /** fraction of the stage height (0 = top edge) */
  top: number;
  bottom: number;
  /** fraction of the stage width (0 = left edge); absent = the full width */
  left?: number;
  right?: number;
}

export interface StageRect {
  x: number;
  y: number;
  width: number;
  height: number;
  /** The bars cannot coexist with readable artwork: use scrollable flow. */
  scroll?: true;
}

/** Room kept between text and chrome, as a fraction of the stage height:
 *  the camera's largest excursion (7% zoom about the centre, 3% rise) moves
 *  text edges by about 3.5% of the frame. */
export const TEXT_BAND_MARGIN = 0.04;

/** Largest enlargement of a width-bound stage (portrait phone): beyond this
 *  the backing store grows too much for a phone GPU. */
export const MAX_BLEED_ZOOM = 2;

/** Screen space kept on each side of the text when the stage is enlarged:
 *  this fraction of the viewport width, at least BLEED_SIDE_MIN px. */
export const BLEED_SIDE_PAD = 0.05;
export const BLEED_SIDE_MIN = 16;

/** Backing-store budget of an enlarged stage, relative to the pixels the
 *  same stage would have at the screen width. */
export const ENLARGED_PIXEL_BUDGET = 1.5;

/**
 * Pixel budget for an enlarged stage: ENLARGED_PIXEL_BUDGET × the backing
 * pixels the stage would actually get at the screen width (after the DPR cap
 * and the global ceiling), never above the global ceiling itself. On a
 * high-DPR tablet whose unenlarged stage already hits the ceiling, the
 * enlarged stage keeps the same pixel count (lower density, same cost).
 */
export function enlargedPixelBudget(viewW: number, ratio: number, devicePixelRatio: number): number {
  const base = fitCanvasSize(viewW, viewW / ratio, devicePixelRatio, STAGE_DPR_CAP);
  return Math.min(MAX_CANVAS_PIXELS, Math.round(base.width * base.height * ENLARGED_PIXEL_BUDGET));
}
/**
 * Place the stage inside a full-bleed viewport. The stage keeps `ratio`
 * (width / height) and is as large as possible such that
 * - it lies inside the viewport, except that a width-bound stage (a wide
 *   letter on a portrait phone) may be enlarged up to MAX_BLEED_ZOOM, centred
 *   on its text while still covering both screen edges, letting only
 *   text-free outer buildings run off the sides: the text's
 *   horizontal span (+ the camera margin) stays on screen with side padding;
 *   nothing is ever cut at the top or bottom,
 * - the header (top `headerH` px) only overlaps stage rows above the text band,
 * - the controls (bottom `chromeH` px) only overlap stage rows below it.
 * It is centred horizontally and, vertically, centred in the space between
 * header and controls as far as those rules allow. Pure and deterministic.
 */
export function fullBleedLayout(
  viewW: number,
  viewH: number,
  ratio: number,
  headerH: number,
  chromeH: number,
  text: TextBand | null,
  margin = TEXT_BAND_MARGIN,
): StageRect {
  const vw = Math.max(1, viewW);
  const vh = Math.max(1, viewH);
  const r = ratio > 0 && Number.isFinite(ratio) ? ratio : 16 / 9;
  const hh = Math.max(0, headerH);
  const ch = Math.max(0, chromeH);
  // Without a known text band the chrome must not cover the stage at all.
  const tt = text ? Math.max(0, Math.min(1, text.top - margin)) : 0;
  const tb = text ? Math.min(1, Math.max(tt, text.bottom + margin)) : 1;
  const free = vh - hh - ch;
  const scroll = (): StageRect => {
    const height = Math.max(1, Math.floor(Math.min(vw / r, Math.max(vh, 160))));
    const width = Math.max(1, Math.min(Math.floor(vw), Math.round(height * r)));
    return { x: Math.round((vw - width) / 2), y: 0, width, height, scroll: true };
  };
  if (free <= 0) return scroll();
  let h = Math.min(vw / r, vh);
  if (tb > 0) h = Math.min(h, (vh - ch) / tb);
  if (tt < 1) h = Math.min(h, (vh - hh) / (1 - tt));
  if (tb - tt > 0) h = Math.min(h, free / (tb - tt));
  // Do not trade a readable letter for a tiny stage just to keep floating bars.
  if (h < Math.min(120, vw / r)) return scroll();
  let width: number;
  let zoomX: number | undefined;
  if (h * r >= vw - 0.5) {
    // Width-bound (the usual phone case): span the screen exactly, or more
    // when the text is narrower than the frame and there is height to spare.
    width = Math.max(1, Math.floor(vw));
    h = Math.max(1, Math.min(Math.floor(h), Math.floor(width / r)));
    if (text && text.left !== undefined && text.right !== undefined) {
      let hv = vh;
      if (tb > 0) hv = Math.min(hv, (vh - ch) / tb);
      if (tt < 1) hv = Math.min(hv, (vh - hh) / (1 - tt));
      if (tb - tt > 0) hv = Math.min(hv, free / (tb - tt));
      // The text span with the camera margin (the camera zooms about the
      // stage centre, so the margin applies on both sides).
      const L = Math.max(0, text.left - margin);
      const R = Math.min(1, text.right + margin);
      const pad = Math.max(BLEED_SIDE_MIN, vw * BLEED_SIDE_PAD);
      const upper = Math.min(hv * r, vw * MAX_BLEED_ZOOM, R > L ? (vw - 2 * pad) / (R - L) : Infinity);
      // An enlarged stage still covers the screen edge to edge; the text is
      // centred as far as that allows and must keep its side padding.
      const fits = (w: number): boolean => {
        const x = bleedX(vw, w, L, R);
        return x + L * w >= pad - 0.5 && x + R * w <= vw - pad + 0.5;
      };
      let w = Math.floor(upper);
      if (w > width + 1 && !fits(w)) {
        let lo = width, hi = w;
        while (hi - lo > 1) { const mid = Math.floor((lo + hi) / 2); if (fits(mid)) lo = mid; else hi = mid; }
        w = lo;
      }
      if (w > width + 1) {
        h = Math.max(1, Math.floor(w / r));
        width = Math.round(h * r);
        zoomX = bleedX(vw, width, L, R);
      }
    }
  } else {
    h = Math.max(1, Math.floor(h));
    width = Math.max(1, Math.min(Math.floor(vw), Math.round(h * r)));
  }
  const lo = Math.max(0, hh - tt * h);
  const hi = Math.min(vh - h, vh - ch - tb * h);
  const ideal = (hh + (vh - ch) - h) / 2;
  if (hi < lo) return scroll();
  const y = Math.round(Math.min(hi, Math.max(lo, ideal)));
  return { x: zoomX ?? Math.round((vw - width) / 2), y, width, height: h };
}

/** Left edge of an enlarged stage of width `w` (≥ vw): the text span [L, R]
 *  centred on screen, clamped so the stage still covers both screen edges. */
function bleedX(vw: number, w: number, L: number, R: number): number {
  const ideal = vw / 2 - ((L + R) / 2) * w;
  return Math.round(Math.min(0, Math.max(vw - w, ideal)));
}

/** Sample strip resolution: the edge of the stage is averaged down to this
 *  many columns (rows for the sides) before it is stretched outward, so a
 *  star or a lit window on the edge never smears into a streak. */
const SAMPLES = 24;

interface Strip {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
}

function strip(w: number, h: number): Strip {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  return { canvas, ctx };
}

/** Deterministic star field for the extended sky (seeded, never animated). */
function stars(seed: number, count: number): { x: number; y: number; a: number; big: boolean }[] {
  let a = (seed * 2654435761 + 0x9e3779b9) >>> 0;
  const rnd = (): number => {
    a = (Math.imul(a ^ (a >>> 15), 2246822519) ^ (a >>> 13)) >>> 0;
    return a / 4294967296;
  };
  return Array.from({ length: count }, () => ({ x: rnd(), y: rnd(), a: 0.14 + rnd() * 0.8, big: rnd() < 0.09 }));
}

export interface BleedSky {
  seed: number;
  /** stars per unit of stage sky area (the theme's own density) */
  starCount: number;
  starAlpha: number;
}

/** Pixels of the extension when it is a painting: no more than its picture has. */
const PAGE_PIXELS = 4.3e6;
/** How long the painted extension takes to replace the stretched edges, ms. */
const FADE_MS = 500;

/**
 * Paints the extension canvas from the live stage. Called after each stage
 * render; the work is a handful of tiny down-samples and large stretched
 * blits — no pixel read-back, no per-pixel loops.
 */
export class StageBleed {
  private top = strip(SAMPLES, 1);
  private bottom = strip(SAMPLES, 1);
  private left = strip(1, SAMPLES);
  private right = strip(1, SAMPLES);
  private topAvg = strip(1, 1);
  private bottomAvg = strip(1, 1);
  /** half-size intermediate so the edge average is a real box filter */
  private mid = strip(SAMPLES * 8, 8);
  private rect: StageRect | null = null;
  private field: ReturnType<typeof stars> = [];
  private viewW = 1;
  private viewH = 1;
  /** The stretched edges, while a painted extension fades in over them. */
  private old: { canvas: HTMLCanvasElement; since: number } | null = null;
  private stretched = false;

  /** `painting`: the show on stage, if it is one of the painted themes. */
  constructor(private canvas: HTMLCanvasElement, private sky: BleedSky, private painting: () => Painting | null = () => null) {
    this.field = stars(sky.seed, 160);
  }

  /** Set the bleed canvas size (CSS px of the viewport) and the stage rect. */
  layout(viewW: number, viewH: number, rect: StageRect | null): void {
    this.viewW = Math.max(1, Math.round(viewW));
    this.viewH = Math.max(1, Math.round(viewH));
    if (!rect) this.size(this.viewW, this.viewH);
    this.rect = rect;
  }

  private size(w: number, h: number): void {
    if (this.canvas.width !== w) this.canvas.width = w;
    if (this.canvas.height !== h) this.canvas.height = h;
  }

  /** The painting goes on beyond the stage, as sharp as on it. False: there
   *  is none, or that part of it is still being painted. */
  private paintOn(stage: HTMLCanvasElement, r: StageRect): boolean {
    const painting = this.painting();
    if (!painting) return false;
    const { canvas, viewW, viewH } = this, k = Math.min(stage.width / r.width, Math.sqrt(PAGE_PIXELS / (viewW * viewH)));
    const page = { width: Math.round(viewW * k), height: Math.round(viewH * k), x: r.x * k, y: r.y * k, w: r.width * k, h: r.height * k };
    if (!painting.reaches(page)) return false;
    if (this.stretched && canvas.width === viewW && canvas.height === viewH) {
      const old = document.createElement("canvas");
      old.width = viewW;
      old.height = viewH;
      old.getContext("2d")?.drawImage(canvas, 0, 0);
      this.old = { canvas: old, since: performance.now() };
    }
    this.stretched = false;
    // For checks and debugging.
    canvas.dataset.edges = "painted";
    this.size(page.width, page.height);
    const ctx = canvas.getContext("2d")!;
    painting.surround(ctx, page);
    // The sky deepens upward, behind the header's words.
    if (page.y > 0) {
      const g = ctx.createLinearGradient(0, 0, 0, page.y * 0.8);
      g.addColorStop(0, `rgba(5,8,15,${Math.min(0.5, 0.5 * page.y / (page.h * 0.5))})`);
      g.addColorStop(1, "rgba(5,8,15,0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, page.width, page.y * 0.8);
    }
    if (this.old) {
      const left = 1 - (performance.now() - this.old.since) / FADE_MS;
      if (left <= 0 || this.old.canvas.width !== viewW || this.old.canvas.height !== viewH) this.old = null;
      else {
        ctx.globalAlpha = left;
        ctx.drawImage(this.old.canvas, 0, 0, page.width, page.height);
        ctx.globalAlpha = 1;
        // A show that stands still renders no frame to go on with.
        requestAnimationFrame(() => { if (this.old) this.paint(stage); });
      }
    }
    return true;
  }

  private sample(stage: HTMLCanvasElement, into: Strip, sx: number, sy: number, sw: number, sh: number): void {
    const horizontal = into.canvas.width > 1;
    // Two steps: edge band → SAMPLES·8 × 8 → SAMPLES × 1 (or the transposed
    // shape for the sides), each a ≤ 8× reduction the browser filters well.
    const mw = horizontal ? SAMPLES * 8 : 8;
    const mh = horizontal ? 8 : SAMPLES * 8;
    if (this.mid.canvas.width !== mw || this.mid.canvas.height !== mh) {
      this.mid.canvas.width = mw;
      this.mid.canvas.height = mh;
      this.mid.ctx.imageSmoothingEnabled = true;
      this.mid.ctx.imageSmoothingQuality = "high";
    }
    this.mid.ctx.clearRect(0, 0, mw, mh);
    this.mid.ctx.drawImage(stage, sx, sy, sw, sh, 0, 0, mw, mh);
    into.ctx.clearRect(0, 0, into.canvas.width, into.canvas.height);
    into.ctx.drawImage(this.mid.canvas, 0, 0, mw, mh, 0, 0, into.canvas.width, into.canvas.height);
  }

  paint(stage: HTMLCanvasElement): void {
    const r = this.rect;
    const ctx = this.canvas.getContext("2d");
    if (!ctx) return;
    if (r && stage.width && stage.height && this.paintOn(stage, r)) return;
    // Stretched edges are smooth colour; a 1× backing store is plenty.
    this.size(this.viewW, this.viewH);
    this.old = null;
    this.stretched = !!r;
    this.canvas.dataset.edges = r ? "stretched" : "";
    const W = this.canvas.width;
    const H = this.canvas.height;
    ctx.clearRect(0, 0, W, H);
    if (!r || !stage.width || !stage.height) return;
    const SW = stage.width;
    const SH = stage.height;
    // Edge bands: 1.5% of the stage, at least two device pixels.
    const bandY = Math.max(2, Math.round(SH * 0.015));
    const bandX = Math.max(2, Math.round(SW * 0.015));
    this.sample(stage, this.top, 0, 0, SW, bandY);
    this.sample(stage, this.bottom, 0, SH - bandY, SW, bandY);
    this.sample(stage, this.left, 0, 0, bandX, SH);
    this.sample(stage, this.right, SW - bandX, 0, bandX, SH);
    for (const [from, to] of [[this.top, this.topAvg], [this.bottom, this.bottomAvg]] as const) {
      to.ctx.clearRect(0, 0, 1, 1);
      to.ctx.drawImage(from.canvas, 0, 0, SAMPLES, 1, 0, 0, 1, 1);
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    const x0 = r.x;
    const x1 = r.x + r.width;
    const y0 = r.y;
    const y1 = r.y + r.height;
    // Sides first (full height of the stage), then corners, then top/bottom.
    if (x0 > 0) ctx.drawImage(this.left.canvas, 0, 0, 1, SAMPLES, 0, y0, x0 + 1, r.height);
    if (x1 < W) ctx.drawImage(this.right.canvas, 0, 0, 1, SAMPLES, x1 - 1, y0, W - x1 + 1, r.height);
    // Top and bottom: the edge colours right at the seam, melting within a
    // short distance into one averaged colour, so that a star, a reflection
    // or a lamp on the edge row never becomes a streak across the screen.
    const blend = Math.max(32, r.height * 0.25);
    if (y0 > 0) this.extend(ctx, this.top, this.topAvg, x0, r.width, y0, 0, -1, blend);
    if (y1 < H) this.extend(ctx, this.bottom, this.bottomAvg, x0, r.width, y1, H - y1, 1, blend);
    // The sky deepens upward, the water darkens toward the viewer, the sides
    // fall into shadow: the seam stays exact, the far edges recede.
    if (y0 > 0) {
      const g = ctx.createLinearGradient(0, y0, 0, 0);
      g.addColorStop(0, "rgba(0,0,0,0)");
      g.addColorStop(1, `rgba(0,0,0,${Math.min(0.42, 0.42 * y0 / Math.max(1, r.height * 0.5))})`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, y0);
      this.paintStars(ctx, r, y0);
    }
    if (y1 < H) {
      const g = ctx.createLinearGradient(0, y1, 0, H);
      g.addColorStop(0, "rgba(0,0,0,0)");
      g.addColorStop(1, `rgba(0,0,0,${Math.min(0.38, 0.38 * (H - y1) / Math.max(1, r.height * 0.5))})`);
      ctx.fillStyle = g;
      ctx.fillRect(0, y1, W, H - y1);
    }
    if (x0 > 0) {
      const g = ctx.createLinearGradient(x0, 0, 0, 0);
      g.addColorStop(0, "rgba(0,0,0,0)");
      g.addColorStop(1, "rgba(0,0,0,0.45)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, x0, H);
    }
    if (x1 < W) {
      const g = ctx.createLinearGradient(x1, 0, W, 0);
      g.addColorStop(0, "rgba(0,0,0,0)");
      g.addColorStop(1, "rgba(0,0,0,0.45)");
      ctx.fillStyle = g;
      ctx.fillRect(x1, 0, W - x1, H);
    }
    // Mask all extensions (including rounded blits and stars) to the exterior,
    // but for one pixel under the stage's rim: this 1× canvas is scaled up on
    // dense screens, and a bare rim would darken the seam into a line.
    ctx.clearRect(x0 + 1, y0 + 1, r.width - 2, r.height - 2);
  }

  /** Fill the band between the seam at `seamY` and the screen edge. For
   *  the top, `dir` is −1 and the band is [0, seamY); for the bottom, +1 and
   *  [seamY, seamY + extent). */
  private extend(ctx: CanvasRenderingContext2D, edge: Strip, avg: Strip, x0: number, width: number,
    seamY: number, extent: number, dir: -1 | 1, blend: number): void {
    const W = this.canvas.width;
    const y = dir < 0 ? 0 : seamY;
    const h = dir < 0 ? seamY : extent;
    ctx.drawImage(avg.canvas, 0, 0, 1, 1, 0, y, W, h);
    const reach = Math.min(h, blend);
    const steps = 16;
    // Whole rows, each drawn once: a row two steps share would be a stripe.
    // The first step reaches one row under the stage.
    for (let i = 0, near = -1; i < steps; i++) {
      const far = Math.round((reach * (i + 1)) / steps);
      ctx.globalAlpha = 1 - i / steps;
      if (far > near) ctx.drawImage(edge.canvas, 0, 0, SAMPLES, 1, x0, dir < 0 ? seamY - far : seamY + near, width, far - near);
      near = Math.max(near, far);
    }
    ctx.globalAlpha = 1;
  }

  /** Stars in the extended sky at the stage's own density, fading out near
   *  the seam so they never meet the picture's top row. */
  private paintStars(ctx: CanvasRenderingContext2D, r: StageRect, y0: number): void {
    const { starCount, starAlpha } = this.sky;
    if (starCount <= 0 || starAlpha <= 0 || y0 < 12) return;
    // The stage scatters starCount stars over its top ~55% (0.7 × the sky).
    const density = starCount / Math.max(1, r.width * r.height * 0.55);
    const area = this.canvas.width * y0;
    const n = Math.min(this.field.length, Math.round(density * area));
    ctx.fillStyle = "#dfe8ff";
    for (let i = 0; i < n; i++) {
      const s = this.field[i]!;
      const y = s.y * y0;
      const fade = Math.min(1, (y0 - y) / Math.max(8, y0 * 0.3));
      if (fade <= 0) continue;
      ctx.globalAlpha = starAlpha * s.a * fade;
      const size = Math.max(0.6, r.height * (s.big ? 0.0022 : 0.0011));
      ctx.fillRect(s.x * this.canvas.width, y, size, size);
    }
    ctx.globalAlpha = 1;
  }
}
