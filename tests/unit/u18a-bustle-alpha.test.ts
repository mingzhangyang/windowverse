// PR #53 review: bustle lights may exceed brightness 1 (cool office floors
// reach ~1.38). Canvas ignores a globalAlpha outside [0, 1] and keeps the
// previous value, so a bright pane would inherit the alpha of the pane
// drawn before it. Every alpha the renderer assigns must stay in range.
import { describe, expect, it } from "vitest";
import { createCanvas } from "@napi-rs/canvas";
import { setCanvasFactory } from "../../src/engine/renderer/canvasFactory";
import { CityLightEngineImpl } from "../../src/engine/engine";
import { createDefaultShowConfig } from "../../src/engine/config/showConfig";

describe("bustle window alpha", () => {
  it("never assigns a globalAlpha outside [0, 1] in a high-ambient Neon Future prologue", async () => {
    setCanvasFactory((w, h) => createCanvas(w, h));
    const real = createCanvas(960, 540);
    const rc = real.getContext("2d");
    const bad: number[] = [];
    const ctx = new Proxy(rc, {
      get(t, p) { const v = (t as any)[p]; return typeof v === "function" ? v.bind(t) : v; },
      set(t, p, v) { if (p === "globalAlpha" && (v > 1 || v < 0)) bad.push(v); (t as any)[p] = v; return true; },
    });
    const canvas = { width: 960, height: 540, getContext: () => ctx } as never;
    const e = new CityLightEngineImpl(canvas, true);
    const base = createDefaultShowConfig();
    await e.load({ ...base, theme: "neon-future", lighting: { ...base.lighting, ambient: 1 },
      playback: { ...base.playback, mode: "per-char", loop: false } });
    for (const t of [200, 700, 1200, 1700]) e.renderAt(t);
    // The scene does reach the over-range brightness this guards against.
    const lit = [...e.lastFrame!.lit.values()];
    e.renderAt(700);
    const peak = Math.max(...[...e.lastFrame!.lit.values()].map(w => w.brightness));
    expect(peak).toBeGreaterThan(1 / 0.75);
    expect(lit.length).toBeGreaterThan(0);
    expect(bad).toEqual([]);
    e.destroy();
  });
});
