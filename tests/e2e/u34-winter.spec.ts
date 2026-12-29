import { expect, test, type Page } from "@playwright/test";

// 雪岸夜车, 归航灯塔, 月落长阶, 霓虹天轨 and 静夜留白 come in their own materials: each
// loads one more chunk and the small font slices of the one-window strokes.
// `?materials=0` keeps the picture they had before and never asks for either.

async function play(page: Page, city: string, text: string[] = ["我想你了"], still = false) {
  return page.evaluate(async ({ city, text, still }) => {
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
    if (still) { letter.lowMotion = true; letter.weather = { kind: "light-rain", intensity: .8 }; }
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
      const stable = picture === at(17000);
      // The windows of one moment under a clock that runs on: what differs now is
      // the scenery alone, not the slow light of the letter and the homes.
      // The world keeps an engine of its own, so this holds the class.
      const cls = CityLightEngineImpl.prototype, raw = cls.rawFrameAt;
      cls.rawFrameAt = function () { return raw.call(this, 17000); };
      const moves = at(17000) !== at(19300);
      cls.rawFrameAt = raw;
      return {
        why: engine.worldFallback, backend: engine.rendererBackend, picture, stable, moves, durationMs: engine.durationMs,
        pages: engine.schedule.segments.map((s: { kind: string; text: string; startMs: number; endMs: number }) => [s.kind, s.text, s.startMs, s.endMs]),
      };
    } finally { engine.destroy(); }
  }, { city, text, still });
}
const webgl2 = (page: Page) => page.evaluate(() => !!document.createElement("canvas").getContext("webgl2"));

function watch(page: Page): string[] {
  const seen: string[] = [];
  page.on("request", (r) => { if (/world\/(strokes|waterfront|winter|port|lakeside|plaza|still)\/|fusion-pixel/.test(r.url())) seen.push(r.url()); });
  return seen;
}

for (const [city, module, other] of [
  ["winter-letter-v1", "/winter/", /\/(port|lakeside|plaza|still)\//],
  ["harbor-lights-v1", "/port/", /\/(winter|lakeside|plaza|still)\//],
  ["moonlit-city-v1", "/lakeside/", /\/(winter|port|plaza|still)\//],
  ["neon-future-v1", "/plaza/", /\/(winter|port|lakeside|still)\//],
  ["minimal-noir-v1", "/still/", /\/(winter|port|lakeside|plaza)\//],
] as const) test.describe(city, () => {
  test("the city comes in its own materials and keeps the timeline", async ({ page }) => {
    test.setTimeout(120_000);
    const seen = watch(page);
    await page.goto("/?blueprints=0&materials=0&renderer=world");
    test.skip(!await webgl2(page));
    const letters = [["我想你了"], ["北京今天下雪了。", "突然想起那年冬天。"]];
    const plain = [];
    for (const text of letters) plain.push(await play(page, city, text));
    expect(seen).toEqual([]);
    await page.goto("/?blueprints=0&materials=0&strokes=1&renderer=world");
    const strokes = await play(page, city);
    expect(seen.filter((u) => u.includes(module))).toEqual([]);
    // `?strokes=1` alone changes nothing: the city's own materials have them.
    await page.goto("/?blueprints=0&strokes=1&renderer=world");
    const both = await play(page, city);
    await page.goto("/?blueprints=0&renderer=world");
    const pictures: string[] = [];
    for (const [i, text] of letters.entries()) {
      const own = await play(page, city, text);
      pictures.push(own.picture);
      expect(own.why).toBeNull();
      expect(own.backend).toBe("world");
      expect(own.stable).toBe(true);
      expect(own.picture).not.toBe(plain[i]!.picture);
      expect(own.picture).not.toBe(strokes.picture);
      expect([own.durationMs, own.pages]).toEqual([plain[i]!.durationMs, plain[i]!.pages]);
    }
    expect(both.picture).toBe(pictures[0]);
    expect(seen.some((u) => u.includes(module))).toBe(true);
    expect(seen.some((u) => other.test(u))).toBe(false);
  });

  test("without its font the city keeps its earlier picture", async ({ page }) => {
    test.setTimeout(120_000);
    await page.route(/fusion-pixel/, (route) => route.abort());
    await page.goto("/?blueprints=0&materials=0&renderer=world");
    test.skip(!await webgl2(page));
    const plain = await play(page, city);
    await page.goto("/?blueprints=0&renderer=world");
    const own = await play(page, city);
    expect(own.why).toBeNull();
    expect(own.picture).toBe(plain.picture);
  });
});

for (const [name, city] of [["霓虹天轨", "neon-future-v1"], ["静夜留白", "minimal-noir-v1"]] as const) test(`reduced motion stills all the scenery of ${name}, rain included`, async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/?blueprints=0&renderer=world");
  test.skip(!await webgl2(page));
  const moving = await play(page, city), still = await play(page, city, ["我想你了"], true);
  expect([moving.backend, still.backend, still.why]).toEqual(["world", "world", null]);
  expect(moving.moves).toBe(true);
  expect(still.moves).toBe(false);
});

test("鎏金水岸 has no earlier picture: the switch changes nothing", async ({ page }) => {
  test.setTimeout(120_000);
  const city = "midnight-gold-v1";
  await page.goto("/?blueprints=0&renderer=world");
  test.skip(!await webgl2(page));
  const own = await play(page, city);
  expect(own.why).toBeNull();
  const seen = watch(page);
  await page.goto("/?blueprints=0&materials=0&renderer=world");
  expect((await play(page, city)).picture).toBe(own.picture);
  // It always brings its own files, and only those.
  expect(seen.filter((url) => /\/(winter|port|lakeside|plaza|still)\//.test(url))).toEqual([]);
});
