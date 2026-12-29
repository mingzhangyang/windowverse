import { expect, test, type Page } from "@playwright/test";

// One-window strokes for the five blueprint cities as they were before their
// own materials: `?materials=0&strokes=1` loads one more chunk and a few small
// font slices. `?materials=0` alone asks for neither.
const CITIES = ["winter-letter-v1", "moonlit-city-v1", "harbor-lights-v1", "neon-future-v1", "minimal-noir-v1"];

async function play(page: Page, city: string, text: string[] = ["我想你了"]) {
  return page.evaluate(async ({ city, text }) => {
    const load = (path: string) => import(/* @vite-ignore */ path);
    const { CityLightEngineImpl } = await load("/src/engine/engine.ts");
    const { createLetter } = await load("/src/letter/document.ts");
    const { directLetter } = await load("/src/letter/director.ts");
    const letter = createLetter(text, 20261129);
    letter.cityId = city;
    letter.theme = city.replace(/-v1$/, "");
    letter.textFit = "1";
    letter.camera.track = "2";
    letter.sender = "北";
    const canvas = document.createElement("canvas");
    [canvas.width, canvas.height] = [640, 360];
    const engine = new CityLightEngineImpl(canvas, true);
    try {
      await engine.load(directLetter(letter).config);
      for (let waited = 0; engine.rendererBackend !== "world" && !engine.worldFallback && waited < 60000; waited += 100) {
        engine.renderAt(17000);
        await new Promise((r) => setTimeout(r, 100));
      }
      const at = (ms: number) => { engine.renderAt(ms); return canvas.toDataURL(); };
      const picture = at(17000);
      at(12000);
      return {
        why: engine.worldFallback, backend: engine.rendererBackend, picture, stable: picture === at(17000), durationMs: engine.durationMs,
        pages: engine.schedule.segments.map((s: { kind: string; text: string; startMs: number; endMs: number }) => [s.kind, s.text, s.startMs, s.endMs]),
      };
    } finally { engine.destroy(); }
  }, { city, text });
}
const webgl2 = (page: Page) => page.evaluate(() => !!document.createElement("canvas").getContext("webgl2"));
function watch(page: Page): string[] {
  const seen: string[] = [];
  page.on("request", (r) => { if (/world\/(strokes|waterfront)\/|fusion-pixel/.test(r.url())) seen.push(r.url()); });
  return seen;
}

for (const city of CITIES) test(`${city}: the switch changes the strokes and keeps the timeline`, async ({ page }) => {
  test.setTimeout(120_000);
  const seen = watch(page);
  await page.goto("/?blueprints=0&materials=0&renderer=world");
  test.skip(!await webgl2(page));
  const plain = await play(page, city);
  expect(plain.why).toBeNull();
  expect(seen).toEqual([]);
  await page.goto("/?blueprints=0&materials=0&strokes=1&renderer=world");
  const own = await play(page, city);
  expect(own.why).toBeNull();
  expect(own.backend).toBe("world");
  expect(own.stable).toBe(true);
  expect(own.picture).not.toBe(plain.picture);
  expect([own.durationMs, own.pages]).toEqual([plain.durationMs, plain.pages]);
  // The four characters share one slice; the residential preview stays away.
  expect(seen.filter((u) => u.includes("fusion-pixel"))).toHaveLength(1);
  expect(seen.filter((u) => u.includes("/waterfront/"))).toEqual([]);
});

test("moving lines, Latin letters, digits and emoji all take the pixel face", async ({ page }) => {
  test.setTimeout(120_000);
  const letters = [["北京今天下雪了。", "突然想起那年冬天。"], ["Miss you ♡"], ["520"], ["想你🌙"]];
  await page.goto("/?blueprints=0&materials=0&renderer=world");
  test.skip(!await webgl2(page));
  const plain = [];
  for (const text of letters) plain.push(await play(page, "winter-letter-v1", text));
  await page.goto("/?blueprints=0&materials=0&strokes=1&renderer=world");
  for (const [i, text] of letters.entries()) {
    const own = await play(page, "winter-letter-v1", text);
    expect(own.why, text.join()).toBeNull();
    expect(own.picture, text.join()).not.toBe(plain[i]!.picture);
    expect([own.durationMs, own.pages]).toEqual([plain[i]!.durationMs, plain[i]!.pages]);
  }
});

test("without its font a city keeps its earlier picture", async ({ page }) => {
  test.setTimeout(120_000);
  await page.route(/fusion-pixel/, (route) => route.abort());
  await page.goto("/?blueprints=0&materials=0&renderer=world");
  test.skip(!await webgl2(page));
  const plain = await play(page, "harbor-lights-v1");
  await page.goto("/?blueprints=0&materials=0&strokes=1&renderer=world");
  const own = await play(page, "harbor-lights-v1");
  expect(own.why).toBeNull();
  expect(own.picture).toBe(plain.picture);
});

test("the switch leaves 鎏金水岸 alone", async ({ page }) => {
  test.setTimeout(120_000);
  // It has one-window strokes of its own, with or without the switch.
  await page.goto("/?blueprints=0&renderer=world");
  test.skip(!await webgl2(page));
  const own = await play(page, "midnight-gold-v1");
  expect(own.why).toBeNull();
  const seen = watch(page);
  await page.goto("/?blueprints=0&strokes=1&renderer=world");
  expect((await play(page, "midnight-gold-v1")).picture).toBe(own.picture);
  expect(seen.filter((url) => url.includes("strokes/kit"))).toEqual([]);
});
