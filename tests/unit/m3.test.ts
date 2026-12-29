import { describe, it, expect, vi, onTestFinished } from "vitest";
import { createCanvas } from "@napi-rs/canvas";
import { CityLightEngineImpl } from "../../src/engine/engine";
import * as painter from "../../src/engine/renderer/painting/support";
import { createDefaultShowConfig } from "../../src/engine/config/showConfig";
import type { ShowConfig } from "../../src/engine/config/showConfig";
import { setCanvasFactory } from "../../src/engine/renderer/canvasFactory";
import { CanvasRenderer, type FrameResult } from "../../src/engine/renderer/renderer";
import { THEMES, THEME_IDS, getTheme } from "../../src/engine/themes/themes";
import {
  CAMERA_MODES,
  cameraAt,
  layerTransform,
  transformBounds,
  fitLayerTransformToBounds,
} from "../../src/engine/renderer/camera";
import {
  buildWeatherField,
  weatherParticlesAt,
  weatherObscuration,
  FOG_MAX_ALPHA,
  DISPLAY_WEATHER_ALPHA,
  resolveWeather,
  type WeatherField,
} from "../../src/engine/renderer/weather";
import { encodeShowConfig, decodeShowConfig } from "../../src/sharing/codec/codec";
import { getPreset } from "../../src/engine/animation/presets";

setCanvasFactory((w, h) => createCanvas(w, h));

/** a CSS color: #rrggbb, or rgb()/rgba() for tints that carry alpha */
const COLOR_RE = /^(#[0-9a-f]{6}|rgba\(\d+,\d+,\d+,[\d.]+\)|rgb\(\d+,\d+,\d+\))$/i;

/** the engine's renderer is private by design; tests reach it via this cast */
function rendererOf(engine: CityLightEngineImpl) {
  return (engine as unknown as { renderer: import("../../src/engine/renderer/renderer").CanvasRenderer }).renderer;
}

const W = 1280;
const H = 720;

function lum(r: number, g: number, b: number): number {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

interface SampledImage {
  data: Uint8ClampedArray;
  width: number;
}

function sampleCenter(img: SampledImage, x: number, y: number): number {
  const cx = Math.max(1, Math.min(img.width - 2, Math.round(x)));
  const cy = Math.max(1, Math.min(H - 2, Math.round(y)));
  let sum = 0;
  let n = 0;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const i = ((cy + dy) * img.width + (cx + dx)) * 4;
      sum += lum(img.data[i]!, img.data[i + 1]!, img.data[i + 2]!);
      n++;
    }
  }
  return sum / n;
}

async function renderEngine(patch: Partial<ShowConfig>, t: number) {
  const canvas = createCanvas(W, H);
  const engine = new CityLightEngineImpl(canvas as never);
  const base = createDefaultShowConfig();
  const cfg: ShowConfig = { ...base, ...patch, seed: 42 };
  if (patch.playback) cfg.playback = { ...base.playback, ...patch.playback };
  if (patch.weather) cfg.weather = { ...base.weather, ...patch.weather };
  if (patch.camera) cfg.camera = { ...base.camera, ...patch.camera };
  await engine.load(cfg);
  engine.renderAt(t);
  const grab = (): SampledImage => {
    const ctx = (canvas as never as { getContext: (k: string) => never }).getContext("2d") as {
      getImageData: (x: number, y: number, w: number, h: number) => { data: Uint8ClampedArray };
    };
    return { data: ctx.getImageData(0, 0, W, H).data, width: W };
  };
  return { engine, canvas, img: grab(), grab };
}

function textAmbientMeans(engine: CityLightEngineImpl, img: SampledImage) {
  const rects = rendererOf(engine).litScreenRects(engine.lastFrame!);
  const text = rects.filter((r) => r.isText);
  const ambient = rects.filter((r) => !r.isText);
  const mean = (rs: typeof rects) =>
    rs.length === 0 ? 0 : rs.reduce((s, r) => s + sampleCenter(img, r.x + r.w / 2, r.y + r.h / 2), 0) / rs.length;
  return { textMean: mean(text), ambientMean: mean(ambient), textRects: text };
}

describe("M3 themes (§9)", () => {
  it("defines exactly the eight themes, each resolving every required field", () => {
    expect(THEMES.map((t) => t.id)).toEqual([...THEME_IDS]);
    for (const theme of THEMES) {
      expect(theme.nameZh.length).toBeGreaterThan(0);
      expect(theme.nameEn.length).toBeGreaterThan(0);
      for (const c of [theme.sky.top, theme.sky.upper, theme.sky.horizon, theme.sky.bottom]) {
        expect(c).toMatch(/^#[0-9a-f]{6}$/i);
      }
      expect(theme.stars.count).toBeGreaterThanOrEqual(0);
      expect(theme.moon.radius).toBeGreaterThan(0);
      expect(theme.clouds.count).toBeGreaterThanOrEqual(0);
      expect(theme.haze.alpha).toBeGreaterThanOrEqual(0);
      expect(theme.water.band).toBeGreaterThan(0);
      expect(theme.water.band).toBeLessThan(0.5);
      expect(theme.water.reflectionAlpha).toBeGreaterThan(0);
      expect(theme.water.squash).toBeGreaterThan(0);
      expect(theme.water.squash).toBeLessThanOrEqual(1);
      for (const mat of ["glass", "concrete", "metal"] as const) {
        const m = theme.materials[mat];
        expect(m.top).toMatch(/^#[0-9a-f]{6}$/i);
        expect(m.bottom).toMatch(/^#[0-9a-f]{6}$/i);
        // glass/overlay are tints that may carry their own alpha (rgba())
        expect(m.glass).toMatch(COLOR_RE);
        expect(m.overlay).toMatch(COLOR_RE);
      }
      expect(theme.textColor).toMatch(/^#[0-9a-f]{6}$/i);
      expect(theme.ambientPalette.length).toBeGreaterThanOrEqual(1);
      expect(theme.ambientScale).toBeGreaterThan(0);
      expect(theme.glowColor).toMatch(COLOR_RE);
      expect(theme.weather.kind).not.toBe("auto");
      expect(theme.weather.intensity).toBeGreaterThanOrEqual(0);
      if (theme.weather.kind !== "clear") expect(theme.weather.intensity).toBeGreaterThan(0);
      expect(CAMERA_MODES).toContain(theme.camera.mode);
      expect(theme.camera.amount).toBeGreaterThan(0);
      expect(() => getPreset(theme.preset)).not.toThrow();
      expect(theme.post.bloom).toBeGreaterThan(0);
      expect(theme.post.vignette).toBeGreaterThanOrEqual(0);
      expect(theme.foreground.fill).toMatch(COLOR_RE);
      expect(theme.foreground.shore).toMatch(COLOR_RE);
    }
  });

  it("themes genuinely differ (sky, text color, water, silhouette — not hue swaps)", () => {
    const skyTops = new Set(THEMES.map((t) => t.sky.top));
    const textColors = new Set(THEMES.map((t) => t.textColor));
    expect(skyTops.size).toBeGreaterThanOrEqual(5);
    expect(textColors.size).toBeGreaterThanOrEqual(4);
    expect(getTheme("harbor-lights").water.band).toBeGreaterThan(getTheme("midnight-gold").water.band);
    expect(getTheme("minimal-noir").silhouette).toBe(true);
    expect(THEMES.filter((t) => t.silhouette)).toHaveLength(1);
    expect(getTheme("moonlit-city").moon.radius).toBeGreaterThan(getTheme("midnight-gold").moon.radius);
    expect(getTheme("winter-letter").weather.kind).toBe("snow");
    expect(getTheme("neon-future").weather.kind).toBe("light-rain");
    expect(getTheme("winter-letter").sky.variant).toBe("dusk");
  });

  // A painting needs none of the city's layers: they are built only if the painter cannot load.
  it.each([[true, 6], [false, 8]] as const)("theme switching keeps caches bounded and frames reproducible (painter: %s)", async (loads, layered) => {
    if (!loads) vi.spyOn(painter, "loadPaintingKit").mockResolvedValue(null);
    onTestFinished(() => { vi.restoreAllMocks(); });
    const canvas = createCanvas(W, H);
    const engine = new CityLightEngineImpl(canvas as never);
    const base = createDefaultShowConfig();
    let firstFrame: string | null = null;
    for (let round = 0; round < 2; round++) {
      for (const id of THEME_IDS) {
        await engine.load({ ...base, seed: 42, theme: id });
        const { frame } = engine.frameAt(1600);
        const key = JSON.stringify([...frame.lit.keys()].sort());
        if (round === 0 && id === "midnight-gold") firstFrame = key;
        if (round === 1 && id === "midnight-gold") expect(key).toBe(firstFrame);
      }
    }
    const stats = engine.rendererStats!;
    // one static + one structure build per load, nothing accumulates
    expect(stats.staticBuilds).toBe(2 * layered);
    expect(stats.structureBuilds).toBe(2 * layered);
    // glow sprite cache is internally bounded (clears past 24 entries)
    const sprites = (rendererOf(engine) as unknown as { glowSprites: Map<string, unknown> }).glowSprites;
    expect(sprites.size).toBeLessThanOrEqual(25);
    engine.destroy();
  }, 20_000);
});

describe("M3 bloom & luminance (§8.1)", () => {
  it("text windows are clearly brighter than ambient, without blowout", async () => {
    for (const theme of ["midnight-gold", "neon-future", "minimal-noir"] as const) {
      const { engine, img } = await renderEngine({ theme, camera: { mode: "fixed" } }, 1600);
      const { textMean, ambientMean, textRects } = textAmbientMeans(engine, img);
      expect(textRects.length).toBeGreaterThan(50);
      expect(textMean).toBeGreaterThan(ambientMean * 1.5);
      let blown = 0;
      for (const r of textRects) {
        const cx = Math.round(r.x + r.w / 2);
        const cy = Math.round(r.y + r.h / 2);
        const i = (cy * W + cx) * 4;
        if (img.data[i]! >= 250 && img.data[i + 1]! >= 250 && img.data[i + 2]! >= 250) blown++;
      }
      expect(blown / textRects.length).toBeLessThan(0.25);
      engine.destroy();
    }
  });
});

describe("U8 bloom headroom", () => {
  it("preserves contrast and avoids clipping full-brightness neutral glyphs at maximum glow", async () => {
    const base = createDefaultShowConfig();
    for (const theme of ["minimal-noir", "moonlit-city", "neon-future"] as const) {
      const { engine, img } = await renderEngine({ theme, textColor: "#ffffff",
        camera: { mode: "fixed" }, weather: { kind: "clear", intensity: 0 },
        playback: { ...base.playback, hold: "static" },
        lighting: { ...base.lighting, ambient: 1, glow: 1, brightness: 1 },
      }, 1600);
      const { textMean, ambientMean, textRects } = textAmbientMeans(engine, img);
      expect(textRects.length, theme).toBeGreaterThan(50);
      expect(textMean, theme).toBeGreaterThan(ambientMean * 1.5);
      const blown = textRects.filter(r => {
        const i = (Math.round(r.y + r.h / 2) * W + Math.round(r.x + r.w / 2)) * 4;
        return img.data[i]! >= 250 && img.data[i + 1]! >= 250 && img.data[i + 2]! >= 250;
      }).length;
      expect(blown / textRects.length, theme).toBeLessThan(0.25);
      // Render-only headroom does not alter the authored color or frame data.
      expect(engine.config!.textColor).toBe("#ffffff");
      expect([...engine.lastFrame!.lit.values()].find(w => w.isText)!.color).toBe("#ffffff");
      engine.destroy();
    }
  });
});

describe("M3 weather (§8.4)", () => {
  it("particle fields are deterministic pure functions of time (seek-safe)", () => {
    for (const kind of ["light-rain", "heavy-rain", "snow"] as const) {
      const field = buildWeatherField(42, kind, 1);
      const a = weatherParticlesAt(field, 1234, W, H);
      const b = weatherParticlesAt(field, 1234, W, H);
      expect(a).toEqual(b);
      expect(a.length).toBeGreaterThan(0);
      const c = weatherParticlesAt(field, 2234, W, H);
      expect(c).not.toEqual(a);
    }
  });

  it("obscuration over display buildings is structurally capped", () => {
    for (const kind of ["light-rain", "heavy-rain", "snow", "fog"] as const) {
      const field = buildWeatherField(42, kind, 1);
      expect(weatherObscuration(field)).toBeLessThanOrEqual(DISPLAY_WEATHER_ALPHA);
    }
    expect(FOG_MAX_ALPHA).toBeLessThanOrEqual(0.2);
  });

  it("heavy rain keeps sampled text luminance >= 85% of clear", async () => {
    const clear = await renderEngine({ theme: "midnight-gold", camera: { mode: "fixed" }, weather: { kind: "clear", intensity: 1 } }, 1600);
    const rain = await renderEngine({ theme: "midnight-gold", camera: { mode: "fixed" }, weather: { kind: "heavy-rain", intensity: 1 } }, 1600);
    const a = textAmbientMeans(clear.engine, clear.img).textMean;
    const b = textAmbientMeans(rain.engine, rain.img).textMean;
    expect(b).toBeGreaterThanOrEqual(a * 0.85);
    clear.engine.destroy();
    rain.engine.destroy();
  });

  it("snow keeps sampled text luminance >= 85% of clear (winter theme)", async () => {
    const clear = await renderEngine({ theme: "winter-letter", camera: { mode: "fixed" }, weather: { kind: "clear", intensity: 1 } }, 1600);
    const snow = await renderEngine({ theme: "winter-letter", camera: { mode: "fixed" }, weather: { kind: "auto", intensity: 0 } }, 1600);
    const a = textAmbientMeans(clear.engine, clear.img).textMean;
    const b = textAmbientMeans(snow.engine, snow.img).textMean;
    expect(b).toBeGreaterThanOrEqual(a * 0.85);
    clear.engine.destroy();
    snow.engine.destroy();
  });
});

describe("M3 reflection (§8.5)", () => {
  it("reflection samples derive from the same frame's lit set", async () => {
    const theme = getTheme("midnight-gold");
    const horizon = Math.round(H * (1 - theme.water.band));
    const squash = theme.water.squash;
    const lit = await renderEngine({ theme: "midnight-gold", camera: { mode: "fixed" } }, 1600);
    const rects = rendererOf(lit.engine).litScreenRects(lit.engine.lastFrame!).filter((r) => r.isText);
    expect(rects.length).toBeGreaterThan(50);
    const reflLum = (img: SampledImage, r: (typeof rects)[number]) =>
      sampleCenter(img, r.x + r.w / 2, horizon + (horizon - (r.y + r.h)) * squash + (r.h * squash) / 2);
    let hits = 0;
    for (const r of rects) if (reflLum(lit.img, r) > 45) hits++;
    expect(hits / rects.length).toBeGreaterThan(0.5);
    // render an EMPTY frame through the same renderer/scene: the text
    // reflection must vanish with the lit set
    const empty: FrameResult = {
      lit: new Map(),
      ambientCount: 0,
      textCount: 0,
      totalWindows: 0,
      maxTextBrightness: 0,
      maxAmbientBrightness: 0,
    };
    rendererOf(lit.engine).renderFrame(lit.engine.city!, empty, { timeMs: 1600, theme: "midnight-gold" });
    const darkImg = lit.grab();
    let darkHits = 0;
    for (const r of rects) if (reflLum(darkImg, r) > 45) darkHits++;
    expect(darkHits / rects.length).toBeLessThan(0.05);
    lit.engine.destroy();
  });
});

describe("M3 camera (§8.6)", () => {
  it("camera keyframes: fixed is identity, zoom/pan modes hit their endpoints", () => {
    for (const p of [0, 0.25, 0.5, 0.75, 1]) {
      expect(cameraAt("fixed", p)).toEqual({ zoom: 1, panX: 0, panY: 0 });
    }
    expect(cameraAt("slow-zoom-out", 0).zoom).toBeCloseTo(1.06, 5);
    expect(cameraAt("slow-zoom-out", 1).zoom).toBeCloseTo(1, 5);
    expect(cameraAt("push-in", 0).zoom).toBeCloseTo(1, 5);
    expect(cameraAt("push-in", 1).zoom).toBeCloseTo(1.07, 5);
    expect(cameraAt("pan", 0).panX).toBeCloseTo(-0.028, 5);
    expect(cameraAt("pan", 1).panX).toBeCloseTo(0.028, 5);
    expect(cameraAt("rise", 1).panY).toBeCloseTo(0.015, 5);
    // amount scales the excursion; 0 disables motion
    expect(cameraAt("slow-zoom-out", 0, 0)).toEqual({ zoom: 1, panX: 0, panY: 0 });
  });

  it("clamp pulls an out-of-frame layer transform back inside the safe frame", () => {
    const bounds = { minX: 100, minY: 100, maxX: 1200, maxY: 600 };
    const wild = layerTransform({ zoom: 2, panX: 0.3, panY: 0 }, 1, W, H);
    const res = fitLayerTransformToBounds(bounds, wild, W / 2, 500, W, H, 0);
    expect(res.clamped).toBe(true);
    const tb = transformBounds(bounds, res.transform, W / 2, 500);
    expect(tb.minX).toBeGreaterThanOrEqual(-0.01);
    expect(tb.minY).toBeGreaterThanOrEqual(-0.01);
    expect(tb.maxX).toBeLessThanOrEqual(W + 0.01);
    expect(tb.maxY).toBeLessThanOrEqual(H + 0.01);
    const calm = fitLayerTransformToBounds(bounds, layerTransform({ zoom: 1, panX: 0, panY: 0 }, 1, W, H), W / 2, 500, W, H, 0);
    expect(calm.clamped).toBe(false);
  });

  // Without their painter the painted themes are drawn by these layers too; painting.test.ts asks the same of the paintings.
  it("for every theme and camera mode the hold text stays inside the frame", async () => {
    vi.spyOn(painter, "loadPaintingKit").mockResolvedValue(null);
    onTestFinished(() => { vi.restoreAllMocks(); });
    for (const theme of THEMES) {
      const canvas = createCanvas(W, H);
      const engine = new CityLightEngineImpl(canvas as never);
      await engine.load({ ...createDefaultShowConfig(), seed: 42, theme: theme.id });
      const { frame } = engine.frameAt(1600);
      const horizon = Math.round(H * (1 - theme.water.band));
      for (const mode of CAMERA_MODES) {
        for (const p of [0, 0.5, 1]) {
          rendererOf(engine).renderFrame(engine.city!, frame, {
            timeMs: 1600,
            camera: cameraAt(mode, p, theme.camera.amount),
            theme: theme.id,
          });
          const clamp = rendererOf(engine).lastCameraClamp;
          expect(clamp).not.toBeNull();
          const bounds = rendererOf(engine).textBounds(frame)!;
          const tb = transformBounds(bounds, layerTransform(clamp!.effective, 1, W, H), W / 2, horizon);
          expect(tb.minX).toBeGreaterThanOrEqual(-0.6);
          expect(tb.minY).toBeGreaterThanOrEqual(-0.6);
          expect(tb.maxX).toBeLessThanOrEqual(W + 0.6);
          expect(tb.maxY).toBeLessThanOrEqual(H + 0.6);
        }
      }
      engine.destroy();
    }
  });

  it("the default show (§19 demo) ends on a slow pull-out", async () => {
    const cfg = createDefaultShowConfig();
    expect(cfg.camera.mode).toBe("auto");
    const canvas = createCanvas(W, H);
    const engine = new CityLightEngineImpl(canvas as never);
    await engine.load(cfg);
    const start = engine.cameraAtTime(0).zoom;
    const end = engine.cameraAtTime(engine.durationMs - 1).zoom;
    expect(start).toBeGreaterThan(end);
    expect(end).toBeCloseTo(1, 2);
    engine.destroy();
  });
});

describe("M3 review regressions", () => {
  it("explicit zero-intensity clear survives a share round-trip; auto still uses the theme", async () => {
    for (const theme of ["winter-letter", "neon-future"] as const) {
      const cfg = { ...createDefaultShowConfig(), theme };
      expect(resolveWeather(cfg.weather, getTheme(theme).weather)).toEqual(getTheme(theme).weather);
      cfg.weather = { kind: "clear", intensity: 0 };
      const decoded = await decodeShowConfig(await encodeShowConfig(cfg));
      expect(decoded.weather).toEqual(cfg.weather);
      expect(resolveWeather(decoded.weather, getTheme(theme).weather)).toEqual(cfg.weather);
    }
  });

  it("a new show follows theme cameras but an explicit mode survives theme changes", async () => {
    const engine = new CityLightEngineImpl();
    const cfg = createDefaultShowConfig();
    expect(cfg.camera.mode).toBe("auto");
    for (const theme of THEMES) {
      await engine.load({ ...cfg, theme: theme.id });
      expect(engine.cameraAtTime(0)).toEqual(cameraAt(theme.camera.mode, 0, theme.camera.amount));
    }
    for (const theme of THEMES) {
      await engine.load({ ...cfg, theme: theme.id, camera: { mode: "fixed" } });
      expect(engine.cameraAtTime(0)).toEqual(cameraAt("fixed", 0));
    }
    engine.destroy();
  });

  it("attenuates rain streaks and snow dots crossing the transformed facade edge", () => {
    const canvas = createCanvas(100, 100);
    const ctx = canvas.getContext("2d");
    const renderer = new CanvasRenderer(canvas as never);
    const draw = (renderer as unknown as { drawWeather: (...args: any[]) => void }).drawWeather.bind(renderer);
    const city = { buildings: [{ id: "display", isDisplay: true }] };
    const geom = { horizon: 70, buildingRects: new Map([["display", { x: 20, top: 20, w: 20, h: 20 }]]) };
    // Display parallax 0.6: the facade moves from [20,40] to [50,70] on both axes.
    const cam = { zoom: 1, panX: 0.5, panY: 0.5 };
    const alphaAt = (x: number, y: number) => ctx.getImageData(x, y, 1, 1).data[3]!;
    const particle = (x: number, y: number) => ({ x, y, size: 1, speed: 0, phase: 0 });
    const snow: WeatherField = {
      kind: "snow", intensity: 1, fogBands: [],
      particles: [particle(0.505, 0.64), particle(0.82, 0.64)],
    };
    draw(ctx, city, snow, geom, 100, 100, 0, cam);
    expect(alphaAt(50, 60)).toBeGreaterThan(0);
    expect(alphaAt(50, 60)).toBeLessThanOrEqual(Math.ceil(255 * 0.85 * DISPLAY_WEATHER_ALPHA));
    expect(alphaAt(80, 60)).toBeGreaterThan(180);
    ctx.clearRect(0, 0, 100, 100);
    // x = (0.695 + 0.4 * 0.1 - 0.025) * 100 = 71; streak ends at x=68.03.
    const rain: WeatherField = {
      kind: "heavy-rain", intensity: 1, fogBands: [],
      particles: [particle(0.8, 0.46), particle(0.695, 0.46)],
    };
    draw(ctx, city, rain, geom, 100, 100, 0, cam);
    const edgeAlpha = Math.max(alphaAt(68, 60), alphaAt(69, 60), alphaAt(68, 65), alphaAt(69, 65));
    expect(edgeAlpha).toBeGreaterThan(0);
    expect(edgeAlpha).toBeLessThanOrEqual(Math.ceil(255 * 0.30 * DISPLAY_WEATHER_ALPHA));
  });

  it("renderFrame sends the effective clamped camera to the weather pass", async () => {
    const { engine } = await renderEngine({ weather: { kind: "heavy-rain", intensity: 1 } }, 1600);
    const renderer = rendererOf(engine);
    const spy = vi.spyOn(renderer as unknown as { drawWeather: (...args: any[]) => void }, "drawWeather");
    renderer.renderFrame(engine.city!, engine.lastFrame!, {
      timeMs: 1600, camera: { zoom: 2, panX: 2, panY: 2 },
      weather: { kind: "heavy-rain", intensity: 1 },
    });
    expect(renderer.lastCameraClamp?.clamped).toBe(true);
    expect(spy.mock.calls[0]?.[7]).toEqual(renderer.lastCameraClamp?.effective);
    spy.mockRestore();
    engine.destroy();
  });

  it("each fog band paints its center at the actual half-alpha cap", () => {
    const canvas = createCanvas(100, 100);
    const ctx = canvas.getContext("2d");
    const renderer = new CanvasRenderer(canvas as never);
    const field = buildWeatherField(42, "fog", 1);
    const draw = (renderer as unknown as { drawFog: (...args: any[]) => void }).drawFog.bind(renderer);
    draw(ctx, field, 100, 100, 0.5);
    const alpha = ctx.getImageData(50, 52, 1, 1).data[3]! / 255;
    expect(alpha).toBeGreaterThan(0.07);
    expect(alpha).toBeLessThanOrEqual(FOG_MAX_ALPHA * 0.5 + 1 / 255);
  });
});

describe("M3 foreground (§8 fix)", () => {
  it("every foreground silhouette base sits exactly at the canvas bottom edge", async () => {
    for (const theme of ["midnight-gold", "harbor-lights"] as const) {
      const { engine } = await renderEngine({ theme }, 1600);
      const rects = rendererOf(engine).foregroundScreenRects(engine.city!);
      expect(rects.length).toBeGreaterThan(0);
      for (const r of rects) {
        expect(r.bottom).toBe(H);
        expect(r.y + r.h).toBeCloseTo(H, 1);
        expect(r.y).toBeGreaterThan(H * 0.8); // low near-shore blocks only
      }
      engine.destroy();
    }
  });
});
