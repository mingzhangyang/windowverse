import { expect, test } from "@playwright/test";

// The camera creeps by less than a pixel a frame. Cornices, rails, lamp posts
// and the edges of towers must not blink along their length while it does.
// Each frame is held against the mean of four drawn half a pixel apart, close to
// the picture with every edge exactly where it belongs. What is left is
// averaged along lines, and may not change from frame to frame.
const CITIES = {
  // Share of the picture, in per cent, where a line across or down changes by
  // more than 2 of 255. Behind each the values when this was written and, in
  // brackets, those of one sample to a pixel.
  "midnight-gold-v1": [2, 5.5], // .8 3.1 (4.7 9.9)
  "winter-letter-v1": [2, 1.5], // .5 .3 (7.2 4.7)
  "harbor-lights-v1": [3, 2.5], // 2.0 1.3 (4.4 4.6)
  "moonlit-city-v1": [7, 7], // 5.0 5.5 (10.8 8.4)
  "neon-future-v1": [8, 14], // 4.5 9.6 (14.0 23.2)
  "minimal-noir-v1": [.5, 1], // 0 .2, its camera stands still
} as const;
for (const [city, [across, down]] of Object.entries(CITIES)) test(`${city}: long thin lines keep their light`, async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto("/?blueprints=0&renderer=world");
  test.skip(!await page.evaluate(() => !!document.createElement("canvas").getContext("webgl2")));
  const share = await page.evaluate(async (city) => {
    const load = (path: string) => import(/* @vite-ignore */ path);
    const { CityLightEngineImpl } = await load("/src/engine/engine.ts");
    const { createLetter, letterConfig } = await load("/src/letter/document.ts");
    const { currentGpu } = await load("/src/engine/renderer/world/gpu.ts");
    const letter = createLetter(["我想你了"], 20261129);
    letter.cityId = city; letter.theme = city.replace(/-v1$/, ""); letter.textFit = "1"; letter.camera.track = "2"; letter.sender = "北";
    const [W, H] = [480, 270], N = W * H, canvas = document.createElement("canvas");
    [canvas.width, canvas.height] = [W, H];
    const engine = new CityLightEngineImpl(canvas, true);
    try {
      await engine.load({ ...letterConfig(letter), aspectRatio: "16:9" });
      if (!await engine.prepareWorld()) throw Error(engine.worldFallback);
      engine.renderAt(17000);
      const { renderer, scene, canvas: drawn } = currentGpu(), { engine: inner, track } = scene;
      renderer.resize(W, H);
      if (drawn.width !== W || drawn.height !== H) throw Error("not at the size asked for");
      const ctx = Object.assign(document.createElement("canvas"), { width: W, height: H }).getContext("2d", { willReadFrequently: true })!;
      const add = (ms: number, x: number, y: number, k: number, to: Float32Array) => {
        const view = Object.assign((cam: { shift: number[] }, aspect: number, at: number) => {
          track(cam, aspect, at);
          cam.shift[0]! += 2 * x / W; cam.shift[1]! += 2 * y / H;
          return cam;
        }, { spot: track.spot, sky: track.sky });
        renderer.draw(inner.frameAt(ms, scene.entrance).frame, ms, view, false, { kind: "clear", intensity: 0 });
        ctx.drawImage(drawn, 0, 0);
        const px = ctx.getImageData(0, 0, W, H).data;
        for (let i = 0, j = 0; j < N; i += 4, j++) to[j]! += k * (.2126 * px[i]! + .7152 * px[i + 1]! + .0722 * px[i + 2]!);
      };
      // The mean over w × h pixels around each.
      const box = (v: Float32Array, w: number, h: number) => {
        const pass = (from: Float32Array, r: number, step: number, rows: number, row: number, count: number) => {
          const out = new Float32Array(N);
          for (let a = 0; a < rows; a++) for (let b = 0, sum = 0; b < count + r; b++) {
            if (b < count) sum += from[a * row + b * step]!;
            if (b > 2 * r) sum -= from[a * row + (b - 2 * r - 1) * step]!;
            if (b >= r) out[a * row + (b - r) * step] = sum / (2 * r + 1);
          }
          return out;
        };
        return pass(pass(v, w >> 1, 1, H, W, W), h >> 1, W, W, 1, H);
      };
      const FRAMES = 4, sums = [0, 1].map(() => [new Float32Array(N), new Float32Array(N)] as const);
      for (let f = 0; f < FRAMES; f++) {
        const ms = 14000 + 150 * f, off = new Float32Array(N);
        add(ms, 0, 0, 1, off);
        for (const x of [-.25, .25]) for (const y of [-.25, .25]) add(ms, x, y, -1 / 4, off);
        [box(off, 31, 5), box(off, 5, 31)].forEach((v, k) => v.forEach((x, i) => { sums[k]![0][i]! += x / FRAMES; sums[k]![1][i]! += x * x / FRAMES; }));
      }
      return sums.map(([mean, square]) => 100 * mean.filter((m, i) => square[i]! - m * m > 4).length / N);
    } finally { engine.destroy(); }
  }, city);
  expect(share[0], "lines across").toBeLessThan(across);
  expect(share[1], "lines down").toBeLessThan(down);
});
