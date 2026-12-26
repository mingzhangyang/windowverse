import { expect, it } from "vitest";
import { capacity, choices, letter, measure, prepare, sample } from "../../experiments/u30c-portrait/study";
import { CityLightEngineImpl } from "../../src/engine/engine";
import { createLetter } from "../../src/letter/document";
import { directLetter } from "../../src/letter/director";
import { worldConfig } from "../../src/engine/renderer/world/world";
import { GOLD_LAYOUT } from "../../src/engine/city/city";
import { cityForShow } from "../../src/engine/animation/schedule";

it("rejects the four-tower clock on two towers and keeps one scroll for portrait", () => {
  const { wide, portrait, selected } = capacity();
  expect(wide.segments.map(s => s.text)).toEqual([sample]);
  expect(portrait.segments.map(s => s.text)).toEqual(Array.from(sample));
  expect([wide.totalMs, portrait.totalMs, selected.totalMs]).toEqual([13000, 52000, 11852]);
  expect(selected.segments).toMatchObject([{ kind: "scroll", text: sample }]);
  expect(letter("9:16").durationMs).toBe(24852);
});

it("cannot stack two full matrices on the existing display facades", () => {
  const { config } = letter("16:9");
  const needed = config.typography.matrixSize * 2 + config.typography.lineSpacing;
  expect(needed).toBe(51);
  for (const aspectRatio of ["16:9", "9:16"]) {
    const city = cityForShow({ ...config, aspectRatio });
    const towers = city.buildings.filter(b => b.isDisplay);
    expect(towers).toHaveLength(aspectRatio === "16:9" ? 4 : 2);
    expect(Math.max(...towers.map(b => b.windowRows))).toBeLessThan(needed);
  }
});

it.each(choices)("keeps the %s trial in frame across the moving camera", async choice => {
  const study = await prepare(choice);
  try {
    // Fast smoke sample here. The browser report covers every 1/60 s.
    const { metrics, visible } = measure(study, 4);
    expect(visible).toBeGreaterThan(30);
    for (const m of metrics) {
      expect(Math.min(m.left, m.right, m.top, m.bottom, m.shore)).toBeGreaterThan(0);
      expect(m.pitchX).toBeGreaterThan(m.gapX);
      expect(m.pitchY).toBeGreaterThan(m.gapY);
      expect(m.gapX).toBeGreaterThan(0);
      expect(m.gapY).toBeGreaterThan(0);
    }
    expect(metrics[1]!.gapX).toBeGreaterThan(1);
    expect(metrics[2]!.gapX).toBeLessThan(1);
    if (choice === "rows") {
      const map = study.engine.units[0]!.map;
      expect(map.usedRows).toBe(33);
      const ids = new Set(map.placements.map(p => p.buildingId));
      expect(ids.size).toBe(2);
      for (const id of ids) {
        const rows = map.placements.filter(p => p.buildingId === id).map(p => p.row);
        expect(Math.max(...rows) - Math.min(...rows)).toBeGreaterThan(16);
      }
    }
  } finally { study.engine.destroy(); }
}, 15000);

it.each(["1", "2", "3"] as const)("director %s keeps paragraph order and time on either facade", async directorVersion => {
  const doc = createLetter([sample, "晚安"], 20261129);
  Object.assign(doc, { directorVersion, cityId: GOLD_LAYOUT, aspectRatio: "9:16", textFit: "1" });
  doc.camera.track = "2";
  const { config, schedule, durationMs } = directLetter(doc);
  expect(schedule.segments.map(s => s.text)).toEqual(directorVersion === "1" ? ["我想", "你了", "晚安"] : [sample, "晚安"]);
  for (const cfg of [config, worldConfig(config)]) {
    const engine = new CityLightEngineImpl(undefined, true);
    try {
      await engine.load(cfg, cfg === config ? undefined : schedule);
      expect(engine.schedule).toEqual(schedule);
      expect(engine.durationMs).toBe(durationMs);
      for (const segment of schedule.segments) {
        for (const at of [segment.startMs, segment.endMs - 1])
          expect(engine.transportAt(at + engine.openingMs)?.unit?.text).toBe(segment.text);
      }
    } finally { engine.destroy(); }
  }
});
