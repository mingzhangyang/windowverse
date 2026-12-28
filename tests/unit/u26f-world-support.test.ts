import { afterEach, describe, expect, it, vi } from "vitest";
import { CityLightEngineImpl } from "../../src/engine/engine";
import { GOLD_LAYOUT, HARBOR_LAYOUT, MOON_LAYOUT, NEON_LAYOUT, NOIR_LAYOUT, WATERFRONT_LAYOUT, WINTER_LAYOUT } from "../../src/engine/city/city";
import { CAMERA_MODES } from "../../src/engine/renderer/camera";
import { GL_SLOW_FRAME_MS, GL_SLOW_FRAMES, GlSlowFrameGuard, parseRendererPreference, resetGlSupport, setRendererPreference } from "../../src/engine/renderer/gl/glSupport";
import { WORLD_LAYOUTS, disableWorld, resetWorldSupport, setWorldExplicit, wantsWorld, worldEligible, worldExplicit, worldFramesTooSlow } from "../../src/engine/renderer/world/support";
import { letterShow } from "../../experiments/u26f-world-city/show";
import { createLetter, letterConfig } from "../../src/letter/document";

afterEach(() => { resetGlSupport(); resetWorldSupport(); });

describe("U26f choosing the world renderer", () => {
  const candidate = { presentation: true, fullClock: true };
  const cfg = letterShow("16:9");

  it("is every page's choice unless it asks for another renderer", () => {
    expect(parseRendererPreference("world")).toBe("world");
    expect(parseRendererPreference("world-auto")).toBe("world-auto");
    expect(parseRendererPreference("auto")).toBe("auto");
    expect(parseRendererPreference("webgl")).toBe("webgl");
    // Even when asked for, a host without WebGL2 (Node) never wants it.
    setRendererPreference("world");
    expect(wantsWorld()).toBe(false);
    vi.stubGlobal("WebGL2RenderingContext", class {});
    vi.stubGlobal("OffscreenCanvas", class {});
    try {
      const wants = (["auto", "world", "world-auto", "webgl", "canvas2d"] as const).filter((p) => { setRendererPreference(p); return wantsWorld(); });
      expect(wants).toEqual(["auto", "world", "world-auto"]);
      disableWorld("test");
      setRendererPreference("auto");
      expect(wantsWorld()).toBe(false);
    } finally { vi.unstubAllGlobals(); }
  });

  it("qualifies the U28b midnight-gold letter on an interactive player", () => {
    expect(worldEligible(cfg, candidate)).toBe(true);
  });

  it("keeps a letter's own camera move in the world city", () => {
    for (const mode of CAMERA_MODES) expect(worldEligible({ ...cfg, camera: { ...cfg.camera, mode } }, candidate), mode).toBe(true);
  });

  it("leaves every other show to the production renderer", () => {
    expect(worldEligible(cfg, { ...candidate, presentation: false })).toBe(false);
    expect(worldEligible(cfg, { ...candidate, fullClock: false })).toBe(false);
    expect(worldEligible({ ...cfg, theme: "neon-future" }, candidate)).toBe(false);
    expect(worldEligible({ ...cfg, city: { ...cfg.city, layout: NEON_LAYOUT } }, candidate)).toBe(false);
    expect(worldEligible({ ...cfg, city: { ...cfg.city, textFit: undefined } }, candidate)).toBe(false);
    expect(worldEligible({ ...cfg, camera: { ...cfg.camera, track: "1" } }, candidate)).toBe(false);
    const plain = createLetter(["我想你了"], 1);
    expect(worldEligible(letterConfig(plain), candidate)).toBe(false);
    expect(cfg.city.layout).toBe(GOLD_LAYOUT);
  });

  it("lists every reviewed blueprint city and no other", () => {
    const all = [GOLD_LAYOUT, WATERFRONT_LAYOUT, WINTER_LAYOUT, HARBOR_LAYOUT, NEON_LAYOUT, NOIR_LAYOUT, MOON_LAYOUT] as const;
    expect([...WORLD_LAYOUTS]).toEqual(all);
    for (const layout of all) {
      expect(worldEligible(letterShow("16:9", false, layout), candidate), layout).toBe(true);
      // Each city still needs the presentation clock and its own theme.
      expect(worldEligible(letterShow("16:9", false, layout), { ...candidate, fullClock: false }), layout).toBe(false);
    }
    expect(worldEligible({ ...cfg, city: { ...cfg.city, layout: "not-a-city" } }, candidate)).toBe(false);
    // A listed layout still needs its own theme.
    expect(worldEligible({ ...cfg, theme: "winter-letter" }, candidate)).toBe(false);
  });

  it("changes nothing for an engine on the default path", async () => {
    const engine = new CityLightEngineImpl(undefined, true);
    await engine.load(cfg);
    expect(engine.rendererBackend).toBe("canvas2d");
    expect(engine.worldFallback).toBeNull();
  });
});

describe("U26f world renderer slow-frame fallback", () => {
  const frames = (guard: GlSlowFrameGuard, ms: number, n: number) => {
    let leave = false;
    for (let i = 0; i < n; i++) leave = worldFramesTooSlow(guard, ms);
    return leave;
  };

  it("hands the show back after sustained slow frames when not asked for by name", () => {
    setWorldExplicit(false);
    const g = new GlSlowFrameGuard();
    expect(frames(g, GL_SLOW_FRAME_MS + 1, GL_SLOW_FRAMES)).toBe(false);
    expect(frames(g, GL_SLOW_FRAME_MS + 1, 1)).toBe(true);
  });

  it("forgives bursts: each fast frame pays back two slow ones", () => {
    setWorldExplicit(false);
    const g = new GlSlowFrameGuard();
    for (let i = 0; i < 20; i++) {
      expect(frames(g, 60, GL_SLOW_FRAMES - 10)).toBe(false);
      expect(frames(g, 10, GL_SLOW_FRAMES)).toBe(false);
    }
    expect(g.slowFrames).toBe(0);
  });

  it("never leaves when the renderer was asked for by name", () => {
    setRendererPreference("world");
    expect(worldExplicit()).toBe(true);
    expect(frames(new GlSlowFrameGuard(), 500, GL_SLOW_FRAMES * 3)).toBe(false);
    setWorldExplicit(false);
    expect(worldExplicit()).toBe(false);
    setWorldExplicit(null);
    expect(worldExplicit()).toBe(true);
  });

  it("is not explicit by default", () => {
    expect(worldExplicit()).toBe(false);
  });
});
