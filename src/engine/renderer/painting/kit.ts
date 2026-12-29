// The painted themes as paintings: bakes the picture (off the main thread
// where it can) and lays the show's light over it.
//
// Lazily loaded by ./support. The picture is one flat canvas under one
// camera move: a painting has no parallax.
import type { City } from "../../city/city";
import type { CanvasLike } from "../canvasFactory";
import type { LayerTransform } from "../camera";
import { Light, type LightFrame, type Page } from "./light";
import type { Painted, View } from "./scene";
import type { PlaybackUnit } from "../../engine";
import type { GlyphSnapshot } from "../../glyph/glyph";
import { letterGrids, type Box } from "./letters";
import { toCanvas } from "./sheet";
import { practise } from "./script";
import { lensFor, pictureSize, planTown, type Lens, type Town } from "./town";

/** The first, smaller picture lets the show begin; the full one follows. */
const FIRST_PIXELS = 0.9e6, MOST_PIXELS = 4.3e6;

/** `view`: what is painted, when it lies around the stage. */
interface Baked { canvas: CanvasLike; scale: number; painted: Omit<Painted, "data">; view?: View }

/** A page that shows more than the stage: its size, and where on it the stage
 *  is, in pixels of the canvas to draw on. */
export interface PageBox { width: number; height: number; x: number; y: number; w: number; h: number }

export interface Painting {
  /** true once there is a picture to show, false if there will be none */
  readonly ready: Promise<boolean>;
  /** a picture is there: the old layers need not be built */
  readonly shown: boolean;
  /** where the houses carry writing during the show, as shares of the stage */
  readonly writing: Box | null;
  /** true once the picture is as sharp as the stage */
  full(): Promise<boolean>;
  resize(width: number, height: number): void;
  /** `t`: the camera, about (W / 2, horizon). False: nothing was drawn. */
  draw(ctx: CanvasRenderingContext2D, width: number, height: number, horizon: number, t: LayerTransform, f: LightFrame): boolean;
  /** Can the last frame be continued over this page? If not yet, what it
   *  takes is painted in the background, and `repaint` tells when it is done. */
  reaches(page: PageBox): boolean;
  /** Continue the last frame over the page, all around the stage. */
  surround(ctx: CanvasRenderingContext2D, page: PageBox): void;
  destroy(): void;
}

/** Pictures already painted on this page: an edit that leaves the town as it
 *  was, a replay or an export finds its picture here. */
const gallery = new Map<string, Baked>();
function keep(key: string, b: Baked): void {
  gallery.delete(key);
  gallery.set(key, b);
  for (const k of gallery.keys()) { if (gallery.size <= 3) break; gallery.delete(k); }
}

async function paintHere(theme: string, town: Town, scale: number): Promise<Painted> {
  return (await import("./picture")).paintPicture(theme, town, scale);
}

/** The show to paint, as the engine has loaded it. */
export interface Subject { city: City; units: readonly PlaybackUnit[]; theme: string; glyph: (g: string) => GlyphSnapshot | undefined }

export function createPainting({ city, units, theme, glyph }: Subject, waterBand: number, width: number, height: number, repaint: () => void): Painting {
  const aspect = width / height, lens: Lens = lensFor(city, aspect, waterBand), town = planTown(city, lens, aspect, units), [PW, PH] = pictureSize(aspect);
  const { grids, box } = letterGrids(city, lens, town, units);
  // The town says all there is to say about its picture.
  const name = `${theme}|${JSON.stringify(town)}`;
  let baked: Baked | null = null, light: Light | null = null, gone = false, worker: Worker | null = null, target = 0, painting: Promise<boolean> = Promise.resolve(false);
  let around: Baked | null = null, wanted: { view: View; scale: number } | null = null;
  let last: { W: number; H: number; horizon: number; t: LayerTransform; f: LightFrame } | null = null;
  const fit = (w: number, most: number) => Math.min(w / PW, Math.sqrt(most / (PW * PH)));
  const key = (scale: number, view?: View) => `${view ? Object.values(view).map(Math.round).join() : ""}|${scale.toFixed(3)}|${name}`;

  const paint = (scale: number, view?: View): Promise<Painted> => {
    if (typeof Worker === "undefined") return paintHere(theme, town, scale);
    return new Promise<Painted>((done, fail) => {
      worker ??= new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
      worker.onmessage = (e: MessageEvent<Painted>) => done(e.data);
      worker.onerror = (e) => { e.preventDefault(); fail(new Error("the painter's worker failed")); };
      worker.postMessage({ theme, town, scale, view });
    }).catch((e: unknown) => {
      worker?.terminate();
      worker = null;
      // What lies around the stage is not worth holding up the page for.
      if (gone || view) throw e;
      return paintHere(theme, town, scale);
    });
  };
  const show = (b: Baked) => {
    if (gone) return;
    if (b.view) { around = b; light?.around(b.painted.scene); return; }
    if (baked && baked.scale >= b.scale) return;
    baked = b;
    light = new Light(theme, city, town, lens, { units, glyph, grids }, b.painted, b.scale);
    if (around) light.around(around.painted.scene);
  };
  const bake = async (scale: number, view?: View): Promise<boolean> => {
    if (gone) return false;
    let b = gallery.get(key(scale, view));
    if (!b) {
      const { data, ...painted } = await paint(scale, view);
      if (gone) return false;
      b = { canvas: toCanvas(data, painted.w, painted.h), scale, painted, ...view && { view } };
    }
    keep(key(scale, view), b);
    show(b);
    if (!gone) repaint();
    return true;
  };
  /** Work towards the size the stage has now, one picture at a time. */
  const work = (): Promise<boolean> => painting = painting.then(async () => {
    const goal = target;
    if (gone || (baked && baked.scale * 1.12 >= goal)) return !!baked;
    return bake(goal);
  }).catch(() => !!baked);

  /** The page in picture units, and what of it the stage covers, as the
   *  camera of the last frame sees them. */
  const seen = (p: PageBox, l: NonNullable<typeof last>, still = false): Page => {
    const { W, H, horizon } = l, t = still ? { s: 1, tx: 0, ty: 0 } : l.t;
    const X = (x: number) => (((x - p.x) * W / p.w - W / 2 - t.tx) / t.s + W / 2) * PW / W, Y = (y: number) => (((y - p.y) * H / p.h - horizon - t.ty) / t.s + horizon) * PH / H;
    return { view: { left: X(0), right: X(p.width), top: Y(0), bottom: Y(p.height) }, bare: { left: X(p.x), right: X(p.x + p.w), top: Y(p.y), bottom: Y(p.y + p.h) } };
  };
  /** The picture is laid on the same ground every time, or the last frame
   *  would show in the rounding of its pixels. */
  const ground = (ctx: CanvasRenderingContext2D, w: number, h: number) => {
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
    ctx.fillStyle = "#10162a";
    ctx.fillRect(0, 0, w, h);
  };
  const look = (ctx: CanvasRenderingContext2D, { W, H, horizon, t }: NonNullable<typeof last>) => {
    ctx.translate(W / 2 + t.tx, horizon + t.ty);
    ctx.scale(t.s, t.s);
    ctx.translate(-W / 2, -horizon);
    ctx.scale(W / PW, H / PH);
  };
  const hang = (ctx: CanvasRenderingContext2D, { canvas, scale, painted }: Baked) => {
    const mx = PW * (painted.w / scale / PW - 1) / 2, my = PH * (painted.h / scale / PH - 1) / 2;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "medium";
    ctx.drawImage(canvas as HTMLCanvasElement, -mx, -my, PW + 2 * mx, PH + 2 * my);
  };

  target = fit(width, MOST_PIXELS);
  // A picture painted at this size before is shown at once.
  const first = gallery.has(key(target)) ? target : Math.min(target, fit(width, FIRST_PIXELS));
  // A show that is taken down keeps nobody waiting for its picture.
  let leave = () => {};
  const left = new Promise<boolean>((r) => { leave = () => r(false); });
  // While the worker paints, this thread works out how the letters are written:
  // the first words before the show begins, the others behind it.
  const pens = practise(units.slice(0, 1), glyph, () => !gone).catch(() => {});
  void pens.then(() => practise(units.slice(1), glyph, () => !gone)).catch(() => {});
  const ready = Promise.race([Promise.all([bake(first), pens]).then(([ok]) => ok, () => false), left]);
  painting = ready;
  void ready.then((ok) => { if (ok && first < target) void work(); });

  return {
    ready,
    writing: box && { left: box.left / PW, right: box.right / PW, top: box.top / PH, bottom: box.bottom / PH },
    get shown() { return !!baked; },
    full: async () => { if (!await ready) return false; await Promise.race([work(), left]); return !!baked; },
    resize(w, h) {
      if (Math.abs(w / h / aspect - 1) > 0.02) return;
      const goal = fit(w, MOST_PIXELS);
      if (goal <= target * 1.12) { target = Math.max(target, goal); return; }
      target = goal;
      void ready.then((ok) => { if (ok) void work(); });
    },
    draw(ctx, W, H, horizon, t, f) {
      if (!baked || !light) return false;
      last = { W, H, horizon, t, f };
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ground(ctx, W, H);
      look(ctx, last);
      hang(ctx, baked);
      // The strokes are painted at the size they are laid at.
      ctx.imageSmoothingQuality = "low";
      light.draw(ctx, f);
      ctx.restore();
      return true;
    },
    reaches(page) {
      if (!last || !baked) return false;
      const { view: v } = seen(page, last, true);
      // Room for the camera, and for a browser that folds its bars away.
      const px = PW * 0.04, py = Math.max(PH * 0.05, (v.bottom - v.top) * 0.1);
      const view = { left: v.left - px, top: v.top - py, right: v.right + px, bottom: v.bottom + py };
      const scale = Math.min(page.w / PW, Math.sqrt(MOST_PIXELS / ((view.right - view.left) * (view.bottom - view.top))));
      const does = (a: { view?: View; scale: number } | null) => !!a?.view && a.view.left <= v.left && a.view.top <= v.top && a.view.right >= v.right && a.view.bottom >= v.bottom;
      if (!(does(wanted) && wanted!.scale * 1.25 >= scale)) {
        const ask = wanted = { view, scale }, there = gallery.get(key(scale, view));
        if (there) show(there);
        else void ready.then((ok) => { if (ok) painting = painting.then(() => wanted === ask && bake(scale, view)).then(() => !!baked, () => !!baked); });
      }
      return does(around);
    },
    surround(ctx, p) {
      if (!last || !baked || !light || !around?.view) return;
      const x = Math.ceil(p.x) + 2, y = Math.ceil(p.y) + 2, w = Math.floor(p.x + p.w) - 2 - x, h = Math.floor(p.y + p.h) - 2 - y, v = around.view;
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      // All but the stage; a little goes under its rim.
      ctx.beginPath();
      ctx.rect(0, 0, p.width, p.height);
      if (w > 0 && h > 0) ctx.rect(x, y, w, h);
      ctx.clip("evenodd");
      ground(ctx, p.width, p.height);
      ctx.translate(p.x, p.y);
      ctx.scale(p.w / last.W, p.h / last.H);
      look(ctx, last);
      hang(ctx, baked);
      ctx.drawImage(around.canvas as HTMLCanvasElement, v.left, v.top, around.painted.w / around.scale, around.painted.h / around.scale);
      ctx.imageSmoothingQuality = "low";
      light.draw(ctx, last.f, seen(p, last));
      ctx.restore();
    },
    destroy() {
      gone = true;
      leave();
      worker?.terminate();
      worker = null; baked = around = null; light = null; last = null;
    },
  };
}
