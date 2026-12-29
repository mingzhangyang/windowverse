// The painted themes as paintings: bakes the picture (off the main thread
// where it can) and lays the show's light over it.
//
// Lazily loaded by ./support. The picture is one flat canvas under one
// camera move: a painting has no parallax.
import type { City } from "../../city/city";
import type { CanvasLike } from "../canvasFactory";
import type { LayerTransform } from "../camera";
import { Light, type LightFrame } from "./light";
import type { Painted } from "./scene";
import type { PlaybackUnit } from "../../engine";
import type { GlyphSnapshot } from "../../glyph/glyph";
import { letterGrids, type Box } from "./letters";
import { toCanvas } from "./sheet";
import { practise } from "./script";
import { lensFor, pictureSize, planTown, type Lens, type Town } from "./town";

/** The first, smaller picture lets the show begin; the full one follows. */
const FIRST_PIXELS = 0.9e6, MOST_PIXELS = 4.3e6;

interface Baked { canvas: CanvasLike; scale: number; painted: Omit<Painted, "data"> }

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
  const fit = (w: number, most: number) => Math.min(w / PW, Math.sqrt(most / (PW * PH)));
  const key = (scale: number) => `${scale.toFixed(3)}|${name}`;

  const paint = (scale: number): Promise<Painted> => {
    if (typeof Worker === "undefined") return paintHere(theme, town, scale);
    return new Promise<Painted>((done, fail) => {
      worker ??= new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
      worker.onmessage = (e: MessageEvent<Painted>) => done(e.data);
      worker.onerror = (e) => { e.preventDefault(); fail(new Error("the painter's worker failed")); };
      worker.postMessage({ theme, town, scale });
    }).catch((e: unknown) => {
      worker?.terminate();
      worker = null;
      if (gone) throw e;
      return paintHere(theme, town, scale);
    });
  };
  const show = (b: Baked) => {
    if (gone || (baked && baked.scale >= b.scale)) return;
    baked = b;
    light = new Light(theme, city, town, lens, { units, glyph, grids }, b.painted, b.scale);
  };
  const bake = async (scale: number): Promise<boolean> => {
    if (gone) return false;
    let b = gallery.get(key(scale));
    if (!b) {
      const { data, ...painted } = await paint(scale);
      if (gone) return false;
      b = { canvas: toCanvas(data, painted.w, painted.h), scale, painted };
    }
    keep(key(scale), b);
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
      const { canvas } = baked, k = W / PW, mx = PW * (baked.painted.w / baked.scale / PW - 1) / 2, my = PH * (baked.painted.h / baked.scale / PH - 1) / 2;
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
      // The picture is laid on the same ground every time, or the last frame
      // would show in the rounding of its pixels.
      ctx.fillStyle = "#10162a";
      ctx.fillRect(0, 0, W, H);
      ctx.translate(W / 2 + t.tx, horizon + t.ty);
      ctx.scale(t.s, t.s);
      ctx.translate(-W / 2, -horizon);
      ctx.scale(k, H / PH);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "medium";
      ctx.drawImage(canvas as HTMLCanvasElement, -mx, -my, PW + 2 * mx, PH + 2 * my);
      // The strokes are painted at the size they are laid at.
      ctx.imageSmoothingQuality = "low";
      light.draw(ctx, f);
      ctx.restore();
      return true;
    },
    destroy() {
      gone = true;
      leave();
      worker?.terminate();
      worker = null; baked = null; light = null;
    },
  };
}
