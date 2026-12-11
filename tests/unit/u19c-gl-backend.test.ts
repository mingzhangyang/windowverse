// U19c · The light-first WebGL2 renderer is the preferred backend and
// Canvas 2D the fallback. The GPU itself cannot run under Node, so these
// tests pin the decision, the sizing maths and the parts both renderers
// share; the browser path is checked by the e2e spec.
import { describe, it, expect, beforeAll, afterEach } from "vitest";
import { createCanvas } from "@napi-rs/canvas";
import { setCanvasFactory } from "../../src/engine/renderer/canvasFactory";
import {
  CANVAS_ONLY_THEMES, chooseBackend, disableGl, GL_SLOW_FRAME_MS, GL_SLOW_FRAMES, GlSlowFrameGuard, glDisabledReason, glEnvironment, parseRendererPreference,
  rendererPreference, resetGlSupport, setRendererPreference, wantsGl, type BackendChoiceInput,
} from "../../src/engine/renderer/gl/glSupport";
import { type GlFrameInput, type GlForeground, foregroundTextureSize, GL_MAX_PIXELS, glRenderSize, roofCode } from "../../src/engine/renderer/gl/glBackend";
import * as SH from "../../src/engine/renderer/gl/glShaders";
import { particleOverDisplay, rainStrokeWidth, type ParticleScreen } from "../../src/engine/renderer/weather";
import { CityLightEngineImpl } from "../../src/engine/engine";
import { createDefaultShowConfig } from "../../src/engine/config/showConfig";
import { THEMES } from "../../src/engine/themes/themes";

beforeAll(() => setCanvasFactory((w, h) => createCanvas(w, h) as never));
afterEach(() => resetGlSupport());

describe("renderer preference", () => {
  it("parses ?renderer= values", () => {
    for (const v of ["2d", "canvas", "Canvas2D", " 2D "]) expect(parseRendererPreference(v)).toBe("canvas2d");
    for (const v of ["gl", "webgl", "WebGL2"]) expect(parseRendererPreference(v)).toBe("webgl");
    expect(parseRendererPreference("auto")).toBe("auto");
    for (const v of ["", null, undefined, "vulkan", "1"]) expect(parseRendererPreference(v)).toBeNull();
  });

  it("is page state that tests can reset", () => {
    expect(rendererPreference()).toBe("auto");
    setRendererPreference("canvas2d");
    expect(rendererPreference()).toBe("canvas2d");
    disableGl("test");
    disableGl("second reason is ignored");
    expect(glDisabledReason()).toBe("test");
    resetGlSupport();
    expect(rendererPreference()).toBe("auto");
    expect(glDisabledReason()).toBeNull();
  });
});

describe("chooseBackend", () => {
  const ok: BackendChoiceInput = { preference: "auto", disabled: null, themeId: "midnight-gold", environment: true };

  it("prefers WebGL2 in a capable browser", () => {
    expect(chooseBackend(ok)).toBe("webgl2");
    expect(chooseBackend({ ...ok, preference: "webgl" })).toBe("webgl2");
  });

  it("falls back to Canvas 2D", () => {
    expect(chooseBackend({ ...ok, preference: "canvas2d" })).toBe("canvas2d");
    expect(chooseBackend({ ...ok, environment: false })).toBe("canvas2d");
    expect(chooseBackend({ ...ok, disabled: "context lost" })).toBe("canvas2d");
    // forcing WebGL does not bring back a page whose GPU path failed
    expect(chooseBackend({ ...ok, preference: "webgl", disabled: "shader" })).toBe("canvas2d");
    expect(chooseBackend({ ...ok, preference: "webgl", environment: false })).toBe("canvas2d");
  });

  it("keeps the painted themes on their 2D painters", () => {
    expect([...CANVAS_ONLY_THEMES].sort()).toEqual(["painted-night", "starry-night"]);
    for (const id of CANVAS_ONLY_THEMES) {
      expect(THEMES.some(t => t.id === id)).toBe(true);
      expect(chooseBackend({ ...ok, themeId: id })).toBe("canvas2d");
      expect(chooseBackend({ ...ok, themeId: id, preference: "webgl" })).toBe("canvas2d");
    }
    for (const t of THEMES) if (!CANVAS_ONLY_THEMES.has(t.id)) expect(chooseBackend({ ...ok, themeId: t.id })).toBe("webgl2");
  });

  it("is never chosen under Node or with an injected canvas factory", () => {
    expect(glEnvironment()).toBe(false);
    setRendererPreference("webgl");
    expect(wantsGl("midnight-gold")).toBe(false);
  });
});

describe("glRenderSize", () => {
  it("keeps frames up to 4K at full size", () => {
    expect(glRenderSize(1600, 900)).toEqual({ w: 1600, h: 900, k: 1 });
    expect(glRenderSize(3840, 2160)).toEqual({ w: 3840, h: 2160, k: 1 });
  });

  it("scales larger frames down to the pixel and side caps", () => {
    const r = glRenderSize(5120, 2880);
    expect(r.k).toBeLessThan(1);
    expect(r.w * r.h).toBeLessThanOrEqual(GL_MAX_PIXELS * 1.001);
    expect(Math.abs(r.w / r.h - 16 / 9)).toBeLessThan(0.01);
    const side = glRenderSize(3000, 1000, 2048);
    expect(side.w).toBeLessThanOrEqual(2048);
    expect(side.h).toBe(Math.round(1000 * side.k));
  });

  it("never returns an empty target", () => {
    expect(glRenderSize(0, 0)).toEqual({ w: 1, h: 1, k: 1 });
  });
});

describe("roofCode", () => {
  const b = (extra: Record<string, unknown>) => ({ roof: "flat", ...extra }) as never;
  it("maps each theme's roof data to a shader code and rise", () => {
    expect(roofCode(b({ roof: "spire" }), 2)).toEqual({ kind: 1, R: 0 });
    expect(roofCode(b({ decoRoof: { kind: "lantern", rise: 10 } }), 2)).toEqual({ kind: 6, R: 20 });
    expect(roofCode(b({ neonRoof: { kind: "blade", rise: 5, facing: -1 } }), 1)).toEqual({ kind: 112, R: 5 });
    expect(roofCode(b({ neonRoof: { kind: "blade", rise: 5, facing: 1 } }), 1)).toEqual({ kind: 12, R: 5 });
    expect(roofCode(b({ harborRoof: { kind: "lighthouse", rise: 4 } }), 1).kind).toBe(18);
    expect(roofCode(b({ harborRoof: { kind: "shed", bays: 3, rise: 4 } }), 1).kind).toBe(17);
  });

  // U19f: message towers carry the crown the Canvas 2D painter gives them.
  const tower = (extra: Record<string, unknown>) =>
    ({ roof: "flat", type: "slab", isDisplay: true, height: 100, width: 40, antennaHeight: 0, ...extra }) as never;
  it("gives Midnight Gold's message towers Deco crowns (U19f)", () => {
    // stepped → setback (rise = steppedCrownRise = min(17, 8) = 8 world units)
    expect(roofCode(tower({ roof: "stepped" }), 2, "midnight-gold", 0, 80)).toEqual({ kind: 5, R: 16 });
    // crown → lantern, at most 12 world units or 24% of the width in px
    expect(roofCode(tower({ roof: "crown" }), 2, "midnight-gold", 0, 80)).toEqual({ kind: 6, R: 80 * 0.24 });
    // a mast → a finial under it, 82% of the mast
    expect(roofCode(tower({ roof: "spire", antennaHeight: 20 }), 2, "midnight-gold", 0, 80)).toEqual({ kind: 7, R: 20 * 0.82 * 2 });
  });
  it("gives Neon Future's message towers blades and splits that alternate their facing (U19f)", () => {
    expect(roofCode(tower({ roof: "stepped" }), 1, "neon-future", 0, 40)).toEqual({ kind: 13, R: 8 * 0.7 });
    expect(roofCode(tower({ roof: "stepped" }), 1, "neon-future", 1, 40)).toEqual({ kind: 113, R: 8 * 0.7 });
    expect(roofCode(tower({ roof: "crown" }), 1, "neon-future", 2, 40).kind).toBe(12);
    expect(roofCode(tower({ roof: "antenna", antennaHeight: 10 }), 1, "neon-future", 3, 40)).toEqual({ kind: 112, R: 6.4 });
  });
  it("keeps other message towers calm: a spire becomes a flat roof with its mast (U19f)", () => {
    expect(roofCode(tower({ roof: "spire", antennaHeight: 20 }), 1, "harbor-lights", 0, 40)).toEqual({ kind: 2, R: 0 });
    expect(roofCode(tower({ roof: "stepped" }), 1, "moonlit-city", 0, 40)).toEqual({ kind: 3, R: 0 });
    // city towers and callers without a theme are unchanged
    expect(roofCode(b({ roof: "spire" }), 1, "harbor-lights", 0, 40)).toEqual({ kind: 1, R: 0 });
    expect(roofCode(tower({ roof: "spire" }), 1)).toEqual({ kind: 1, R: 0 });
  });
});

describe("shaders", () => {
  it("are GLSL ES 3.00 sources", () => {
    const sources = Object.values(SH).filter((v): v is string => typeof v === "string");
    expect(sources.length).toBeGreaterThanOrEqual(12);
    for (const s of sources) expect(s.trimStart().startsWith("#version 300 es")).toBe(true);
  });
});

describe("weather thinning is shared", () => {
  const rect = { minX: 100, maxX: 200, minY: 100, maxY: 200 };
  const drop = (x: number, y: number): ParticleScreen => ({ depth: 1, x, y, len: 20, radius: 0, alpha: 0.5 });
  it("uses the drawn footprint", () => {
    expect(rainStrokeWidth({ x: 0, y: 0, len: 0, radius: 2, alpha: 1 }, 540)).toBe(1);
    expect(particleOverDisplay(drop(150, 150), [rect], true, 540)).toBe(true);
    expect(particleOverDisplay(drop(150, 60), [rect], true, 540)).toBe(false);
    // the streak's tail (len below its head) reaches the facade
    expect(particleOverDisplay(drop(150, 85), [rect], true, 540)).toBe(true);
    expect(particleOverDisplay({ x: 203, y: 150, len: 0, radius: 2.5, alpha: 1 }, [rect], false, 540)).toBe(true);
    expect(particleOverDisplay({ x: 210, y: 150, len: 0, radius: 2.5, alpha: 1 }, [rect], false, 540)).toBe(false);
    expect(particleOverDisplay(drop(150, 150), [], true, 540)).toBe(false);
  });
});

describe("engine under Node", () => {
  it("rebuilds the 2D shore when a WebGL frame fails after preparing its texture", async () => {
    const canvas = createCanvas(960, 540);
    const e = new CityLightEngineImpl(canvas as never);
    await e.load({ ...createDefaultShowConfig(), camera: { mode: "fixed" } });
    e.renderAt(1200);
    const reference = canvas.toBuffer("image/png");
    const renderer = (e as unknown as { renderer: {
      foregroundCache: Pick<GlForeground, "canvas">;
      gpuScene(): { render(input: GlFrameInput): null };
    } }).renderer;
    const original = renderer.foregroundCache.canvas;
    let texture: GlForeground["canvas"] | undefined;
    renderer.gpuScene = () => ({
      render({ foreground }) {
        texture = foreground?.canvas;
        return null;
      },
    });
    e.renderAt(1200);
    expect(texture).toBeDefined();
    expect(texture).not.toBe(original);
    expect(renderer.foregroundCache.canvas).not.toBe(texture);
    expect(e.rendererBackend).toBe("canvas2d");
    expect(canvas.toBuffer("image/png").equals(reference)).toBe(true);
    e.destroy();
  });

  it("draws with Canvas 2D even when WebGL is asked for", async () => {
    setRendererPreference("webgl");
    const e = new CityLightEngineImpl(createCanvas(640, 360) as never);
    await e.load({ ...createDefaultShowConfig(), camera: { mode: "fixed" } });
    e.renderAt(1200);
    expect(e.rendererBackend).toBe("canvas2d");
    expect(e.rendererStats!.framesDrawn).toBeGreaterThan(0);
    e.destroy();
  });
});

describe("slow GPU frames hand the show to Canvas 2D (PR review)", () => {
  it("counts the whole frame cost, so a slow CPU side counts with no GPU sample", () => {
    const g = new GlSlowFrameGuard();
    let off = false;
    for (let i = 0; i <= GL_SLOW_FRAMES && !off; i++) off = g.note(50, 2);
    expect(off).toBe(true);
  });

  it("only at the lowest quality, and fast frames pay the streak back", () => {
    const g = new GlSlowFrameGuard();
    for (let i = 0; i < 1000; i++) expect(g.note(80, 1)).toBe(false);
    for (let i = 0; i < 200; i++) g.note(GL_SLOW_FRAME_MS + 1, 2);
    expect(g.slowFrames).toBe(200);
    for (let i = 0; i < 50; i++) g.note(12, 2);
    expect(g.slowFrames).toBe(100);
    for (let i = 0; i < 100; i++) expect(g.note(GL_SLOW_FRAME_MS, 2)).toBe(false);
    expect(g.slowFrames).toBe(0);
  });

  it("the engine reports each frame's cost and quality to the renderer", async () => {
    const e = new CityLightEngineImpl(createCanvas(320, 180) as never);
    await e.load({ ...createDefaultShowConfig(), camera: { mode: "fixed" } });
    const renderer = (e as unknown as { renderer: { noteFrameCost(ms: number, q: number): void; gpuFrameMs: number } }).renderer;
    const seen: [number, number][] = [];
    renderer.noteFrameCost = (ms, q) => { seen.push([ms, q]); };
    e.quality.level = 2;
    e.noteFrameDuration(50);
    expect(seen).toEqual([[50, 2]]);
    e.destroy();
  });
});

describe("foreground texture fits the GPU (PR review)", () => {
  it("a 4K frame's padded shore fits a 4096 px texture limit", () => {
    const cw = Math.ceil(3840 * 1.16), ch = 600;
    expect(cw).toBeGreaterThan(4096);
    const t = foregroundTextureSize(cw, ch, 1, 4096);
    expect(t.w).toBeLessThanOrEqual(4096);
    expect(t.h).toBe(Math.round(ch * 4096 / cw));
  });

  it("follows the render scale of a scaled-down export, and keeps small ones as they are", () => {
    expect(foregroundTextureSize(5939, 900, 0.75, 16384)).toEqual({ w: 4454, h: 675 });
    expect(foregroundTextureSize(1856, 300, 1, 16384)).toEqual({ w: 1856, h: 300 });
    const tight = foregroundTextureSize(5939, 9000, 0.75, 4096);
    expect(Math.max(tight.w, tight.h)).toBeLessThanOrEqual(4096);
  });
});
