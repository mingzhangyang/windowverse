import { join } from "node:path";
import { configFor, timeFor } from "./u13a-cases.mjs";

// Match benchmarkPair: build the profile-specific config and resolve the
// sample anchor once on the baseline runtime, even if HEAD's schedule differs.
export async function canvasWorkPair(base, head, shot, profile, measure) {
  const cfg = configFor(base, { ...shot, aspect: profile.width + ":" + profile.height });
  const timingEngine = new base.CityLightEngineImpl();
  let timeMs;
  try {
    await timingEngine.load(cfg);
    timeMs = timeFor(timingEngine, shot);
  } finally { timingEngine.destroy(); }
  return {
    timeMs,
    before: await measure(base, shot, profile, cfg, timeMs),
    after: await measure(head, shot, profile, cfg, timeMs),
  };
}

// Same five warmup frames and thirty measured frames as u13a-perf.mjs.
// The measured pass starts at the anchor, not after the warmup interval.
export function sampleFrameWork(paint, timeMs, begin, end) {
  for (let i = 0; i < 5; i++) paint(timeMs + i * 16);
  begin();
  for (let i = 0; i < 30; i++) paint(timeMs + i * 16);
  return end();
}

export function countDiff(before, after) {
  return Object.fromEntries([...new Set([...Object.keys(before), ...Object.keys(after)])]
    .sort().filter(k => (before[k] ?? 0) !== (after[k] ?? 0))
    .map(k => [k, [before[k] ?? 0, after[k] ?? 0]]));
}

// Keep adjacent and frozen comparisons separate, including their HEAD identity.
export function canvasOpsReportPath(root, baseSha, headSha) {
  return join(root, "test-results", "u14-canvas-ops", baseSha, headSha, "u14-canvas-ops.json");
}
