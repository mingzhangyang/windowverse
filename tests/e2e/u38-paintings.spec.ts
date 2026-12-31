import { expect, test, type Page } from "@playwright/test";
import type { Painting } from "../../src/engine/renderer/painting/kit";
import { editorReady, openEditorPane } from "./helpers";

// 夜色油画 and 星月夜 as paintings (docs/PAINTINGS.md). If the painter cannot
// load, the letter is lit on a plain city on the same timeline.

function watch(page: Page) {
  const seen: string[] = [], errors: string[] = [];
  page.on("request", (r) => { if (/renderer\/painting\/(?!support)/.test(r.url())) seen.push(r.url()); });
  page.on("pageerror", (e) => errors.push(e.message));
  return { seen, errors };
}

async function play(page: Page, theme: string, text = "想你", size: [number, number] = [640, 360]) {
  return page.evaluate(async ({ theme, text, size }) => {
    const load = (path: string) => import(/* @vite-ignore */ path);
    const { CityLightEngineImpl } = await load("/src/engine/engine.ts");
    const { createLetter } = await load("/src/letter/document.ts");
    const { directLetter } = await load("/src/letter/director.ts");
    const letter = createLetter([text], 20261129);
    letter.theme = theme;
    letter.cityId = "skyline";
    const canvas = document.createElement("canvas");
    [canvas.width, canvas.height] = size;
    const engine = new CityLightEngineImpl(canvas, true);
    try {
      await engine.load(directLetter(letter).config);
      await engine.prepareWorld();
      const at = (ms: number) => { engine.renderAt(ms); return canvas.toDataURL(); };
      const picture = at(5000);
      at(1500);
      return {
        picture, stable: at(5000) === picture, painted: !!engine.renderer.painting?.shown, durationMs: engine.durationMs,
        pages: engine.schedule.segments.map((s: { kind: string; text: string; startMs: number; endMs: number }) => [s.kind, s.text, s.startMs, s.endMs]),
      };
    } finally { engine.destroy(); }
  }, { theme, text, size });
}

for (const theme of ["painted-night", "starry-night"]) test(`${theme} is a painting; without the painter its letter still plays`, async ({ page }) => {
  test.setTimeout(90_000);
  const { seen, errors } = watch(page);
  await page.goto("/?blueprints=0");
  const painting = await play(page, theme);
  expect(painting.painted).toBe(true);
  expect(painting.stable).toBe(true);
  // Painted beside the page, not on it.
  expect(seen.some((u) => u.includes("/painting/worker"))).toBe(true);
  await page.route(/renderer\/painting\/kit/, (r) => r.abort());
  await page.goto("/?blueprints=0");
  const plain = await play(page, theme);
  expect(plain.painted).toBe(false);
  expect(plain.stable).toBe(true);
  expect(plain.picture).not.toBe(painting.picture);
  expect({ ...plain, picture: "", painted: true }).toEqual({ ...painting, picture: "" });
  expect(errors).toEqual([]);
});

test("the other themes never load the painter", async ({ page }) => {
  const { seen } = watch(page);
  await page.goto("/?blueprints=0&renderer=canvas2d");
  expect((await play(page, "midnight-gold")).painted).toBe(false);
  expect(seen).toEqual([]);
});

test("without the worker the page paints", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/?blueprints=0");
  const painting = await play(page, "painted-night");
  await page.route(/renderer\/painting\/worker/, (r) => r.abort());
  await page.goto("/?blueprints=0");
  const here = await play(page, "painted-night");
  expect(here.painted).toBe(true);
  expect(here.picture).toBe(painting.picture);
});

/** Open the letter as its recipient does, on a phone. */
async function receive(page: Page, theme: string, viewport: { width: number; height: number }, aspect = "16:9") {
  await page.setViewportSize(viewport);
  await page.goto("/?blueprints=0");
  const hash = await page.evaluate(async ({ theme, aspect }) => {
    const load = (path: string) => import(/* @vite-ignore */ path);
    const { createLetter } = await load("/src/letter/document.ts");
    const { directLetter } = await load("/src/letter/director.ts");
    const { encodeShowConfig } = await load("/src/sharing/codec/codec.ts");
    const letter = createLetter(["我想你了"], 20261129);
    letter.theme = theme;
    letter.cityId = "skyline";
    letter.aspectRatio = aspect;
    return encodeShowConfig(directLetter(letter).config);
  }, { theme, aspect });
  await page.goto("about:blank");
  await page.goto(`/?blueprints=0#p=${encodeURIComponent(hash)}`);
  await expect(page.locator("#stage")).toHaveAttribute("data-text-band", /,/, { timeout: 20_000 });
}
const edges = (page: Page, how: string) => expect(page.locator("#playBleed")).toHaveAttribute("data-edges", how, { timeout: 30_000 });
/** The show on the page, and how its painting was last drawn on the stage. */
interface Watched { engine?: { renderAt(ms: number): void }; painting?: Painting; drawn?: Parameters<Painting["draw"]> }
/** Note how the painting on stage is drawn from now on. */
const watchPainting = (page: Page) => page.evaluate(async () => {
  const { CityLightEngineImpl } = await ((path: string) => import(/* @vite-ignore */ path))("/src/engine/engine.ts");
  const seen: Watched = (window as unknown as { watched: Watched }).watched = {}, render = CityLightEngineImpl.prototype.renderAt;
  CityLightEngineImpl.prototype.renderAt = function (ms: number) {
    const painting = this.renderer?.painting as Painting | undefined;
    if (painting && seen.painting !== painting) {
      const draw = painting.draw;
      painting.draw = (...how) => { if (how[0].canvas === document.getElementById("stage")) seen.drawn = how; return draw(...how); };
      seen.painting = painting;
      seen.engine = this;
    }
    return render.call(this, ms);
  };
});
/** Along each edge of the letter that is on screen, `ms` into the show. The picture on stage goes
 *  on a little way beyond its frame, room for the camera: there it is one
 *  picture, painted in one go, and what the page shows must be the same.
 *  `rim`: how far the page is from it on the two rows (columns) that lie under
 *  the stage, `beyond`: on the six outside, both as a share of how far it is
 *  from the same picture two pixels off, whichever way that comes closest. In
 *  its place it is well below 1 (not 0: two pictures of slightly different
 *  size, resampled); a pixel off, or another picture, about 1; further off, more.
 *  Lines that belong to the picture are in both and do not count. */
const joins = (page: Page, ms: number) => page.evaluate((ms) => {
  const seen = (window as unknown as { watched: Watched }).watched, { painting } = seen;
  // One and the same frame in every run: on the stage, then around it.
  seen.engine!.renderAt(ms);
  const stage = document.getElementById("stage") as HTMLCanvasElement, bleed = document.getElementById("playBleed") as HTMLCanvasElement;
  const s = stage.getBoundingClientRect(), b = bleed.getBoundingClientRect(), k = bleed.width / b.width;
  const { data, width, height } = bleed.getContext("2d")!.getImageData(0, 0, bleed.width, bleed.height);
  const [, W, H, horizon, t, light] = seen.drawn!;
  // Edges off the screen, or on its border, join nothing.
  const sides = [["top", 0, -1, s.y - b.y], ["bottom", 0, 1, b.bottom - s.bottom], ["left", -1, 0, s.x - b.x], ["right", 1, 0, b.right - s.right]] as const;
  return sides.filter(([, , , room]) => room * k >= 20).map(([side, ox, oy]) => {
    // Where this edge of the stage is on the page: rarely on a whole pixel.
    const x0 = (ox > 0 ? s.right - b.x : s.x - b.x) * k - (ox > 0 ? W : 0), y0 = (oy > 0 ? s.bottom - b.y : s.y - b.y) * k - (oy > 0 ? H : 0), left = Math.round(x0), top = Math.round(y0);
    // The same frame, moved until the picture beyond this edge is in view.
    const canvas = document.createElement("canvas"), ctx = canvas.getContext("2d")!, MOVE = 10;
    canvas.width = W;
    canvas.height = H;
    painting!.draw(ctx, W, H, horizon, { ...t, tx: t.tx + x0 - left - ox * MOVE, ty: t.ty + y0 - top - oy * MOVE }, light);
    const whole = ctx.getImageData(0, 0, W, H).data;
    /** Mean difference `from` … `to` pixels beyond the edge, the whole picture taken (dx, dy) off. */
    const apart = (from: number, to: number, dx: number, dy: number) => {
      let sum = 0, n = 0;
      for (let out = from; out <= to; out++) for (let i = 4; i < (ox ? H : W) - 4; i++) {
        const x = ox ? (ox < 0 ? -1 - out : W + out) : i, y = oy ? (oy < 0 ? -1 - out : H + out) : i, X = x + left, Y = y + top;
        if (X < 0 || Y < 0 || X >= width || Y >= height) continue;
        const p = (Y * width + X) * 4, q = ((y + dy - oy * MOVE) * W + x + dx - ox * MOVE) * 4;
        // What was left bare is as far from the picture as can be.
        for (let c = 0; c < 3; c++) sum += data[p + 3] === 255 ? Math.abs(data[p + c]! - whole[q + c]!) : 255;
        n += 3;
      }
      return sum / n;
    };
    const share = (from: number, to: number) => apart(from, to, 0, 0) / Math.min(...[[-2, 0], [2, 0], [0, -2], [0, 2]].map(([dx, dy]) => apart(from, to, dx!, dy!)));
    return { side, rim: share(-2, -1), beyond: share(0, 5) };
  });
}, ms);
/** How much brushwork there is outside each edge of the letter that is on
 *  screen, against inside. */
const brushwork = (page: Page) => page.evaluate(() => {
  const stage = document.getElementById("stage") as HTMLCanvasElement, bleed = document.getElementById("playBleed") as HTMLCanvasElement;
  const s = stage.getBoundingClientRect(), b = bleed.getBoundingClientRect(), k = bleed.width / b.width;
  const all = document.createElement("canvas"), ctx = all.getContext("2d")!;
  all.width = bleed.width;
  all.height = bleed.height;
  ctx.drawImage(bleed, 0, 0);
  ctx.drawImage(stage, (s.x - b.x) * k, (s.y - b.y) * k, s.width * k, s.height * k);
  const { data, width: W, height: H } = ctx.getImageData(0, 0, all.width, all.height);
  /** Mean difference between neighbours along row (column) `at`. */
  const change = (at: number, upright: boolean) => {
    let sum = 0;
    const n = upright ? H : W;
    for (let i = 1; i < n; i++) for (let c = 0; c < 3; c++) {
      const p = upright ? (i * W + at) * 4 : (at * W + i) * 4, q = p - (upright ? W : 1) * 4;
      sum += Math.abs(data[p + c]! - data[q + c]!);
    }
    return sum / n;
  };
  return ([[(s.y - b.y) * k, false, -1], [(s.bottom - b.y) * k, false, 1], [(s.x - b.x) * k, true, -1], [(s.right - b.x) * k, true, 1]] as const).flatMap(([edge, upright, out]) => {
    const at = Math.round(edge), most = upright ? W : H;
    if (at < 20 || at > most - 20) return [];
    const side = (to: number) => Array.from({ length: 12 }, (_, i) => change(at + to * (i + 4), upright)).reduce((a, v) => a + v, 0);
    return [side(out) / side(-out)];
  });
});

for (const [theme, viewport, aspect] of [["starry-night", { width: 390, height: 844 }, "16:9"], ["painted-night", { width: 844, height: 390 }, "9:16"]] as const)
  test.describe(() => {
    // As dense as a phone: at 1 the stage of a letter this large has fewer pixels than the screen.
    test.use({ deviceScaleFactor: 2 });
    test(`${theme} is painted past the edges of its letter on a phone of ${viewport.width} × ${viewport.height}`, async ({ page }) => {
      test.setTimeout(60_000);
      const { errors } = watch(page);
      await receive(page, theme, viewport, aspect);
      await watchPainting(page);
      await edges(page, "painted");
      // The stretched edges fade out over the painting.
      await page.waitForTimeout(800);
      // Before the camera moves in: later the first pixels outside the letter are
      // still the picture on stage, not what was painted around it.
      const joined = await joins(page, 1500), strokes = await brushwork(page);
      expect(joined.map((j) => j.side)).toEqual(aspect === "16:9" ? ["top", "bottom"] : ["left", "right"]);
      for (const { side, rim, beyond } of joined) {
        expect.soft(rim, `${side}, under the stage`).toBeLessThan(0.7);
        expect.soft(beyond, `${side}, outside`).toBeLessThan(0.7);
      }
      expect(strokes).toHaveLength(2);
      for (const much of strokes) expect(much).toBeGreaterThan(0.3);
      expect(errors).toEqual([]);
    });
  });

test("without the worker, and in the other themes, the edges are stretched as before", async ({ page }) => {
  test.setTimeout(90_000);
  const { errors } = watch(page);
  await page.route(/renderer\/painting\/worker/, (r) => r.abort());
  await receive(page, "starry-night", { width: 390, height: 844 });
  await page.waitForTimeout(2500);
  await edges(page, "stretched");
  for (const much of await brushwork(page)) expect(much).toBeLessThan(0.3);
  await receive(page, "midnight-gold", { width: 390, height: 844 });
  await page.waitForTimeout(1000);
  await edges(page, "stretched");
  expect(errors).toEqual([]);
});

test("the editor shows, resizes and edits a painting", async ({ page }) => {
  test.setTimeout(90_000);
  const { errors } = watch(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/?classic");
  await editorReady(page);
  // The page keeps its engine to itself: ask the class which one is drawing.
  await page.evaluate(async () => {
    const { CityLightEngineImpl } = await ((path: string) => import(/* @vite-ignore */ path))("/src/engine/engine.ts");
    const draw = CityLightEngineImpl.prototype.renderAt;
    CityLightEngineImpl.prototype.renderAt = function (ms: number) { if (this.renderer) (window as unknown as { drawing: unknown }).drawing = this; return draw.call(this, ms); };
  });
  const state = () => page.evaluate(() => {
    const e = (window as unknown as { drawing?: { config: { theme: string; scenes: { text: string }[] }; renderer: { painting: { shown: boolean } | null } | null } }).drawing;
    return `${e?.config.theme} ${e?.config.scenes.map((s) => s.text).join("")} ${!!e?.renderer?.painting?.shown}`;
  });
  const text = await page.locator("#text").inputValue();
  await openEditorPane(page, "scene");
  await page.locator('#themeGrid .theme-card[data-theme="starry-night"]').click();
  await expect.poll(state, { timeout: 20_000 }).toBe(`starry-night ${text} true`);
  await page.setViewportSize({ width: 1000, height: 700 });
  await openEditorPane(page, "write");
  await page.locator("#text").fill("晚安");
  await expect.poll(state, { timeout: 20_000 }).toBe("starry-night 晚安 true");
  await openEditorPane(page, "scene");
  await page.locator('#themeGrid .theme-card[data-theme="midnight-gold"]').click();
  await expect.poll(state, { timeout: 20_000 }).toBe("midnight-gold 晚安 false");
  expect(errors).toEqual([]);
});
