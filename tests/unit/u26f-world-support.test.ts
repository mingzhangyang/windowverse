import { afterEach, describe, expect, it } from "vitest";
import { CityLightEngineImpl } from "../../src/engine/engine";
import { GOLD_LAYOUT, NEON_LAYOUT } from "../../src/engine/city/city";
import { parseRendererPreference, resetGlSupport, setRendererPreference } from "../../src/engine/renderer/gl/glSupport";
import { wantsWorld, worldEligible } from "../../src/engine/renderer/world/support";
import { letterShow } from "../../experiments/u26f-world-city/show";
import { createLetter, letterConfig } from "../../src/letter/document";

afterEach(() => resetGlSupport());

describe("U26f world renderer opt-in", () => {
  const candidate = { presentation: true, fullClock: true };
  const cfg = letterShow("16:9");

  it("is selected only by ?renderer=world", () => {
    expect(parseRendererPreference("world")).toBe("world");
    expect(parseRendererPreference("auto")).toBe("auto");
    expect(parseRendererPreference("webgl")).toBe("webgl");
    // Even when asked for, a host without WebGL2 (Node) never wants it.
    setRendererPreference("world");
    expect(wantsWorld()).toBe(false);
  });

  it("qualifies the U28b midnight-gold letter on an interactive player", () => {
    expect(worldEligible(cfg, candidate)).toBe(true);
  });

  it("leaves every other show to the production renderer", () => {
    expect(worldEligible(cfg, { ...candidate, presentation: false })).toBe(false);
    expect(worldEligible(cfg, { ...candidate, fullClock: false })).toBe(false);
    expect(worldEligible({ ...cfg, theme: "neon-future" }, candidate)).toBe(false);
    expect(worldEligible({ ...cfg, city: { ...cfg.city, layout: NEON_LAYOUT } }, candidate)).toBe(false);
    expect(worldEligible({ ...cfg, city: { ...cfg.city, textFit: undefined } }, candidate)).toBe(false);
    expect(worldEligible({ ...cfg, camera: { ...cfg.camera, track: "1" } }, candidate)).toBe(false);
    expect(worldEligible({ ...cfg, camera: { ...cfg.camera, mode: "fixed" } }, candidate)).toBe(false);
    const plain = createLetter(["我想你了"], 1);
    expect(worldEligible(letterConfig(plain), candidate)).toBe(false);
    expect(cfg.city.layout).toBe(GOLD_LAYOUT);
  });

  it("changes nothing for an engine on the default path", async () => {
    const engine = new CityLightEngineImpl(undefined, true);
    await engine.load(cfg);
    expect(engine.rendererBackend).toBe("canvas2d");
    expect(engine.worldFallback).toBeNull();
  });
});
