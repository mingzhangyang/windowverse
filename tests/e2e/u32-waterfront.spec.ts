import { expect, test, type Page } from "@playwright/test";
import { parseSliceTable, rangesContain } from "../../src/engine/glyph/bundledFont";
import { PIXEL_FONT_FILE, PIXEL_FONT_SLICES } from "../../src/engine/renderer/world/strokes/pixelFontData";

// The residential 鎏金水岸 is one more chunk and a pixel font. New letters carry
// it (midnight-gold-v2) and `?waterfront=1` shows older ones with it; letters
// from before it, and the other cities, must never hear of either file.
async function play(page: Page, change: { text?: string; city?: string } = {}) {
  return page.evaluate(async (change) => {
    const load = (path: string) => import(/* @vite-ignore */ path);
    const { CityLightEngineImpl } = await load("/src/engine/engine.ts");
    const { createLetter, letterConfig } = await load("/src/letter/document.ts");
    const letter = createLetter([change.text ?? "我想你了"], 20261129);
    letter.cityId = change.city ?? "midnight-gold-v1";
    if (change.city) letter.theme = change.city.replace(/-v\d$/, "");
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
  await page.goto("/?waterfront=1&renderer=world");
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
  await page.goto("/?waterfront=1&renderer=world");
  test.skip(!await webgl2(page));
  const r = await play(page);
  expect(r.why).toBeNull();
  expect(r.backend).toBe("world");
  expect(r.bright).toBeGreaterThan(.02);
  expect(r.dark).toBeGreaterThan(.5);
});

test("a new letter brings the waterfront along, whatever the page says", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/?renderer=world&classic");
  test.skip(!await webgl2(page));
  const r = await play(page, { city: "midnight-gold-v2" });
  expect(r.backend).toBe("world");
  await page.goto("/?waterfront=1&renderer=world&classic");
  expect((await play(page)).picture).toBe(r.picture);
});

test("letters from before it and other cities never load the preview", async ({ page }) => {
  test.setTimeout(120_000);
  const seen = watch(page);
  // The home page is itself a new letter.
  await page.goto("/?blueprints=0&renderer=world");
  test.skip(!await webgl2(page));
  expect((await play(page)).backend).toBe("world");
  const winter = await play(page, { city: "winter-letter-v1" });
  expect(seen).toEqual([]);
  await page.goto("/?waterfront=1&renderer=world");
  const same = await play(page, { city: "winter-letter-v1" });
  expect(same.backend).toBe("world");
  expect(same.picture).toBe(winter.picture);
});
