import { expect, test, type Page } from "@playwright/test";
import { readBackend, recordBackend } from "./u30a-baseline";
import { letterShow } from "../../experiments/u26f-world-city/show";
import { LAYOUTS } from "../../experiments/u26f-world-city/layouts";
import { encodeShowConfig } from "../../src/sharing/codec/codec";

// U26i: the world renderer as every blueprint letter's first choice. These run
// on a software rasterizer, so they cover behaviour, never speed: a GPU's cost
// is played in through `gpuMs`, and its name through `gpuName`.

/** The rasterizer here answers with a GPU's name; everything else is real. */
async function gpuName(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const own = WebGL2RenderingContext.prototype.getParameter;
    WebGL2RenderingContext.prototype.getParameter = function (this: WebGL2RenderingContext, name: number) {
      return name === 0x9246 || name === this.RENDERER ? "ANGLE (Test GPU)" : own.call(this, name);
    };
  });
}

/** Shared page-side helpers, installed as `window.u26i`. */
async function open(page: Page, query: string): Promise<void> {
  // The page is only a host. A home page in world space would share the one
  // GPU with the engines under test, so it stays in the skyline.
  await page.goto("/?blueprints=0" + query.replace("?", "&"));
  test.skip(!await page.evaluate(() => !!document.createElement("canvas").getContext("webgl2")));
  await page.evaluate(async () => {
    const load = (path: string) => import(/* @vite-ignore */ path);
    const { CityLightEngineImpl } = await load("/src/engine/engine.ts");
    const { letterShow, LAYOUTS } = await load("/experiments/u26f-world-city/show.ts");
    const support = await load("/src/engine/renderer/world/support.ts");
    const make = async (w: number, h: number, cfg: unknown) => {
      const canvas = document.createElement("canvas");
      canvas.width = w; canvas.height = h;
      const engine = new CityLightEngineImpl(canvas, true);
      await engine.load(cfg);
      return { canvas, engine, at: (ms: number) => { engine.renderAt(ms); return canvas.toDataURL(); } };
    };
    const pixels = (c: HTMLCanvasElement) => c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
    const gap = (a: Uint8ClampedArray, b: Uint8ClampedArray) => {
      let s = 0;
      for (let i = 0; i < a.length; i += 4) s += Math.abs(a[i]! - b[i]!) + Math.abs(a[i + 1]! - b[i + 1]!) + Math.abs(a[i + 2]! - b[i + 2]!);
      return s / (a.length / 4) / 3;
    };
    (window as any).u26i = { load, make, letterShow, LAYOUTS, support, pixels, gap };
  });
}

test("the first frame after loading is already the world city's, and nothing else was prepared", async ({ page }) => {
  await open(page, "?renderer=world");
  const r = await page.evaluate(async () => {
    const { make, letterShow, LAYOUTS } = (window as any).u26i;
    const a = await make(640, 360, letterShow("16:9", false, LAYOUTS.gold));
    const early = a.engine.lastFrame;
    a.at(12000);
    const first = { backend: a.engine.rendererBackend, stats: a.engine.rendererStats, builds: a.engine.world.rebuilds };
    // Editing the letter loads it again: the same GL renderer goes on.
    await a.engine.load(letterShow("9:16", false, LAYOUTS.moon));
    a.engine.renderAt(12000);
    const again = { backend: a.engine.rendererBackend, builds: a.engine.world.rebuilds };
    a.engine.destroy();
    return { early, first, again };
  });
  expect(r.early).toBeNull();
  expect(r.first.backend).toBe("world");
  expect(r.first.stats).toMatchObject({ staticBuilds: 0, structureBuilds: 0, framesDrawn: 1 });
  expect(r.again).toEqual({ backend: "world", builds: r.first.builds });
});

test("the GPU gets ready where nobody waits for it, once per city", async ({ page }) => {
  await page.addInitScript(() => {
    const own = WebGL2RenderingContext.prototype.drawElementsInstanced;
    (window as any).cityDraws = 0;
    WebGL2RenderingContext.prototype.drawElementsInstanced = function (this: WebGL2RenderingContext, ...args: Parameters<typeof own>) {
      (window as any).cityDraws++;
      return own.apply(this, args);
    };
  });
  await open(page, "?renderer=world");
  const r = await page.evaluate(async () => {
    const { make, letterShow, LAYOUTS } = (window as any).u26i;
    const draws = async (what: () => unknown) => { const before = (window as any).cityDraws; await what(); return (window as any).cityDraws - before; };
    let a: any;
    // Drivers finish their programs at the first draw: that one is made, and
    // waited for, before the show is handed over.
    const first = await draws(async () => { a = await make(640, 360, letterShow("16:9", false, LAYOUTS.gold)); });
    const frame = await draws(() => a.at(12000));
    const edit = await draws(() => a.engine.load(letterShow("9:16", false, LAYOUTS.gold)));
    const other = await draws(() => a.engine.load(letterShow("16:9", false, LAYOUTS.moon)));
    a.engine.destroy();
    return { first, frame, edit, other };
  });
  expect(r.frame).toBeGreaterThan(0);
  expect(r).toEqual({ first: r.frame, frame: r.frame, edit: 0, other: r.frame });
});

test("U30a · a blueprint without WebGL2 is a capability fallback", async ({ page, baseURL }) => {
  await page.addInitScript(() => { Reflect.deleteProperty(window, "WebGL2RenderingContext"); });
  const encoded = await encodeShowConfig(letterShow("16:9", false, LAYOUTS.gold));
  const url = new URL("/#p=" + encodeURIComponent(encoded), baseURL);
  await page.evaluate(link => location.replace(link), url.href);
  await expect(page.locator("#stage")).toHaveAttribute("data-renderer", "canvas2d", { timeout: 30_000 });
  const row = await readBackend(page);
  expect(row).toEqual({ backend: "canvas2d", world: "no-webgl2", gl: "no-webgl2" });
  await test.info().attach("u30a-backend.json", {
    body: JSON.stringify(row, null, 2), contentType: "application/json",
  });
});

test("the default refuses a software rasterizer before compiling anything and leaves the show to production", async ({ page }) => {
  await page.addInitScript(() => {
    const own = WebGL2RenderingContext.prototype.compileShader;
    WebGL2RenderingContext.prototype.compileShader = function (this: WebGL2RenderingContext, s: WebGLShader) {
      (window as any).compiled = ((window as any).compiled ?? 0) + 1;
      return own.call(this, s);
    };
  });
  await open(page, "");
  const software = await page.evaluate(async () => {
    const { softwareRasterizer } = await (window as any).u26i.load("/src/engine/renderer/gl/softwareGpu.ts");
    return softwareRasterizer(document.createElement("canvas").getContext("webgl2"));
  });
  test.skip(!software, "this machine has a GPU");
  const r = await page.evaluate(async () => {
    const { make, letterShow } = (window as any).u26i;
    const a = await make(640, 360, letterShow());
    a.at(12000);
    const out = { backend: a.engine.rendererBackend, why: a.engine.worldFallback, drawn: a.engine.rendererStats.framesDrawn, compiled: (window as any).compiled ?? 0 };
    a.engine.destroy();
    return out;
  });
  expect(r.backend).not.toBe("world");
  expect(r.why).toContain("software rasterizer");
  expect((await recordBackend(r.backend, r.why)).world).toBe("software-rasterizer");
  expect(r.drawn).toBeGreaterThan(0);
  expect(r.compiled).toBe(0);
});

for (const query of ["", "?renderer=world-auto"]) test(`${query || "no parameter"}: a GPU draws every blueprint city in world space, and adapts`, async ({ page }) => {
  // Six cities load one after another, each trying out frames of writing to
  // choose its resolution. A rasterizer on a busy machine needs over 30 s.
  test.setTimeout(90_000);
  await gpuName(page);
  await open(page, query);
  const r = await page.evaluate(async () => {
    const { make, letterShow, LAYOUTS, support } = (window as any).u26i;
    const out: any[] = [];
    for (const layout of Object.keys(LAYOUTS)) {
      const a = await make(480, 270, letterShow("16:9", false, LAYOUTS[layout]));
      a.at(12000);
      out.push([layout, a.engine.rendererBackend, a.engine.worldFallback]);
      a.engine.destroy();
    }
    return { out, wants: support.wantsWorld(), explicit: support.worldExplicit() };
  });
  expect(r.wants).toBe(true);
  expect(r.explicit).toBe(false);
  expect(r.out.length).toBeGreaterThanOrEqual(6);
  for (const [layout, backend, why] of r.out) expect({ layout, backend, why }).toEqual({ layout, backend: "world", why: null });
});

test("a slow GPU gets fewer pixels first, a pinned quality holds, and only then is the show handed over", async ({ page }) => {
  // Some twenty frames of 1080p. The same test takes a rasterizer half a minute
  // on one CI machine and over two on another.
  test.setTimeout(240_000);
  await open(page, "?renderer=world");
  const r = await page.evaluate(async () => {
    const { make, letterShow, support, pixels, gap } = (window as any).u26i;
    const a = await make(1920, 1080, letterShow());
    support.setWorldExplicit(false);
    let ms = 14;
    Object.defineProperty(a.engine.world, "gpuMs", { get: () => ms });
    const { gl } = await (window as any).u26i.load("/src/engine/renderer/world/gpu.ts").then((m: any) => m.currentGpu().renderer);
    const buffer = () => [gl.drawingBufferWidth, gl.drawingBufferHeight];
    const frames = (n: number) => { for (let i = 0; i < n && a.engine.rendererBackend === "world"; i++) a.engine.noteFrameDuration(3); };
    a.engine.renderAt(12000);
    // Seen from afar, where only the picture itself is left.
    const small = () => {
      const c = document.createElement("canvas");
      c.width = 192; c.height = 108;
      const ctx = c.getContext("2d")!;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(a.canvas, 0, 0, 192, 108);
      return pixels(c);
    };
    const sharp = pixels(a.canvas), whole = small();
    frames(300); a.engine.renderAt(12000);
    const full = { buffer: buffer(), level: a.engine.quality.level };
    ms = 40;
    frames(60); a.engine.renderAt(12000);
    const less = { buffer: buffer(), level: a.engine.quality.level, backend: a.engine.rendererBackend, softer: gap(sharp, pixels(a.canvas)), gap: gap(whole, small()) };
    a.engine.qualityPin = 0;
    a.engine.renderAt(12000);
    const pinned = { buffer: buffer(), same: gap(sharp, pixels(a.canvas)) };
    a.engine.qualityPin = null;
    ms = 90;
    for (let i = 0; i < 40 && a.engine.rendererBackend === "world"; i++) { frames(20); a.engine.renderAt(12000); }
    const gone = { backend: a.engine.rendererBackend, why: a.engine.worldFallback };
    a.engine.destroy();
    return { full, less, pinned, gone };
  });
  expect(r.full).toEqual({ buffer: [1920, 1080], level: 0 });
  expect(r.less.backend).toBe("world");
  // 40 ms needs a quarter of the pixels to come under budget: one move.
  expect(r.less.buffer).toEqual([960, 540]);
  expect(r.less.level).toBe(2);
  // Softer, but the same picture.
  expect(r.less.softer).toBeGreaterThan(0);
  // The waterfront's fine detail costs 2.0; half a second of play changes 4.3,
  // the letter's next page 17.
  expect(r.less.gap).toBeLessThan(2.5);
  expect(r.pinned).toEqual({ buffer: [1920, 1080], same: 0 });
  expect(r.gone.backend).not.toBe("world");
  expect(r.gone.why).toBe("frames stayed slow");
  expect((await recordBackend(r.gone.backend, r.gone.why)).world).toBe("slow-frames");
});

test("a playing show dissolves from one renderer into the other", async ({ page }) => {
  test.setTimeout(90_000);
  await open(page, "?renderer=world");
  const r = await page.evaluate(async () => {
    const { make, letterShow, support, pixels, gap } = (window as any).u26i;
    const a = await make(480, 270, letterShow());
    // Freeze the clock the dissolve and the show both read.
    const real = performance.now.bind(performance);
    let now = real();
    performance.now = () => now;
    try {
      a.engine.seek(12000); a.engine.play();
      a.engine.renderAt(12000);
      const world = pixels(a.canvas);
      support.disableWorld("test");
      a.engine.renderAt(12000);
      const start = gap(world, pixels(a.canvas));
      now += 300; a.engine.renderAt(12000);
      const middle = gap(world, pixels(a.canvas));
      now += 400; a.engine.renderAt(12000);
      const end = gap(world, pixels(a.canvas)), last = a.canvas.toDataURL();
      now += 400; a.engine.renderAt(12000);
      const settled = last === a.canvas.toDataURL();
      // Pausing in the middle of the way back shows one renderer's frame.
      support.resetWorldSupport();
      await a.engine.load(letterShow());
      a.engine.seek(12000); a.engine.play(); a.engine.renderAt(12000);
      const back = a.engine.rendererBackend;
      support.disableWorld("test");
      a.engine.renderAt(12000);
      now += 300; a.engine.renderAt(12000);
      a.engine.pause();
      const paused = a.canvas.toDataURL();
      a.engine.renderAt(a.engine.elapsedMs);
      return { start, middle, end, settled, back, paused: paused === a.canvas.toDataURL(), backend: a.engine.rendererBackend };
    } finally { performance.now = real; a.engine.destroy(); }
  });
  expect(r.backend).not.toBe("world");
  expect(r.start).toBeLessThan(1);
  expect(r.middle).toBeGreaterThan(r.start);
  expect(r.middle).toBeLessThan(r.end);
  expect(r.settled).toBe(true);
  expect(r.back).toBe("world");
  expect(r.paused).toBe(true);
});

for (const layout of ["gold", "harbor", "moon"] as const) test(`${layout}: any weather is a pure function of time, stands still under reduced motion and leaves the letter readable`, async ({ page }) => {
  test.setTimeout(240_000);
  await open(page, "?renderer=world");
  const at = 15000;
  const r = await page.evaluate(async ({ layout, at }) => {
    const { make, letterShow, LAYOUTS, load } = (window as any).u26i;
    const { messagePanePairs, paneContrast } = await load("/tests/e2e/paneContrast.ts");
    const out: any[] = [];
    let clear = "";
    for (const kind of ["clear", "light-rain", "heavy-rain", "snow", "fog"]) {
      const cfg = letterShow("16:9", false, LAYOUTS[layout]);
      cfg.weather = { kind, intensity: 1 };
      const a = await make(1280, 720, cfg);
      const first = a.at(at), later = a.at(at + 500), again = a.at(at);
      if (kind === "clear") clear = first;
      const { currentGpu } = await load("/src/engine/renderer/world/gpu.ts");
      const { data } = a.canvas.getContext("2d").getImageData(0, 0, 1280, 720);
      const { renderer } = currentGpu();
      // The world city lays the same page out on its own facades.
      const { CityLightEngineImpl } = await load("/src/engine/engine.ts");
      const { worldConfig } = await load("/src/engine/renderer/world/world.ts");
      const { createTrack, scriptFrom } = await load("/src/engine/renderer/world/track.ts");
      const { blueprintFor } = await load("/src/engine/city/blueprints.ts");
      const e = new CityLightEngineImpl(undefined, true);
      await e.load(worldConfig(cfg));
      const track = createTrack(renderer.world, scriptFrom(e, blueprintFor(cfg.city.layout)));
      const placements = e.frameAt(at).unit.map.placements;
      const rects = new Map(renderer.paneRects(track, at, placements.map((p: any) => `${p.buildingId}:${p.row}:${p.col}`)));
      out.push({ kind, score: paneContrast({ w: 1280, h: 720, d: data }, messagePanePairs(placements, rects)), backend: a.engine.rendererBackend, seek: first === again, moves: first !== later,
        differs: first !== clear });
      e.destroy();
      a.engine.destroy();
    }
    const still: boolean[] = [];
    for (const kind of ["heavy-rain", "snow"]) {
      const cfg = letterShow("16:9", true, LAYOUTS[layout]);
      cfg.weather = { kind, intensity: 1 };
      const dry = letterShow("16:9", true, LAYOUTS[layout]);
      dry.weather = { kind: "clear", intensity: 0 };
      // Only the drops: what else moves in this city moves in both.
      const a = await make(480, 270, cfg), b = await make(480, 270, dry);
      const drops = (ms: number) => { a.engine.renderAt(ms); b.engine.renderAt(ms);
        const p = (window as any).u26i.pixels(a.canvas), q = (window as any).u26i.pixels(b.canvas);
        return p.reduce((s: number, v: number, i: number) => s + Math.abs(v - q[i]!), 0) / p.length; };
      const x = drops(at), y = drops(at + 700);
      still.push(x > 0 && Math.abs(x - y) < x * .02);
      a.engine.destroy(); b.engine.destroy();
    }
    return { out, still };
  }, { layout, at });
  const clear = r.out[0].score;
  expect(clear.count).toBeGreaterThan(50);
  for (const s of r.out) {
    expect({ kind: s.kind, backend: s.backend, seek: s.seek, moves: s.moves }).toEqual({ kind: s.kind, backend: "world", seek: true, moves: true });
    if (s.kind !== "clear") expect(s.differs, s.kind).toBe(true);
    expect(s.score.mean, s.kind).toBeGreaterThan(clear.mean * .85);
    expect(s.score.coverage, s.kind).toBeGreaterThan(clear.coverage * .95);
  }
  expect(r.still).toEqual([true, true]);
});

test("a word too long for the towers blooms whole in the sky of every frame shape", async ({ page }) => {
  test.setTimeout(120_000);
  await open(page, "?renderer=world");
  const r = await page.evaluate(async () => {
    const { make, letterShow, LAYOUTS } = (window as any).u26i;
    const out: any[] = [];
    for (const [layout, aspect, w, h] of [["gold", "16:9", 640, 360], ["harbor", "9:16", 360, 640], ["neon", "1:1", 400, 400], ["noir", "4:5", 400, 500]] as [string, string, number, number][]) {
      const cfg = letterShow(aspect, false, LAYOUTS[layout]);
      cfg.scenes = [{ text: "Congratulations" }];
      Object.assign(cfg.playback, { mode: "per-char", latinUnits: "word", holdMs: 5000 });
      const a = await make(w, h, cfg);
      const ms = a.engine.openingMs + 4500;
      const shot = a.at(ms);
      const lit = (ms: number) => { a.engine.renderAt(ms); const d = (window as any).u26i.pixels(a.canvas); return Array.from({ length: w * h }, (_, i) => d[i * 4]! + d[i * 4 + 1]! + d[i * 4 + 2]!); };
      const word = lit(ms), dark = lit(a.engine.openingMs - 1);
      const band = a.engine.textExtent();
      // Pixels the word lights, over the same sky without it.
      let inside = 0, outside = 0;
      for (let y = 0; y < h * band.bottom; y++) for (let x = 0; x < w; x++) {
        if (word[y * w + x]! - dark[y * w + x]! < 240) continue;
        const u = x / w, v = y / h;
        if (u >= band.left - .01 && u <= band.right + .01 && v >= band.top - .01) inside++; else outside++;
      }
      out.push({ aspect, kind: a.engine.units[0].kind, backend: a.engine.rendererBackend, seek: shot === a.at(ms), band, inside: inside / (w * h), outside: outside / inside });
      a.engine.destroy();
    }
    return out;
  });
  for (const s of r) {
    expect(s, s.aspect).toMatchObject({ kind: "firework", backend: "world", seek: true });
    // Not zero: the camera has moved since, and a star may twinkle.
    expect(s.outside, s.aspect).toBeLessThan(.03);
    expect(s.inside, s.aspect).toBeGreaterThan(.002);
    expect(Math.min(s.band.left, s.band.top, 1 - s.band.right), s.aspect).toBeGreaterThan(.01);
  }
});

for (const aspect of ["9:16", "16:9"] as const) test(`a phone reads the ${aspect} letter clear of its controls`, async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/?renderer=world#p=" + encodeURIComponent(await encodeShowConfig(letterShow(aspect, false, LAYOUTS.gold))));
  test.skip(!await page.evaluate(() => !!document.createElement("canvas").getContext("webgl2")));
  await expect(page.locator("#loadingOverlay")).toHaveClass(/\bhidden\b/, { timeout: 60_000 });
  const stage = page.locator("#stage");
  await expect(stage).toHaveAttribute("data-renderer", "world");
  await expect(stage).toHaveAttribute("data-text-band", /,/);
  const g = await page.evaluate(() => {
    const s = document.getElementById("stage")!.getBoundingClientRect();
    const [top, bottom, left, right] = document.getElementById("stage")!.dataset.textBand!.split(",").map(Number) as [number, number, number, number];
    return {
      bleed: document.body.classList.contains("play-bleed"),
      left: s.x + left * s.width, right: s.x + right * s.width, top: s.y + top * s.height, bottom: s.y + bottom * s.height,
      header: document.getElementById("playLetterHeader")!.getBoundingClientRect().bottom,
      chrome: document.getElementById("playChrome")!.getBoundingClientRect().top,
    };
  });
  expect(g.bleed).toBe(true);
  expect(g.left).toBeGreaterThanOrEqual(0);
  expect(g.right).toBeLessThanOrEqual(390);
  expect(g.top).toBeGreaterThanOrEqual(g.header - 1);
  expect(g.bottom).toBeLessThanOrEqual(g.chrome + 1);
  // The world's bright sky goes on above a wide letter without stripes: rows
  // change evenly (each averaged over the screen, so a star hardly counts).
  if (aspect === "16:9") {
    const kinks = await page.evaluate(() => {
      const bleed = document.getElementById("playBleed") as HTMLCanvasElement, w = bleed.width;
      const h = Math.round(document.getElementById("stage")!.getBoundingClientRect().y);
      const { data } = bleed.getContext("2d")!.getImageData(0, 0, w, h);
      const rows = Array.from({ length: h }, (_, y) => { let s = 0; for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) s += data[(y * w + x) * 4 + c]!; return s / w / 3; });
      return rows.slice(1, -1).map((v, i) => Math.abs(rows[i]! - 2 * v + rows[i + 2]!));
    });
    expect(kinks.length).toBeGreaterThan(50);
    expect(Math.max(...kinks)).toBeLessThan(1.5);
  }
});

test("a recipient on a GPU opens a blueprint letter in world space and any other letter as before", async ({ page }) => {
  // Two letters load in full, half a minute to over a minute and a half.
  test.setTimeout(180_000);
  await gpuName(page);
  const chunks: string[] = [];
  page.on("request", (q) => { if (/world\/stage/.test(q.url())) chunks.push(q.url()); });
  const plain = letterShow("16:9", false, LAYOUTS.gold);
  plain.city = { layout: "skyline", buildingCount: plain.city.buildingCount };
  delete plain.camera.track;
  const show = async (cfg: typeof plain): Promise<string | null> => {
    await page.goto("about:blank");
    await page.goto("/#p=" + encodeURIComponent(await encodeShowConfig(cfg)));
    await expect(page.locator("#loadingOverlay")).toHaveClass(/\bhidden\b/, { timeout: 60_000 });
    await expect(page.locator("#stage")).toHaveAttribute("data-renderer", /./);
    return page.locator("#stage").getAttribute("data-renderer");
  };
  expect(await show(plain)).not.toBe("world");
  expect(chunks).toEqual([]);
  test.skip(!await page.evaluate(() => !!document.createElement("canvas").getContext("webgl2")));
  expect(await show(letterShow("16:9", false, LAYOUTS.gold))).toBe("world");
  expect(chunks.length).toBeGreaterThan(0);
});
