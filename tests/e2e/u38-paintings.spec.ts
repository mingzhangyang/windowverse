import { expect, test, type Page } from "@playwright/test";
import { editorReady, openEditorPane } from "./helpers";

// 夜色油画 and 星月夜 as paintings (docs/PAINTINGS.md): `?painting=1` shows
// them. Without it neither look nor download changes.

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

for (const theme of ["painted-night", "starry-night"]) test(`${theme} is painted only when asked, on the same timeline`, async ({ page }) => {
  test.setTimeout(90_000);
  const { seen, errors } = watch(page);
  await page.goto("/?blueprints=0");
  const plain = await play(page, theme);
  expect(plain.painted).toBe(false);
  expect(seen).toEqual([]);
  await page.goto("/?blueprints=0&painting=0");
  expect((await play(page, theme)).picture).toBe(plain.picture);
  expect(seen).toEqual([]);
  await page.goto("/?blueprints=0&painting=1");
  const painting = await play(page, theme);
  expect(painting.painted).toBe(true);
  expect(painting.stable).toBe(true);
  expect(painting.picture).not.toBe(plain.picture);
  expect({ ...painting, picture: "", painted: false }).toEqual({ ...plain, picture: "", painted: false });
  // Painted beside the page, not on it.
  expect(seen.some((u) => u.includes("/painting/worker"))).toBe(true);
  expect(errors).toEqual([]);
});

test("the other themes never load the painter", async ({ page }) => {
  const { seen } = watch(page);
  await page.goto("/?blueprints=0&painting=1&renderer=canvas2d");
  expect((await play(page, "midnight-gold")).painted).toBe(false);
  expect(seen).toEqual([]);
});

test("without the worker the page paints; without the painter the old look stays", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/?blueprints=0&painting=1");
  const painting = await play(page, "painted-night");
  await page.route(/renderer\/painting\/worker/, (r) => r.abort());
  await page.goto("/?blueprints=0&painting=1");
  const here = await play(page, "painted-night");
  expect(here.painted).toBe(true);
  expect(here.picture).toBe(painting.picture);
  await page.route(/renderer\/painting\/kit/, (r) => r.abort());
  await page.goto("/?blueprints=0&painting=1");
  expect((await play(page, "painted-night")).painted).toBe(false);
});

test("the editor shows, resizes and edits a painting", async ({ page }) => {
  test.setTimeout(90_000);
  const { errors } = watch(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/?classic&painting=1");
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
