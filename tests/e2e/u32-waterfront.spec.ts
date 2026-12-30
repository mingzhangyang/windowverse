import { expect, test, type Page } from "@playwright/test";
import { parseSliceTable, rangesContain } from "../../src/engine/glyph/bundledFont";
import { PIXEL_FONT_FILE, PIXEL_FONT_SLICES } from "../../src/engine/renderer/world/strokes/pixelFontData";

// The residential 鎏金水岸 is one more chunk and a pixel font. The other cities
// must never hear of either file.
async function play(page: Page, change: { text?: string; city?: string } = {}) {
  return page.evaluate(async (change) => {
    const load = (path: string) => import(/* @vite-ignore */ path);
    const { CityLightEngineImpl } = await load("/src/engine/engine.ts");
    const { createLetter, letterConfig } = await load("/src/letter/document.ts");
    const letter = createLetter([change.text ?? "我想你了"], 20261129);
    letter.cityId = change.city ?? "midnight-gold-v1";
    if (change.city) letter.theme = change.city.replace(/-v1$/, "");
    letter.textFit = "1";
    letter.camera.track = "2";
    letter.sender = "北";
    const canvas = document.createElement("canvas");
    [canvas.width, canvas.height] = [640, 360];
    const engine = new CityLightEngineImpl(canvas, true);
    try {
      await engine.load(letterConfig(letter));
      for (let waited = 0; engine.rendererBackend !== "world" && !engine.worldFallback && waited < 60000; waited += 250) {
        engine.renderAt(17000);
        await new Promise((r) => setTimeout(r, 250));
      }
      const at = (ms: number) => { engine.renderAt(ms); return canvas.toDataURL(); };
      const a = at(17000), b = at(12000), again = at(17000);
      // How the picture splits at the height of the writing: bright windows
      // against dark facade, with little in between.
      const px = canvas.getContext("2d")!.getImageData(100, 90, 470, 90).data;
      let bright = 0, dark = 0;
      for (let i = 0; i < px.length; i += 4) {
        const l = .2126 * px[i]! + .7152 * px[i + 1]! + .0722 * px[i + 2]!;
        if (l > 140) bright++; else if (l < 70) dark++;
      }
      return { backend: engine.rendererBackend, why: engine.worldFallback, picture: a, stable: a === again, moves: a !== b, bright: bright / (px.length / 4), dark: dark / (px.length / 4) };
    } finally { engine.destroy(); }
  }, change);
}
const webgl2 = (page: Page) => page.evaluate(() => !!document.createElement("canvas").getContext("webgl2"));
/** Requests only the preview makes. */
function watch(page: Page): string[] {
  const seen: string[] = [];
  page.on("request", (r) => { if (/waterfront\/|fusion-pixel/.test(r.url())) seen.push(r.url()); });
  return seen;
}

test("the preview draws the letter with its own city and one-window strokes", async ({ page }) => {
  test.setTimeout(120_000);
  const seen = watch(page);
  await page.goto("/?blueprints=0&renderer=world");
  test.skip(!await webgl2(page));
  const r = await play(page);
  expect(r.why).toBeNull();
  expect(r.backend).toBe("world");
  expect(r.stable).toBe(true);
  expect(r.moves).toBe(true);
  // 167 windows of about 20 px each, less their frames and furniture.
  expect(r.bright).toBeGreaterThan(.03);
  expect(r.dark).toBeGreaterThan(.5);
  // The four characters share one slice. The home page's own preview may ask
  // for a heart and Latin letters; nobody asks for the rest of the font.
  const slices = [...new Set(seen.filter((u) => u.includes("fusion-pixel")).map((u) => u.split("/").pop()!))];
  const holding = parseSliceTable(PIXEL_FONT_SLICES, PIXEL_FONT_FILE).filter((s) => [..."我想你了"].some((c) => rangesContain(s.ranges, c.codePointAt(0)!)));
  expect(holding).toHaveLength(1);
  expect(slices).toContain(holding[0]!.file);
  expect(slices.length).toBeLessThanOrEqual(3);
});

test("without its font the preview keeps the letter's own glyphs", async ({ page }) => {
  test.setTimeout(120_000);
  await page.route(/fusion-pixel/, (route) => route.abort());
  await page.goto("/?blueprints=0&renderer=world");
  test.skip(!await webgl2(page));
  const r = await play(page);
  expect(r.why).toBeNull();
  expect(r.backend).toBe("world");
  expect(r.bright).toBeGreaterThan(.02);
  expect(r.dark).toBeGreaterThan(.5);
});

test("other cities never load the waterfront", async ({ page }) => {
  test.setTimeout(120_000);
  const seen = watch(page);
  // The small font is every blueprint city's; the houses are this one's.
  const houses = () => seen.filter((u) => u.includes("waterfront/"));
  // The home page would load it too: it is a new letter.
  await page.goto("/?blueprints=0&renderer=world");
  test.skip(!await webgl2(page));
  const winter = await play(page, { city: "winter-letter-v1" });
  expect(winter.backend).toBe("world");
  expect(houses()).toEqual([]);
  // Nor does a waterfront letter leave anything behind on the page.
  expect((await play(page)).backend).toBe("world");
  expect(houses()).not.toEqual([]);
  expect((await play(page, { city: "winter-letter-v1" })).picture).toBe(winter.picture);
});

test("the lines between the floors hold still while the camera drifts", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/?blueprints=0&renderer=world");
  test.skip(!await webgl2(page));
  // Every lamp stays as it is, only the camera follows the letter. A floor's
  // edge is thinner than a pixel here and must not blink on its way over them.
  const r = await page.evaluate(async () => {
    const load = (path: string) => import(/* @vite-ignore */ path);
    const { CityLightEngineImpl } = await load("/src/engine/engine.ts");
    const { createLetter, letterConfig } = await load("/src/letter/document.ts");
    const { currentGpu } = await load("/src/engine/renderer/world/gpu.ts");
    const letter = createLetter(["我想你了"], 20261129);
    letter.cityId = "midnight-gold-v1"; letter.textFit = "1"; letter.camera.track = "2";
    const [W, H] = [960, 540], canvas = document.createElement("canvas");
    [canvas.width, canvas.height] = [W, H];
    const engine = new CityLightEngineImpl(canvas, true);
    try {
      await engine.load(letterConfig(letter));
      if (!await engine.prepareWorld()) throw Error(engine.worldFallback);
      engine.renderAt(12000);
      const { renderer, scene, canvas: drawn } = currentGpu();
      const frame = { ...scene.engine.frameAt(12000).frame, lit: new Map(), bustle: 0 };
      const ctx = Object.assign(document.createElement("canvas"), { width: W, height: H }).getContext("2d", { willReadFrequently: true })!;
      const rows = [...scene.world.indices.keys()].filter((k: string) => k.startsWith("atrium:")).map((k: string) => k.split(":").map(Number));
      const cols = rows.map((k: number[]) => k[2]!), left = Math.min(...cols) + 3, right = Math.max(...cols) - 3;
      const top = Math.min(...rows.map((k: number[]) => k[1]!));
      const lines: number[][] = [];
      for (let t = 12000; t < 15000; t += 250) {
        renderer.draw(frame, t, scene.track);
        ctx.drawImage(drawn, 0, 0);
        const px = ctx.getImageData(0, 0, W, H).data;
        for (let i = 0; i < 20; i++) {
          const keys = [`atrium:${top + i}:${left}`, `atrium:${top + i + 1}:${right}`], at = renderer.paneRects(scene.track, t, keys);
          const a = at.get(keys[0])!, b = at.get(keys[1])!, mid = (a.y + a.h + b.y) / 2;
          let peak = 0;
          for (let y = Math.round(mid - 2.5); y < mid + 2; y++) {
            let sum = 0, n = 0;
            for (let x = Math.ceil(a.x); x < b.x + b.w; x++, n++) { const k = 4 * (y * W + x); sum += .2126 * px[k]! + .7152 * px[k + 1]! + .0722 * px[k + 2]!; }
            peak = Math.max(peak, sum / n);
          }
          (lines[i] ??= []).push(peak);
        }
      }
      const steps = lines.flatMap((v) => v.slice(1).map((p, i) => Math.abs(p - v[i]!)));
      return { mean: steps.reduce((a, b) => a + b) / steps.length, seen: Math.min(...lines.flat()) };
    } finally { engine.destroy(); }
  });
  expect(r.seen).toBeGreaterThan(15);
  // Of 255. It was 8 while the ledges were drawn unfiltered.
  expect(r.mean).toBeLessThan(2.5);
});
