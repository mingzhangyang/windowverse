import { beforeAll, describe, expect, it } from "vitest";
import { createCanvas } from "@napi-rs/canvas";
import { renderFrameExportCanvas } from "../../src/app/frameExport";
import { replyBase } from "../../src/app/letterReply";
import { cityForShow, planSchedule } from "../../src/engine/animation/schedule";
import { GOLD_LAYOUT, roofEnvelope } from "../../src/engine/city/city";
import { createDefaultShowConfig } from "../../src/engine/config/showConfig";
import { CityLightEngineImpl } from "../../src/engine/engine";
import { setCanvasFactory } from "../../src/engine/renderer/canvasFactory";
import { sculptSkyline } from "../../src/engine/renderer/gl/glSkyline";
import { computeSceneGeometry } from "../../src/engine/renderer/sceneGeometry";
import { getTheme } from "../../src/engine/themes/themes";

beforeAll(() => setCanvasFactory((w, h) => createCanvas(w, h)));

function show(aspectRatio: string) {
  const cfg = createDefaultShowConfig();
  cfg.city.layout = GOLD_LAYOUT;
  cfg.aspectRatio = aspectRatio;
  cfg.playback.loop = false;
  return cfg;
}

describe("U27b · Golden Quay", () => {
  it.each([
    ["16:9", 4, 0.755], ["1:1", 3, 0.775], ["9:16", 2, 0.805], ["4:5", 2, 0.79],
  ] as const)("keeps %s playback, director, projection and roof clearance in sync", async (aspect, count, horizon) => {
    const cfg = show(aspect);
    const e = new CityLightEngineImpl();
    try {
      for (const mode of ["whole", "scroll"] as const) {
        cfg.playback.mode = mode;
        cfg.scenes = [{ text: "我想你了" }];
        await e.load(cfg);
        expect(e.layout).toBe(GOLD_LAYOUT);
        expect(e.schedule!.totalMs).toEqual(planSchedule(cfg).totalMs);
        expect(e.units).toHaveLength(mode === "whole" && count < 4 ? 4 : 1);
      }
      const city = e.city!;
      expect(city.buildings.filter(b => b.isDisplay)).toHaveLength(count);
      const geom = computeSceneGeometry(city, 800, 1000, e.theme);
      expect(geom.horizon).toBeCloseTo(horizon * 1000);
      const original = [...geom.buildingRects.values()].map(r => ({ ...r }));
      expect(sculptSkyline(city, cfg.theme, geom).size).toBe(0);
      expect([...geom.buildingRects.values()]).toEqual(original);
      for (const b of city.buildings) {
        expect(roofEnvelope(b)).toBe(b.height + (b.decoRoof?.rise ?? 0));
        expect(geom.horizon - roofEnvelope(b) * geom.scaleY).toBeGreaterThan(0);
      }
    } finally { e.destroy(); }
  });

  it("constrains the portrait lens and preserves the layout for replies", async () => {
    const cfg = show("9:16");
    cfg.camera.mode = "pan";
    const e = new CityLightEngineImpl();
    try {
      await e.load(cfg);
      expect(e.cameraAtTime(0).panX).toBeCloseTo(-0.015);
      expect(replyBase(cfg).city.layout).toBe(GOLD_LAYOUT);
      expect(cityForShow({ ...cfg, theme: "winter-letter" }).blueprint).toBeUndefined();
    } finally { e.destroy(); }
  });

  it("matches a fresh frame export across old → new → old on the same canvas", async () => {
    const cfg = show("4:5");
    cfg.playback.mode = "whole";
    cfg.scenes = [{ text: "想你" }];
    const canvas = createCanvas(288, 360);
    const e = new CityLightEngineImpl(canvas);
    try {
      for (const layout of ["skyline", GOLD_LAYOUT, "skyline"]) {
        const current = { ...cfg, city: { ...cfg.city, layout } };
        await e.load(current);
        e.renderAt(1500);
        expect(e.lastFrame!.textCount).toBeGreaterThan(0);
        const frame = await renderFrameExportCanvas(current, 1500, 288, 360, 1);
        const raw = (c: typeof frame) => c.getContext("2d").getImageData(0, 0, 288, 360).data;
        const reference = raw(frame);
        expect(raw(canvas).every((v: number, i: number) => v === reference[i])).toBe(true);
      }
      expect(e.rendererStats!.staticBuilds).toBe(3);
      expect(e.theme).toBe(getTheme("midnight-gold"));
    } finally { e.destroy(); }
  });
});
