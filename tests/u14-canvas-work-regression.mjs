import test from "node:test";
import assert from "node:assert/strict";
import { canvasWorkPair, sampleFrameWork, countDiff, canvasOpsReportPath } from "../scripts/u14-canvas-work.mjs";
import { PERF_PROFILES, PERF_SHOTS } from "../scripts/u13a-cases.mjs";

test("Canvas work pairs use the same baseline config, profile and time", async () => {
  let loaded, destroyed = 0;
  const base = {
    createDefaultShowConfig: () => ({ glyphVersion: "fixture", typography: {}, playback: {} }),
    CityLightEngineImpl: class {
      schedule = { segments: [{ startMs: 100, endMs: 900 }] };
      async load(cfg) { loaded = cfg; }
      destroy() { destroyed++; }
    },
  };
  const head = { CityLightEngineImpl: class { constructor() { throw Error("HEAD must not choose timing"); } } };
  const shot = PERF_SHOTS.find(s => s.id === "mixed-scroll");
  const profile = PERF_PROFILES.find(p => p.id === "mobile-portrait");
  const calls = [];
  const pair = await canvasWorkPair(base, head, shot, profile, async (rt, s, p, cfg, t) => {
    calls.push({ rt, s, p, cfg, t });
    return rt === base ? "baseline" : "candidate";
  });
  assert.equal(destroyed, 1);
  assert.equal(loaded.aspectRatio, "540:960");
  assert.deepEqual(pair, { timeMs: 500, before: "baseline", after: "candidate" });
  assert.deepEqual(calls, [base, head].map(rt => ({ rt, s: shot, p: profile, cfg: loaded, t: 500 })));
  assert.equal(calls[0].cfg, calls[1].cfg);
});

test("measured Canvas frame times restart at the protocol anchor after warmup", () => {
  const warm = [], measured = [];
  let active = warm;
  const result = sampleFrameWork(t => active.push(t), 1200, () => { active = measured; }, () => measured);
  assert.deepEqual(warm, [1200, 1216, 1232, 1248, 1264]);
  assert.deepEqual(result, Array.from({ length: 30 }, (_, i) => 1200 + i * 16));
});

test("Canvas count comparisons ignore insertion order and retain added/removed methods", () => {
  assert.deepEqual(countDiff({ clip: 3, fillRect: 4 }, { fillRect: 4, clip: 3 }), {});
  assert.deepEqual(countDiff({ clip: 3, fillRectPx: 50 }, { drawImage: 2, fillRectPx: 51 }), {
    clip: [3, 0], drawImage: [0, 2], fillRectPx: [50, 51],
  });
});

test("adjacent and frozen work reports cannot overwrite each other", () => {
  assert.notEqual(canvasOpsReportPath("/repo", "adjacent", "head"), canvasOpsReportPath("/repo", "frozen", "head"));
  assert.notEqual(canvasOpsReportPath("/repo", "frozen", "head"), canvasOpsReportPath("/repo", "frozen", "new-head"));
});
