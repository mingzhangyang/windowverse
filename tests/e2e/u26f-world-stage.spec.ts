import { expect, test } from "@playwright/test";

// U26f stage 3: the world renderer draws the U28b letter and leaves every
// other show, and every page that asks for another renderer, to the
// production one. `?renderer=world` lets it run on the software rasterizer
// here; the default is covered by u26i-world-ready.spec.ts.
async function run(page: import("@playwright/test").Page, aspect: string, size: [number, number], wait = 60000) {
  return page.evaluate(async ({ aspect, size, wait }) => {
    const load = (path: string) => import(/* @vite-ignore */ path);
    const { CityLightEngineImpl } = await load("/src/engine/engine.ts");
    const { createLetter, letterConfig } = await load("/src/letter/document.ts");
    const letter = createLetter(["我想你了"], 20261129);
    letter.cityId = "midnight-gold-v1";
    letter.textFit = "1";
    letter.camera.track = "2";
    letter.sender = "北";
    letter.aspectRatio = aspect;
    const canvas = document.createElement("canvas");
    [canvas.width, canvas.height] = size;
    const engine = new CityLightEngineImpl(canvas, true);
    try {
      await engine.load(letterConfig(letter));
      // The chunk and the world show load in the background.
      let waited = 0;
      engine.renderAt(5000);
      while (engine.rendererBackend !== "world" && !engine.worldFallback && waited < wait) {
        await new Promise((r) => setTimeout(r, 250));
        waited += 250;
        engine.renderAt(5000);
      }
      const backend = engine.rendererBackend;
      const at = (ms: number) => { engine.renderAt(ms); return canvas.toDataURL(); };
      const a = at(12000), b = at(20000), again = at(12000);
      const drawn = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height).data;
      let lit = 0;
      for (let i = 0; i < drawn.length; i += 4) if (drawn[i]! + drawn[i + 1]! + drawn[i + 2]! > 60) lit++;
      return { backend, why: engine.worldFallback, back: engine.rendererBackend, stable: a === again, moves: a !== b, lit: lit / (drawn.length / 4) };
    } finally { engine.destroy(); }
  }, { aspect, size, wait });
}

test("the world renderer draws the letter in 16:9 and replays frames exactly", async ({ page }) => {
  await page.goto("/?blueprints=0&renderer=world");
  test.skip(!await page.evaluate(() => !!document.createElement("canvas").getContext("webgl2")));
  test.setTimeout(120_000);
  const r = await run(page, "16:9", [640, 360]);
  expect(r.backend).toBe("world");
  expect(r.back).toBe("world");
  expect(r.stable).toBe(true);
  expect(r.moves).toBe(true);
  expect(r.lit).toBeGreaterThan(0.2);
});

test("portrait scrolling follows the player clock on the wider world facade", async ({ page }) => {
  await page.goto("/?blueprints=0&renderer=world");
  test.skip(!await page.evaluate(() => !!document.createElement("canvas").getContext("webgl2")));
  test.setTimeout(120_000);
  const r = await run(page, "9:16", [360, 640]);
  expect(r.backend).toBe("world");
  expect(r.back).toBe("world");
  expect(r.why).toBeNull();
  expect(r.stable).toBe(true);
  expect(r.lit).toBeGreaterThan(0.1);
});

for (const other of ["webgl", "2d"]) test(`?renderer=${other} keeps the world renderer out`, async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/?blueprints=0&renderer=" + other);
  const r = await run(page, "16:9", [640, 360], 0);
  expect(r.backend).not.toBe("world");
  // Not a fallback: it was never tried.
  expect(r.why).toBeNull();
});

test("sustained slow frames hand the show back unless the renderer was asked for by name", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/?blueprints=0&renderer=world");
  test.skip(!await page.evaluate(() => !!document.createElement("canvas").getContext("webgl2")));
  const r = await page.evaluate(async () => {
    const load = (path: string) => import(/* @vite-ignore */ path);
    const { CityLightEngineImpl } = await load("/src/engine/engine.ts");
    const { createLetter, letterConfig } = await load("/src/letter/document.ts");
    const { setWorldExplicit } = await load("/src/engine/renderer/world/support.ts");
    const letter = createLetter(["我想你了"], 20261129);
    letter.cityId = "midnight-gold-v1";
    letter.textFit = "1";
    letter.camera.track = "2";
    letter.sender = "北";
    const cfg = letterConfig(letter);
    const canvas = document.createElement("canvas");
    canvas.width = 640; canvas.height = 360;
    const engine = new CityLightEngineImpl(canvas, true);
    const settle = async () => {
      for (let waited = 0; engine.rendererBackend !== "world" && waited < 60000; waited += 250) {
        await new Promise((res) => setTimeout(res, 250));
        engine.renderAt(5000);
      }
    };
    try {
      await engine.load(cfg);
      engine.renderAt(5000);
      await settle();
      // Asked for by name: 600 slow frames change nothing.
      for (let i = 0; i < 600; i++) engine.noteFrameDuration(200);
      engine.renderAt(5000);
      const named = { backend: engine.rendererBackend, why: engine.worldFallback };
      // Chosen by default: the same frames hand the show back.
      setWorldExplicit(false);
      for (let i = 0; i < 600; i++) engine.noteFrameDuration(200);
      engine.renderAt(5000);
      const slow = { backend: engine.rendererBackend, why: engine.worldFallback };
      setWorldExplicit(null);
      return { named, slow };
    } finally { engine.destroy(); }
  });
  expect(r.named).toEqual({ backend: "world", why: null });
  expect(r.slow.backend).not.toBe("world");
  expect(r.slow.why).toBe("frames stayed slow");
});

test("dragging the stage through many sizes keeps drawing in world space with the one renderer", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/?blueprints=0&renderer=world");
  test.skip(!await page.evaluate(() => !!document.createElement("canvas").getContext("webgl2")));
  const r = await page.evaluate(async () => {
    const load = (path: string) => import(/* @vite-ignore */ path);
    const { CityLightEngineImpl } = await load("/src/engine/engine.ts");
    const { createLetter, letterConfig } = await load("/src/letter/document.ts");
    const letter = createLetter(["我想你了"], 20261129);
    letter.cityId = "midnight-gold-v1";
    letter.textFit = "1";
    letter.camera.track = "2";
    letter.sender = "北";
    const cfg = letterConfig(letter);
    const sleep = (ms: number) => new Promise((res) => setTimeout(res, ms));
    const make = async (w: number, h: number) => {
      const canvas = document.createElement("canvas");
      canvas.width = w; canvas.height = h;
      const engine = new CityLightEngineImpl(canvas, true);
      await engine.load(cfg);
      engine.renderAt(12000);
      for (let waited = 0; engine.rendererBackend !== "world" && waited < 60000; waited += 250) { await sleep(250); engine.renderAt(12000); }
      return { canvas, engine };
    };
    const a = await make(640, 360);
    const out: Record<string, unknown> = { first: a.engine.world.rebuilds };
    try {
      const during: string[] = [];
      for (const [w, h] of [[600, 338], [560, 315], [520, 293], [480, 270]] as const) {
        a.engine.resize(w, h);
        during.push(a.engine.rendererBackend);
        await sleep(30);
      }
      out.during = during;
      a.engine.renderAt(12000);
      const settled = a.canvas.toDataURL();
      const b = await make(480, 270);
      out.same = settled === b.canvas.toDataURL();
      out.rebuilds = b.engine.world.rebuilds;
      b.engine.destroy();
      return out;
    } finally { a.engine.destroy(); }
  });
  expect(r.first).toBe(1);
  expect(r.during).toEqual(["world", "world", "world", "world"]);
  // Another player, and every size, draws through the same GL renderer.
  expect(r.rebuilds).toBe(1);
  expect(r.same).toBe(true);
});

for (const harbor of [false, true]) test((harbor ? "harbor: " : "") + "an export draws the same frame as the player, in world space, and falls back where the player does", async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto("/?blueprints=0&renderer=world");
  test.skip(!await page.evaluate(() => !!document.createElement("canvas").getContext("webgl2")));
  const r = await page.evaluate(async (harbor) => {
    const load = (path: string) => import(/* @vite-ignore */ path);
    const { CityLightEngineImpl } = await load("/src/engine/engine.ts");
    const { createLetter, letterConfig } = await load("/src/letter/document.ts");
    const { renderFrameExportCanvas } = await load("/src/app/frameExport.ts");
    const { disableWorld } = await load("/src/engine/renderer/world/support.ts");
    const sleep = (ms: number) => new Promise((res) => setTimeout(res, ms));
    const { directLetter } = await load("/src/letter/director.ts");
    const configFor = (aspect: string) => {
      const letter = createLetter(["我想你了"], 20261129);
      letter.cityId = harbor ? "harbor-lights-v1" : "midnight-gold-v1";
      if (harbor) letter.theme = "harbor-lights";
      letter.textFit = "1";
      letter.camera.track = "2";
      letter.sender = "北";
      letter.aspectRatio = aspect;
      return aspect === "9:16" ? directLetter(letter).config : letterConfig(letter);
    };
    const settings = { quality: 0, reducedMotion: false, presentation: true };
    // The player: an engine on a canvas, drawn once the world stage is up.
    const player = async (aspect: string, w: number, h: number, ms = 12000) => {
      const canvas = document.createElement("canvas");
      canvas.width = w; canvas.height = h;
      const engine = new CityLightEngineImpl(canvas, true);
      await engine.load(configFor(aspect));
      engine.quality.level = 0;
      engine.renderAt(ms);
      for (let waited = 0; engine.rendererBackend !== "world" && !engine.worldFallback && waited < 60000; waited += 250) { await sleep(250); engine.renderAt(ms); }
      const backend = engine.rendererBackend;
      const url = canvas.toDataURL();
      engine.destroy();
      return { backend, url };
    };
    const exported = async (aspect: string, w: number, h: number, scale: 1 | 2 = 1, ms = 12000) =>
      (await renderFrameExportCanvas(configFor(aspect), ms, w, h, scale, settings)).toDataURL();
    const wide = await player("16:9", 640, 360);
    const wideExport = await exported("16:9", 640, 360);
    const twice = await exported("16:9", 640, 360, 2);
    const tall = await player("9:16", 360, 640);
    const tallExport = await exported("9:16", 360, 640);
    const second = await player("9:16", 360, 640, 20000);
    const secondExport = await exported("9:16", 360, 640, 1, 20000);
    // The production frame at the same size, with the world renderer off.
    disableWorld("test");
    const reference = await player("16:9", 640, 360);
    const referenceExport = await exported("16:9", 640, 360);
    return {
      secondBackend: second.backend, secondSame: second.url === secondExport, changed: second.url !== tall.url,
      wideBackend: wide.backend, wideSame: wide.url === wideExport, differsFromProduction: wideExport !== referenceExport,
      twiceSize: twice.length > wideExport.length, tallBackend: tall.backend, tallSame: tall.url === tallExport,
      referenceBackend: reference.backend, referenceSame: reference.url === referenceExport,
    };
  }, harbor);
  expect(r).toEqual({
    secondBackend: "world", secondSame: true, changed: true,
    wideBackend: "world", wideSame: true, differsFromProduction: true, twiceSize: true,
    tallBackend: "world", tallSame: true,
    referenceBackend: expect.not.stringMatching(/^world$/), referenceSame: true,
  });
});

test("a page that asks for another renderer never loads the world one for an export", async ({ page }) => {
  test.setTimeout(120_000);
  const requested: string[] = [];
  page.on("request", (q) => { if (/world\/(stage|renderer|track)/.test(q.url())) requested.push(q.url()); });
  await page.goto("/?renderer=2d");
  const r = await page.evaluate(async () => {
    const load = (path: string) => import(/* @vite-ignore */ path);
    const { CityLightEngineImpl } = await load("/src/engine/engine.ts");
    const { createLetter, letterConfig } = await load("/src/letter/document.ts");
    const letter = createLetter(["我想你了"], 20261129);
    letter.cityId = "midnight-gold-v1";
    letter.textFit = "1";
    letter.camera.track = "2";
    const canvas = document.createElement("canvas");
    canvas.width = 320; canvas.height = 180;
    const engine = new CityLightEngineImpl(canvas, true);
    try {
      await engine.load(letterConfig(letter));
      const world = await engine.prepareWorld();
      return { world, backend: engine.rendererBackend };
    } finally { engine.destroy(); }
  });
  expect(r.world).toBe(false);
  expect(r.backend).not.toBe("world");
  expect(requested).toEqual([]);
});

// The show recording is `canvas.captureStream()` of the player's canvas, and the
// world renderer is copied onto that canvas. Record the real player with the
// real MediaRecorder, decode the file, and ask which renderer each frame is
// closer to: the world frames at the same moments, or the production ones.
for (const harbor of [false, true]) test((harbor ? "harbor: " : "") + "a recording of the player holds the world renderer's frames", async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto("/?blueprints=0&renderer=world");
  test.skip(!await page.evaluate(() => !!document.createElement("canvas").getContext("webgl2")));
  const r = await page.evaluate(async (harbor) => {
    const load = (path: string) => import(/* @vite-ignore */ path);
    const { CityLightEngineImpl } = await load("/src/engine/engine.ts");
    const { Player } = await load("/src/app/player.ts");
    const { createLetter, letterConfig } = await load("/src/letter/document.ts");
    const { disableWorld } = await load("/src/engine/renderer/world/support.ts");
    const mime = ["video/webm;codecs=vp8", "video/webm;codecs=vp9", "video/webm"].find((m) => MediaRecorder.isTypeSupported(m));
    if (!mime) return { unsupported: true } as const;
    const letter = createLetter(["我想你了"], 20261129);
    letter.cityId = harbor ? "harbor-lights-v1" : "midnight-gold-v1";
    if (harbor) letter.theme = "harbor-lights";
    letter.textFit = "1";
    letter.camera.track = "2";
    letter.sender = "北";
    const cfg = letterConfig(letter);
    const sleep = (ms: number) => new Promise((res) => setTimeout(res, ms));
    const W = 160, H = 90;
    const small = (src: HTMLCanvasElement | HTMLVideoElement): Uint8ClampedArray => {
      const c = document.createElement("canvas");
      c.width = W; c.height = H;
      const g = c.getContext("2d")!;
      g.drawImage(src, 0, 0, W, H);
      return g.getImageData(0, 0, W, H).data;
    };
    const dist = (a: Uint8ClampedArray, b: Uint8ClampedArray) => {
      let s = 0;
      for (let i = 0; i < a.length; i += 4) s += Math.abs(a[i]! - b[i]!) + Math.abs(a[i + 1]! - b[i + 1]!) + Math.abs(a[i + 2]! - b[i + 2]!);
      return s / (a.length / 4) / 3;
    };

    const canvas = document.createElement("canvas");
    canvas.style.cssText = "width:640px;height:360px;display:block";
    document.body.appendChild(canvas);
    const player = new Player(canvas);
    await player.load(cfg);
    const engine = player.engine;
    for (let waited = 0; engine.rendererBackend !== "world" && waited < 60000; waited += 250) { await sleep(250); engine.renderAt(12000); }
    const start = engine.rendererBackend;
    engine.seek(12000);
    const stream = canvas.captureStream(30), rec = new MediaRecorder(stream, { mimeType: mime });
    // A busy machine draws more frames than reach the stream. Count those that
    // do, as far apart as they are picked from the file below.
    let caught = 0;
    const track = stream.getVideoTracks()[0]!.clone(), reader = new (window as any).MediaStreamTrackProcessor({ track }).readable.getReader();
    void (async () => {
      for (let last = -Infinity;;) {
        const { value, done } = await reader.read();
        if (done) return;
        if (value.timestamp - last >= 400_000) { last = value.timestamp; caught++; }
        value.close();
      }
    })();
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    const stopped = new Promise<void>((res) => { rec.onstop = () => res(); });
    // Which moments the player really drew while the file was being made.
    const from = engine.elapsedMs, drawn = [from], draw = engine.renderAt;
    engine.renderAt = (t: number) => { drawn.push(t); draw.call(engine, t); };
    player.play();
    rec.start(250);
    const during: string[] = [];
    // Four seconds, or on through the letter until there is enough to look at.
    for (let i = 0; i < 16 || (caught < 6 && engine.elapsedMs < engine.durationMs - 1000); i++) { await sleep(250); during.push(engine.rendererBackend); }
    const to = engine.elapsedMs;
    rec.stop();
    await stopped;
    track.stop();
    player.pause();
    delete engine.renderAt;
    const blob = new Blob(chunks, { type: mime });

    // Play the file back and keep a few frames.
    const video = document.createElement("video");
    video.muted = true;
    video.src = URL.createObjectURL(blob);
    const frames: Uint8ClampedArray[] = [];
    await new Promise<void>((done) => {
      let last = -1;
      const tick = (_n: number, meta: { mediaTime: number }) => {
        if (meta.mediaTime - last >= 0.4) { last = meta.mediaTime; frames.push(small(video)); }
        (video as any).requestVideoFrameCallback(tick);
      };
      (video as any).requestVideoFrameCallback(tick);
      video.onended = () => done();
      video.onerror = () => done();
      void video.play().catch(() => done());
      setTimeout(done, 45000);
    });

    // Reference frames for what was recorded, drawn by each renderer: the drawn
    // moments, at most ten a second. A slow machine records a longer span, so a
    // fixed step would cost it the square of its frame time.
    const times: number[] = [];
    for (const t of drawn) if (!times.length || t - times[times.length - 1]! >= 100) times.push(t);
    const world = times.map((t) => { engine.renderAt(t); return small(canvas); });
    const worldRefs = times.map(() => engine.rendererBackend);
    disableWorld("test");
    const c2 = document.createElement("canvas");
    c2.width = 640; c2.height = 360;
    const e2 = new CityLightEngineImpl(c2, true);
    await e2.load(cfg);
    const prod = times.map((t) => { e2.renderAt(t); return small(c2); });
    const prodBackend = e2.rendererBackend;
    e2.destroy();
    player.engine.destroy();

    const nearest = (f: Uint8ClampedArray, refs: Uint8ClampedArray[]) => Math.min(...refs.map((g) => dist(f, g)));
    return {
      unsupported: false,
      start, during, bytes: blob.size, span: [from, to], prodBackend, worldRefs: [...new Set(worldRefs)],
      refGap: world.map((w, i) => dist(w, prod[i]!)),
      toWorld: frames.map((f) => nearest(f, world)),
      toProd: frames.map((f) => nearest(f, prod)),
    };
  }, harbor);
  test.skip(r.unsupported, "no MediaRecorder WebM support");
  if (r.unsupported) return;
  expect(r.start).toBe("world");
  expect(r.during.every((b) => b === "world")).toBe(true);
  expect(r.worldRefs).toEqual(["world"]);
  expect(r.prodBackend).not.toBe("world");
  expect(r.bytes).toBeGreaterThan(1000);
  expect(r.toWorld.length).toBeGreaterThanOrEqual(3);
  // The two renderers must be told apart at this size, or the test proves nothing.
  expect(Math.min(...r.refGap)).toBeGreaterThan(2);
  for (let i = 0; i < r.toWorld.length; i++) expect(r.toWorld[i]!).toBeLessThan(r.toProd[i]! / 2);
});
