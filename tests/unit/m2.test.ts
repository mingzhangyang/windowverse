import { describe, it, expect } from "vitest";
import { CityGenerator } from "../../src/engine/city/city";
import { GlyphRasterizer, EmbeddedGlyphSource } from "../../src/engine/glyph/glyph";
import { FacadeMapper } from "../../src/engine/mapping/mapper";
import { createDefaultShowConfig, type ShowConfig } from "../../src/engine/config/showConfig";
import { CityLightEngineImpl } from "../../src/engine/engine";
import {
  HOLD_EFFECTS,
  ENTER_IDS, EXIT_IDS, HOLD_IDS,
  sanitizeForReducedMotion, windowRand, type WindowContext,
} from "../../src/engine/animation/effects";
import { ANIMATION_PRESETS, getPreset } from "../../src/engine/animation/presets";
import {
  buildSchedule, resolveTriple, scheduleAt, segmentSceneText,
} from "../../src/engine/animation/schedule";
import { analyzeMorph, buildContexts, computeAnimatedFrame, morphPlacements } from "../../src/engine/animation/animator";
import { buildStrip, facadeColumns, scrollOffsetAt, scrollPlacements } from "../../src/engine/mapping/scroll";
import { classicShowConfig } from "./classicShow";

const base = classicShowConfig();
function cfgWith(patch: Partial<ShowConfig>): ShowConfig {
  return { ...base, ...patch };
}
async function loaded(cfg: ShowConfig): Promise<CityLightEngineImpl> {
  const e = new CityLightEngineImpl();
  await e.load(cfg);
  return e;
}
const textKeys = (e: CityLightEngineImpl, t: number) =>
  [...e.frameAt(t).frame.lit.entries()].filter(([, v]) => v.isText);

describe("segmentation + schedule per mode (§6)", () => {
  it("per-char: grapheme segments on an exact schedule", async () => {
    const e = await loaded(base);
    expect(e.units.map((u) => u.text)).toEqual(["我", "想", "你", "了", "♡"]);
    const sch = e.schedule!;
    expect(sch.segments).toHaveLength(5);
    expect(sch.totalMs).toBe(5 * 3000);
    expect(sch.segments[2]!.startMs).toBe(6000);
    const at = scheduleAt(sch, 6000 + 450);
    expect(at.phase).toBe("enter");
    expect(at.progress).toBeCloseTo(0.5);
    e.destroy();
  });
  it("per-word: EN splits by whitespace, ZH by separator, ZH bare falls back to graphemes", () => {
    expect(segmentSceneText("YOU ARE MY UNIVERSE", "per-word")).toEqual(["YOU", "ARE", "MY", "UNIVERSE"]);
    expect(segmentSceneText("我|想|你", "per-word", "|")).toEqual(["我", "想", "你"]);
    expect(segmentSceneText("我想你", "per-word")).toEqual(["我", "想", "你"]);
    expect(segmentSceneText("海上生明月", "per-word", "·")).toEqual(["海", "上", "生", "明", "月"]);
  });
  it("per-word via engine with separator produces one unit per segment", async () => {
    const e = await loaded(cfgWith({
      scenes: [{ text: "我|想|你|了" }],
      playback: { ...base.playback, mode: "per-word", segmentSeparator: "|" },
    }));
    expect(e.units.map((u) => u.text)).toEqual(["我", "想", "你", "了"]);
    e.destroy();
  });
  it("per-line: newline-split scenes become whole-line units", async () => {
    const e = await loaded(cfgWith({
      scenes: [{ text: "我想你\n了♡" }],
      playback: { ...base.playback, mode: "per-line" },
    }));
    expect(e.units.map((u) => u.text)).toEqual(["我想你", "了♡"]);
    expect(e.autoFallbackNote).toBe("");
    e.destroy();
  });
  it("whole: a fitting sentence stays one unit across buildings", async () => {
    const e = await loaded(cfgWith({
      seed: 42,
      scenes: [{ text: "我想你" }],
      playback: { ...base.playback, mode: "whole" },
    }));
    expect(e.units).toHaveLength(1);
    expect(e.units[0]!.text).toBe("我想你");
    expect(new Set(e.units[0]!.map.placements.map((p) => p.buildingId)).size).toBeGreaterThan(1);
    e.destroy();
  });
  it("whole: an over-long sentence degrades to per-char with a surfaced reason", async () => {
    const e = await loaded(cfgWith({
      scenes: [{ text: "今晚整座城市为你而亮" }],
      city: { layout: "single-tower", buildingCount: 12 },
      playback: { ...base.playback, mode: "whole" },
    }));
    expect(e.autoFallbackNote).toContain("per-char");
    expect(e.units.every((u) => [...u.text].length === 1)).toBe(true);
    expect(e.units.length).toBe(10);
    e.destroy();
  });
  it("schedule is pure and loops exactly", () => {
    const items = [0, 1].map((i) => ({ sceneIndex: 0, text: `s${i}`, kind: "unit" as const, enterMs: 100, holdMs: 200, exitMs: 100 }));
    const a = buildSchedule(items, true);
    const b = buildSchedule(items, true);
    expect(a).toEqual(b);
    const wrapped = scheduleAt(a, a.totalMs + 150);
    const direct = scheduleAt(a, 150);
    expect(wrapped.segment.index).toBe(direct.segment.index);
    expect(wrapped.phase).toBe(direct.phase);
    expect(wrapped.progress).toBeCloseTo(direct.progress);
  });
});

describe("scroll mode (§6.5)", () => {
  const city = new CityGenerator().generate(42, 18, "skyline");
  const matrices = new GlyphRasterizer(new EmbeddedGlyphSource()).rasterize("我想", 16);
  const strip = buildStrip(matrices, 2, "rtl");
  const { offsets, totalCols } = facadeColumns(city);
  const logicalSet = (offset: number) => {
    const res = scrollPlacements(city, strip, offset, "rtl");
    const order = new Map(city.buildings.filter((b) => b.isDisplay).map((b) => [b.id, offsets[city.buildings.filter((x) => x.isDisplay).indexOf(b)]!] as const));
    // Rows are compared by world height (building top minus row pitch), the
    // frame in which a scroll must be a pure horizontal shift: row indexes
    // count from each building's own top and differ between buildings.
    const byId = new Map(city.buildings.map((b) => [b.id, b] as const));
    const level = (id: string, row: number) => { const b = byId.get(id)!; return b.height - row * (b.windowHeight + b.windowGapY); };
    return new Set(res.placements.map((p) => `${order.get(p.buildingId)! + p.col}:${level(p.buildingId, p.row)}`));
  };
  it("placements shift by exactly Δ logical columns", () => {
    const a = logicalSet(10);
    const b = logicalSet(12);
    expect(a.size).toBeGreaterThan(40);
    const shifted = new Set([...a].map((k) => {
      const [c, r] = k.split(":");
      return `${Number(c) + 2}:${r}`;
    }));
    expect(b).toEqual(shifted);
  });
  it("offset function is monotonic and spans the full travel", () => {
    const o0 = scrollOffsetAt(0, "rtl", strip.cols, totalCols);
    const o1 = scrollOffsetAt(1, "rtl", strip.cols, totalCols);
    expect(o0).toBe(totalCols);
    expect(o1).toBe(-strip.cols);
    // both directions pass through the same midpoint; endpoints are mirrored
    expect(scrollOffsetAt(0.5, "ltr", strip.cols, totalCols)).toBeCloseTo(scrollOffsetAt(0.5, "rtl", strip.cols, totalCols));
    expect(scrollOffsetAt(0, "ltr", strip.cols, totalCols)).toBe(-strip.cols);
    expect(scrollOffsetAt(1, "ltr", strip.cols, totalCols)).toBe(totalCols);
  });
  it("vertical scroll shifts rows exactly on one building", () => {
    const vStrip = buildStrip(new GlyphRasterizer(new EmbeddedGlyphSource()).rasterize("我", 16), 2, "btt");
    const a = scrollPlacements(city, vStrip, 2, "btt");
    const b = scrollPlacements(city, vStrip, 4, "btt");
    expect(a.placements.length).toBeGreaterThan(40);
    expect(new Set(a.placements.map((p) => p.buildingId)).size).toBe(1);
    const shifted = new Set(a.placements.map((p) => `${p.buildingId}:${p.row + 2}:${p.col}`));
    expect(new Set(b.placements.map((p) => `${p.buildingId}:${p.row}:${p.col}`))).toEqual(shifted);
  });
  it("engine: scroll segment is one hold; text enters from nothing and peaks mid-scroll", async () => {
    const e = await loaded(cfgWith({
      seed: 42,
      scenes: [{ text: "我想你了" }],
      playback: { ...base.playback, mode: "scroll" },
    }));
    expect(e.schedule!.segments).toHaveLength(1);
    expect(e.schedule!.segments[0]!.kind).toBe("scroll");
    const mid = e.schedule!.totalMs / 2;
    expect(textKeys(e, 0)).toHaveLength(0);
    expect(textKeys(e, mid).length).toBeGreaterThan(30);
    const f1 = [...e.frameAt(mid).frame.lit.entries()];
    const f2 = [...e.frameAt(mid).frame.lit.entries()];
    expect(f1).toEqual(f2);
    e.destroy();
  });
});

describe("animation engine (§7)", () => {
  const city = new CityGenerator().generate(42, 18, "skyline");
  const map = new FacadeMapper().map(city, new GlyphRasterizer(new EmbeddedGlyphSource()).rasterize("想", 16));
  const triple = { enter: "city-awakens", hold: "breathe", exit: "fade" } as const;
  it("city-awakens enter: lit count is non-decreasing and grows", () => {
    let prev = -1;
    for (let i = 0; i <= 10; i++) {
      const f = computeAnimatedFrame(city, { map, phase: "enter", progress: i / 10, timeMs: i * 90, triple, seed: 42 });
      const n = [...f.lit.values()].filter((v) => v.isText).length;
      expect(n).toBeGreaterThanOrEqual(prev);
      prev = n;
    }
    expect(prev).toBeGreaterThan(30);
  });
  it("ripple enter lights the center before the corners", () => {
    const ctxs = buildContexts(city, map, 42);
    const sorted = [...ctxs.values()].sort((a, b) => a.dist - b.dist);
    const center = sorted[0]!;
    const corner = sorted[sorted.length - 1]!;
    const f = computeAnimatedFrame(city, {
      map, phase: "enter", progress: 0.5, timeMs: 450, seed: 42,
      triple: { enter: "ripple", hold: "static", exit: "fade" },
    });
    const cb = f.lit.get(center.key)?.brightness ?? 0;
    const kb = f.lit.get(corner.key)?.brightness ?? 0;
    expect(cb).toBeGreaterThan(kb);
  });
  it("gravity-fall exit sinks the lit pattern downward", () => {
    const meanRow = (p: number) => {
      const f = computeAnimatedFrame(city, {
        map, phase: "exit", progress: p, timeMs: 2500, seed: 42,
        triple: { enter: "fade-in", hold: "static", exit: "gravity-fall" },
      });
      const rows = [...f.lit.entries()].filter(([, v]) => v.isText).map(([k]) => Number(k.split(":")[1]));
      return rows.reduce((s, r) => s + r, 0) / rows.length;
    };
    expect(meanRow(0.9)).toBeGreaterThan(meanRow(0) + 2);
  });
  it("morph: shared windows stay fully lit; only the difference animates", () => {
    const r = new GlyphRasterizer(new EmbeddedGlyphSource());
    const mapA = new FacadeMapper().map(city, r.rasterize("我", 16));
    const mapB = new FacadeMapper().map(city, r.rasterize("想", 16));
    const analysis = analyzeMorph(mapA, mapB);
    expect(analysis.shared).toBeGreaterThan(0);
    expect(analysis.onlyA).toBeGreaterThan(0);
    expect(analysis.onlyB).toBeGreaterThan(0);
    const mid = morphPlacements(mapA, mapB, 0.5);
    const byKey = new Map(mid.map((p) => [`${p.buildingId}:${p.row}:${p.col}`, p.brightness]));
    const origA = new Map(mapA.placements.map((p) => [`${p.buildingId}:${p.row}:${p.col}`, p.brightness]));
    let preserved = 0;
    for (const key of analysis.sharedKeys) {
      expect(byKey.get(key)).toBeCloseTo(Math.max(origA.get(key)!, mapB.placements.find((p) => `${p.buildingId}:${p.row}:${p.col}` === key)?.brightness ?? 0), 5);
      preserved++;
    }
    expect(preserved).toBe(analysis.shared);
    // at progress 0 the morph frame equals A; at 1 it equals B (key sets)
    const at0 = new Set(morphPlacements(mapA, mapB, 0).map((p) => `${p.buildingId}:${p.row}:${p.col}`));
    const at1 = new Set(morphPlacements(mapA, mapB, 1).map((p) => `${p.buildingId}:${p.row}:${p.col}`));
    expect(at0).toEqual(new Set(mapA.placements.map((p) => `${p.buildingId}:${p.row}:${p.col}`)));
    expect(at1).toEqual(new Set(mapB.placements.map((p) => `${p.buildingId}:${p.row}:${p.col}`)));
  });
  it("engine morph exit keeps shared windows lit mid-transition", async () => {
    const e = await loaded(cfgWith({
      playback: { ...base.playback, exit: "morph", enter: "fade-in", hold: "static" },
    }));
    const a = e.units[0]!.map;
    const b = e.units[1]!.map;
    const { sharedKeys } = analyzeMorph(a, b);
    const midExit = 900 + 1400 + 350; // segment 0 exit midpoint (timing scale 1)
    const frame = e.frameAt(midExit).frame;
    let litShared = 0;
    for (const key of sharedKeys) if ((frame.lit.get(key)?.brightness ?? 0) > 0.4) litShared++;
    expect(litShared).toBe(sharedKeys.size);
    e.destroy();
  });
});

describe("presets (§7.4)", () => {
  it("all 8 presets resolve to valid, complete triples", () => {
    expect(ANIMATION_PRESETS).toHaveLength(8);
    expect(ANIMATION_PRESETS.map((p) => p.nameZh)).toEqual([
      "浪漫来信", "城市苏醒", "未来脉冲", "午夜告白", "星光祝福", "节日庆典", "静默纪念", "诗意夜晚",
    ]);
    for (const p of ANIMATION_PRESETS) {
      expect(ENTER_IDS).toContain(p.enter);
      expect(HOLD_IDS).toContain(p.hold);
      expect(EXIT_IDS).toContain(p.exit);
      expect(p.timingScale).toBeGreaterThan(0);
      const t = resolveTriple(cfgWith({ playback: { ...base.playback, preset: p.id, enter: undefined, hold: undefined, exit: undefined } }));
      expect(t).toEqual({ enter: p.enter, hold: p.hold, exit: p.exit });
      expect(getPreset(p.id).id).toBe(p.id);
    }
  });
  it("config and scene overrides beat the preset, phase by phase", () => {
    const c = cfgWith({ playback: { ...base.playback, preset: "festival", enter: "ripple", hold: undefined, exit: undefined } });
    expect(resolveTriple(c)).toEqual({ enter: "ripple", hold: "color-cycle", exit: "particle-disintegrate" });
    expect(resolveTriple(c, { text: "x", exit: "morph" }).exit).toBe("morph");
  });
});

describe("determinism + transport (§7/§13)", () => {
  it("frameAt is pure: identical after seeking away and back", async () => {
    const e = await loaded(base);
    const before = [...e.frameAt(4321).frame.lit.entries()];
    e.seek(12000);
    e.seek(100);
    const after = [...e.frameAt(4321).frame.lit.entries()];
    expect(after).toEqual(before);
    expect([...e.frameAt(4321).frame.lit.entries()]).toEqual(before);
    e.destroy();
  });
  it("transport lookup reports segment + phase without a frame", async () => {
    const e = await loaded(base);
    const at = e.transportAt(3000 + 1000)!;
    expect(at.segment.index).toBe(1);
    expect(at.phase).toBe("hold");
    expect(at.unit?.text).toBe("想");
    expect(e.durationMs).toBe(15000);
    e.destroy();
  });
});

describe("motion safety (§7)", () => {
  it("sanitize swaps converge/disintegrate-class effects to fade-class", () => {
    expect(sanitizeForReducedMotion({ enter: "random-converge", hold: "twinkle", exit: "particle-disintegrate" }))
      .toEqual({ enter: "fade-in", hold: "static", exit: "fade" });
    expect(sanitizeForReducedMotion({ enter: "city-awakens", hold: "breathe", exit: "morph" }))
      .toEqual({ enter: "city-awakens", hold: "breathe", exit: "fade" });
  });
  it("reduced motion changes the rendered schedule output", async () => {
    const normal = await loaded(cfgWith({ playback: { ...base.playback, preset: "festival", enter: "random-converge", hold: "twinkle", exit: "particle-disintegrate", lowMotion: false } }));
    const reduced = await loaded(cfgWith({ playback: { ...base.playback, preset: "festival", enter: "random-converge", hold: "twinkle", exit: "particle-disintegrate", lowMotion: true } }));
    const a = textKeys(normal, 450).length; // mid-enter
    const b = textKeys(reduced, 450).length;
    expect(b).not.toBe(a);
    expect(b).toBeGreaterThan(a); // fade-in reveals uniformly; converge is still partial
    normal.destroy();
    reduced.destroy();
  });
  it("heartbeat amplitude is flattened under reduced motion", () => {
    const city2 = new CityGenerator().generate(42, 18, "skyline");
    const m2 = new FacadeMapper().map(city2, new GlyphRasterizer(new EmbeddedGlyphSource()).rasterize("我", 16));
    const args = { map: m2, phase: "hold" as const, progress: 0.18, timeMs: 1080, seed: 42, triple: { enter: "fade-in", hold: "heartbeat", exit: "fade" } as const };
    const full = computeAnimatedFrame(city2, args);
    const flat = computeAnimatedFrame(city2, { ...args, reducedMotion: true });
    expect(Math.abs(flat.maxTextBrightness - 1)).toBeLessThan(Math.abs(full.maxTextBrightness - 1));
  });
  it("flash guard: twinkle cycles well under 3 Hz; heartbeat has two pulses per hold", () => {
    const ctx: WindowContext = { key: "b:0:0", buildingId: "b", buildingIndex: 0, buildingNorm: 0, row: 0, col: 0, gx: 0, gy: 0, nx: 0, ny: 0, dist: 0, order: 0, rand: 0.9, lit: 1 };
    let crossings = 0;
    let prev = HOLD_EFFECTS.twinkle(ctx, 0, 0).m;
    for (let t = 5; t <= 20000; t += 5) {
      const m = HOLD_EFFECTS.twinkle(ctx, 0, t).m;
      if (prev < 0.85 && m >= 0.85) crossings++;
      prev = m;
    }
    expect(crossings).toBeGreaterThan(10);
    expect(crossings / 20).toBeLessThan(3); // Hz over 20 s
    let peaks = 0;
    let pm = -1;
    let dir = 0;
    for (let i = 0; i <= 200; i++) {
      const m = HOLD_EFFECTS.heartbeat(ctx, i / 200, 0).m;
      if (pm >= 0) {
        const d = Math.sign(m - pm);
        if (d !== 0) { if (dir > 0 && d < 0) peaks++; dir = d; }
      }
      pm = m;
    }
    expect(peaks).toBe(2);
    expect(windowRand(42, "b:1:2")).toBe(windowRand(42, "b:1:2"));
  });
});
